import { getPayload } from 'payload'
import type { Where } from 'payload'
import configPromise from '@payload-config'
import type { Product, Category, Order, MarketingSettings } from '@/payload-types'
import { parsePackOffers, type PackOfferConfig } from './pack-offer'

// Helper unique pour accéder à Payload depuis les Server Components
// Pattern HMR-safe recommandé par Payload 3.x
async function getPayloadClient() {
  return getPayload({ config: configPromise })
}

// ── Produits ──────────────────────────────────────────────────────────

export async function getProducts(options?: {
  limit?: number
  page?: number
  category?: string
  status?: string
  sort?: string
  where?: Where
}) {
  const payload = await getPayloadClient()

  // Utiliser le where personnalisé s'il est fourni, sinon construire le filtre standard
  // SQLite stocke les FK en INTEGER — convertir la string de l'URL en number pour éviter
  // le mismatch de type qui fait échouer silencieusement le filtre IN.
  const catId = options?.category
    ? (Number.isNaN(Number(options.category)) ? options.category : Number(options.category))
    : undefined

  // Inclure les sous-catégories pour que "Burkini" montre aussi les produits "Burkini SHE"
  let categoryIds: (string | number)[] | undefined
  if (catId !== undefined && !options?.where) {
    const childIds = await getChildCategoryIds(payload, catId)
    categoryIds = [catId, ...childIds]
  }

  const where: Where = options?.where ?? {
    status: { equals: options?.status ?? 'published' },
    ...(categoryIds !== undefined ? { category: { in: categoryIds } } : {}),
  }

  return payload.find({
    collection: 'products',
    where,
    limit: options?.limit ?? 24,
    page: options?.page ?? 1,
    sort: options?.sort ?? '-createdAt',
    depth: 2,
    overrideAccess: true,
  })
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const payload = await getPayloadClient()

  const result = await payload.find({
    collection: 'products',
    where: {
      slug: { equals: slug },
      status: { equals: 'published' },
    },
    limit: 1,
    depth: 2,
    overrideAccess: true,
  })

  return (result.docs[0] as Product) ?? null
}

export async function getProductById(id: string): Promise<Product | null> {
  const payload = await getPayloadClient()
  try {
    const product = await payload.findByID({
      collection: 'products',
      id,
      depth: 2,
      overrideAccess: true,
    })
    return product as Product
  } catch {
    return null
  }
}

export async function getFeaturedProducts(limit = 8) {
  const payload = await getPayloadClient()
  return payload.find({
    collection: 'products',
    where: { status: { equals: 'published' } },
    sort: '-createdAt',
    limit,
    depth: 2,
    overrideAccess: true,
  })
}

// Helper : retourne les IDs des sous-catégories directes d'une catégorie parent.
// depth:0 → parent retourné comme ID brut (number), évite les problèmes de population
// sur les relations auto-référentielles (Payload 3.x + PostgreSQL).
// Retourne [] en cas d'erreur pour ne jamais casser l'appel parent.
async function getChildCategoryIds(
  payload: Awaited<ReturnType<typeof getPayloadClient>>,
  parentId: string | number
): Promise<(string | number)[]> {
  try {
    // depth: 0 → parent renvoyé comme ID brut (number) — plus fiable que depth:1
    // qui peut retourner null/undefined sur les relations auto-référentielles
    const all = await payload.find({
      collection: 'categories',
      limit: 200,
      depth: 0,
      overrideAccess: true,
    })
    const parentIdNum = Number(parentId)
    return all.docs
      .filter((c) => {
        const p = c.parent
        if (p === null || p === undefined) return false
        // depth:0 → p est un ID brut (number ou string)
        return Number(p) === parentIdNum
      })
      .map((c) => c.id)
  } catch {
    return []
  }
}

// Produits d'une catégorie donnée (pour les sections homepage par catégorie)
// Inclut les produits des sous-catégories (ex: "Burkini SHE" quand on demande "Burkini")
export async function getProductsByCategory(categoryId: string, limit = 4) {
  const payload = await getPayloadClient()
  const numId = Number.isNaN(Number(categoryId)) ? categoryId : Number(categoryId)
  const childIds = await getChildCategoryIds(payload, numId) // retourne [] en cas d'erreur
  return payload.find({
    collection: 'products',
    where: {
      status: { equals: 'published' },
      category: { in: [numId, ...childIds] },
    },
    limit,
    sort: '-createdAt',
    depth: 2,
    overrideAccess: true,
  })
}

