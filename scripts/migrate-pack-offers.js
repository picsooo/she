#!/usr/bin/env node
/**
 * Migration — passage de l'offre pack unique aux offres multiples.
 *
 * POURQUOI CE SCRIPT EXISTE :
 * `push: true` (sqliteAdapter) ne s'exécute qu'en mode développement. En
 * production, Payload ne crée JAMAIS une table ni une colonne. Chaque nouveau
 * champ demande donc un CREATE/ALTER manuel sur le VPS — c'est la méthode déjà
 * utilisée pour `orders.discount`, `orders.fbp`, etc.
 *
 * CE QUE FAIT CE SCRIPT :
 *   1. sauvegarde la base,
 *   2. crée la table `pack_offer_offers` + ses deux index (DDL copié à
 *      l'identique de celui que Payload génère lui-même en développement),
 *   3. recopie l'ancienne offre unique (champs à plat de `pack_offer` + ses
 *      produits dans `pack_offer_rels`) dans la première ligne du tableau.
 *
 * `pack_offer_rels` n'est PAS modifiée : les produits des offres du tableau
 * continuent d'y vivre, avec un `path` de la forme `offers.0.products`.
 *
 * NE SUPPRIME RIEN : l'ancienne offre reste intacte dans `pack_offer`, elle est
 * seulement recopiée. En cas de problème, restaurer la sauvegarde suffit.
 *
 * Idempotent : relancer le script ne crée rien en double.
 *
 * Usage sur le VPS :
 *   cd /var/www/boutique-she && node scripts/migrate-pack-offers.js
 *   puis : pm2 reload boutique-she
 */

const fs = require('fs')
const path = require('path')

// Même client SQLite que l'application (@payloadcms/db-sqlite) : garanti présent
const { createClient } = require('@libsql/client')

// ── Localisation de la base ───────────────────────────────────────────────────
function resolveDbPath() {
  let uri = process.env.DATABASE_URI
  if (!uri) {
    const envPath = path.join(process.cwd(), '.env.local')
    if (fs.existsSync(envPath)) {
      const line = fs.readFileSync(envPath, 'utf8')
        .split('\n')
        .find((l) => l.trim().startsWith('DATABASE_URI='))
      if (line) uri = line.trim().slice('DATABASE_URI='.length).trim()
    }
  }
  uri = uri || 'file:./boutique-she.db'
  return path.resolve(process.cwd(), uri.replace(/^file:/, ''))
}

async function main() {
  const dbPath = resolveDbPath()
  if (!fs.existsSync(dbPath)) {
    console.error(`✗ Base introuvable : ${dbPath}`)
    process.exit(1)
  }

  // ── 1. Sauvegarde ───────────────────────────────────────────────────────────
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
  const backup = `${dbPath}.avant-multi-offres-${stamp}`
  fs.copyFileSync(dbPath, backup)
  console.log(`✓ Sauvegarde : ${backup}`)

  const db = createClient({ url: `file:${dbPath}` })
  const rows = async (sql, args = []) => (await db.execute({ sql, args })).rows

  const tableExists = async (name) =>
    (await rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?", [name])).length > 0

  if (!(await tableExists('pack_offer'))) {
    console.error("✗ La table `pack_offer` n'existe pas : lancer d'abord la migration de l'offre pack.")
    process.exit(1)
  }

  // ── 2. Création de la table des offres ─────────────────────────────────────
  if (await tableExists('pack_offer_offers')) {
    console.log('• `pack_offer_offers` existe déjà — création ignorée')
  } else {
    await db.batch([
      `CREATE TABLE \`pack_offer_offers\` (
        \`_order\` integer NOT NULL,
        \`_parent_id\` integer NOT NULL,
        \`id\` text PRIMARY KEY NOT NULL,
        \`enabled\` integer DEFAULT false,
        \`title_ar\` text,
        \`subtitle_ar\` text,
        \`pack_quantity\` numeric DEFAULT 2 NOT NULL,
        \`pack_price\` numeric DEFAULT 10000 NOT NULL,
        \`repeatable\` integer DEFAULT true,
        FOREIGN KEY (\`_parent_id\`) REFERENCES \`pack_offer\`(\`id\`) ON UPDATE no action ON DELETE cascade
      )`,
      'CREATE INDEX `pack_offer_offers_order_idx` ON `pack_offer_offers` (`_order`)',
      'CREATE INDEX `pack_offer_offers_parent_id_idx` ON `pack_offer_offers` (`_parent_id`)',
    ], 'write')
    console.log('✓ Table `pack_offer_offers` + index créés')
  }

  // ── 3. Reprise de l'ancienne offre unique ──────────────────────────────────
  const already = Number((await rows('SELECT COUNT(*) AS n FROM pack_offer_offers'))[0].n)
  if (already > 0) {
    console.log(`• ${already} offre(s) déjà dans le tableau — reprise ignorée`)
  } else {
    const legacy = (await rows('SELECT * FROM pack_offer ORDER BY id LIMIT 1'))[0]
    const legacyProducts = legacy
      ? await rows(
          "SELECT products_id, `order` FROM pack_offer_rels WHERE parent_id = ? AND path = 'products' ORDER BY `order`",
          [legacy.id],
        )
      : []

    if (!legacy || (!legacy.title_ar && legacyProducts.length === 0)) {
      console.log('• Aucune ancienne offre à reprendre')
    } else {
      // L'id d'une ligne de tableau Payload est un identifiant texte
      const rowId = `legacy-${Date.now()}`
      await db.execute({
        sql: `INSERT INTO pack_offer_offers
                (_order, _parent_id, id, enabled, title_ar, subtitle_ar, pack_quantity, pack_price, repeatable)
              VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          legacy.id, rowId, legacy.enabled ?? 0, legacy.title_ar ?? null, legacy.subtitle_ar ?? null,
          legacy.pack_quantity ?? 2, legacy.pack_price ?? 10000, legacy.repeatable ?? 1,
        ],
      })

      // Les produits passent du chemin `products` au chemin `offers.0.products`
      for (let i = 0; i < legacyProducts.length; i++) {
        await db.execute({
          sql: "INSERT INTO pack_offer_rels (`order`, parent_id, path, products_id) VALUES (?, ?, 'offers.0.products', ?)",
          args: [legacyProducts[i].order ?? i + 1, legacy.id, legacyProducts[i].products_id],
        })
      }

      console.log(`✓ Ancienne offre reprise : « ${legacy.title_ar} » · ${legacyProducts.length} produit(s)`)
    }
  }

  // ── Rapport final ──────────────────────────────────────────────────────────
  const offers = await rows('SELECT id, _order, enabled, title_ar, pack_quantity, pack_price FROM pack_offer_offers ORDER BY _order')
  console.log('\nOffres en base :')
  for (const o of offers) {
    const n = Number(
      (await rows('SELECT COUNT(*) AS n FROM pack_offer_rels WHERE path = ?', [`offers.${Number(o._order) - 1}.products`]))[0].n,
    )
    const etat = Number(o.enabled) ? '[active]  ' : '[inactive]'
    console.log(`  #${o._order} ${etat} ${o.title_ar ?? '(sans titre)'} — ${o.pack_quantity} articles = ${o.pack_price} DA — ${n} produit(s)`)
  }
  console.log("\n✓ Migration terminée. Relancer l'application : pm2 reload boutique-she")
}

main().catch((err) => {
  console.error('✗ Migration échouée :', err)
  process.exit(1)
})