// Charge les produits d'une offre pack à partir de leurs IDs.
// Sert à la section « offre » de l'accueil : on affiche les articles concernés
// dans l'ordre choisi par le client dans l'admin, pas dans l'ordre de la base.
export async function getProductsByIds(ids: Array<string | number>, limit = 12) {
  if (ids.length === 0) return []
  const payload = await getPayloadClient()
  const numIds = ids.map((id) => (Number.isNaN(Number(id)) ? id : Number(id)))

  const result = await payload.find({
    collection: 'products',
    where: {
      status: { equals: 'published' },
      id: { in: numIds },
    },
    limit,
    depth: 2,
    overrideAccess: true,
  })

  // Remise dans l'ordre de l'offre (payload.find trie par id, pas par la liste)
  const byId = new Map(result.docs.map((doc) => [String(doc.id), doc]))
  return ids.map((id) => byId.get(String(id))).filter((doc): doc is NonNullable<typeof doc> => !!doc)
}

export async function getRelatedProducts(categoryIds: string[], excludeId: string, limit = 4) {
  const payload = await getPayloadClient()
  return payload.find({
    collection: 'products',
    where: {
      status: { equals: 'published' },
      id: { not_equals: excludeId },
      category: { in: categoryIds },
    },
    limit,
    depth: 2,
    overrideAccess: true,
  })
}

// ── Catégories ────────────────────────────────────────────────────────

// Retourne uniquement les catégories racines qui ont au moins 1 produit publié
// Optimisé : 3 requêtes fixes au lieu de N+2 (évite le N+1 qui paralysait le Header)
export async function getActiveRootCategories() {
  const payload = await getPayloadClient()

  // Requête 1 : toutes les catégories (racines + enfants) en une seule fois
  const allCats = await payload.find({
    collection: 'categories',
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })

  const rootCats = allCats.docs.filter((c) => !c.parent)
  const childCats = allCats.docs.filter((c) => !!c.parent)

  // Requête 2 : tous les produits publiés avec seulement la colonne category (depth:0)
  const allProducts = await payload.find({
    collection: 'products',
    where: { status: { equals: 'published' } },
    limit: 0, // 0 = pas de limite, on veut juste les IDs de catégories
    depth: 0,
    overrideAccess: true,
  })

  // Construire en mémoire : quelles catégories ont des produits
  const categoryIdsWithProducts = new Set(
    allProducts.docs
      .map((p) => (p.category !== null && p.category !== undefined ? Number(p.category) : null))
      .filter((id): id is number => id !== null)
  )

  // Une catégorie racine est "active" si elle ou l'un de ses enfants a des produits
  const activeDocs = rootCats.filter((root) => {
    if (categoryIdsWithProducts.has(Number(root.id))) return true
    return childCats
      .filter((child) => Number(child.parent) === Number(root.id))
      .some((child) => categoryIdsWithProducts.has(Number(child.id)))
  })

  // Requête 3 : récupérer les catégories racines actives avec depth:1 pour le rendu
  if (activeDocs.length === 0) return { docs: [] }
  const activeIds = activeDocs.map((c) => c.id)
  const result = await payload.find({
    collection: 'categories',
    where: { id: { in: activeIds } },
    limit: 50,
    sort: 'nameAr',
    depth: 1,
    overrideAccess: true,
  })
  return result
}

export async function getCategories() {
  const payload = await getPayloadClient()
  return payload.find({
    collection: 'categories',
    limit: 100,
    sort: 'nameAr',
    depth: 1,
    overrideAccess: true,
  })
}

export async function getRootCategories() {
  const payload = await getPayloadClient()
  return payload.find({
    collection: 'categories',
    where: { parent: { exists: false } },
    limit: 50,
    sort: 'nameAr',
    depth: 1,
    overrideAccess: true,
  })
}

// ── Commandes ─────────────────────────────────────────────────────────

export async function getOrderByNumber(orderNumber: string): Promise<Order | null> {
  const payload = await getPayloadClient()
  const result = await payload.find({
    collection: 'orders',
    where: { orderNumber: { equals: orderNumber } },
    limit: 1,
    depth: 2,
  })
  return (result.docs[0] as Order) ?? null
}

// ── Paramètres marketing (Global) ────────────────────────────────────

export async function getMarketingSettings(): Promise<MarketingSettings | null> {
  const payload = await getPayloadClient()
  try {
    // overrideAccess: true obligatoire dans les Server Components (sinon 403 silencieux)
    const settings = await payload.findGlobal({
      slug: 'marketing-settings',
      overrideAccess: true,
    })
    return settings as unknown as MarketingSettings
  } catch {
    // Global pas encore initialisé (avant premier enregistrement admin)
    return null
  }
}

// Retourne les données du chapeau offert avec les burkinis (cadeau gratuit)
// Appelée depuis le layout — disponible sur toutes les pages frontend
// Helper : convertit une URL /api/media/file/X → /media/X
function normalizeMediaUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null
  try {
    const pathname = new URL(rawUrl).pathname
    const m = pathname.match(/^\/api\/media\/file\/(.+)$/)
    return m ? `/media/${m[1]}` : pathname
  } catch {
    return rawUrl.startsWith('/api/media/file/')
      ? `/media/${rawUrl.slice('/api/media/file/'.length)}`
      : rawUrl
  }
}

// Retourne TOUTES les variations du chapeau — la bonne variation est choisie côté client
// selon la couleur du burkini sélectionnée (bleu → chapeau bleu, autres → chapeau beige).
export async function getChapeauGift(): Promise<{
  productId: string; productSlug: string; productNameAr: string
  productImage: string | null; variationIndex: number; colorAr: string; colorFr: string; size: string
}[]> {
  try {
    const payload = await getPayloadClient()
    const result = await payload.find({
      collection: 'products',
      where: { slug: { equals: 'chapeau' }, status: { equals: 'published' } },
      limit: 1,
      depth: 1,
      overrideAccess: true,
    })
    const hat = result.docs[0] as Product | undefined
    if (!hat || !hat.variations || hat.variations.length === 0) return []

    const hatImage = hat.images?.[0]?.image
    const rawUrl = hatImage && typeof hatImage === 'object'
      ? (hatImage as { url?: string }).url ?? null : null
    const imageUrl = normalizeMediaUrl(rawUrl)

    // Retourner toutes les variations avec leur index
    return hat.variations.map((v, idx) => ({
      productId: String(hat.id),
      productSlug: hat.slug ?? '',
      productNameAr: hat.nameAr ?? 'شابو',
      productImage: imageUrl,
      variationIndex: idx,
      colorAr: v.colorAr ?? '',
      colorFr: v.colorFr ?? '',
      size: v.size ?? '',
    }))
  } catch {
    return []
  }
}

export async function getNextOrderSequence(): Promise<number> {
  const payload = await getPayloadClient()
  const result = await payload.find({
    collection: 'orders',
    limit: 1,
    sort: '-createdAt',
  })
  // Extraire le numéro depuis le dernier orderNumber SHE-YYYY-NNNN
  if (result.docs.length > 0) {
    const last = result.docs[0] as Order
    const match = last.orderNumber?.match(/(\d+)$/)
    if (match) return parseInt(match[1], 10) + 1
  }
  return 1
}

// Lit les offres pack (N articles = prix fixe) depuis le global.
// Appelée dans le layout frontend et dans createOrder — jamais de valeur en dur.
// Renvoie un tableau : la boutique fait tourner plusieurs offres en parallèle.
export async function getPackOffers(): Promise<PackOfferConfig[]> {
  const payload = await getPayloadClient()
  try {
    const raw = await payload.findGlobal({ slug: 'pack-offer', overrideAccess: true })
    // parsePackOffers gère aussi l'ancien format à une seule offre (avant migration)
    return parsePackOffers(raw)
  } catch {
    // Global pas encore initialisé (avant le premier enregistrement dans l'admin)
    return []
  }
}
