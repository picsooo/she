// ─────────────────────────────────────────────────────────────────────────────
// Correspondance entre NOS noms de communes (src/lib/algeria-geo.ts) et ceux
// attendus par Yalidine.
//
// POURQUOI CE FICHIER EXISTE : Yalidine refuse un colis dont le `to_commune_name`
// ne correspond pas EXACTEMENT à son référentiel, et les deux orthographes
// divergent souvent d'une ou deux lettres :
//     nous « Machraa-Houari-Boumediene »  ·  Yalidine « Mechraa Houari Boumedienne »
//     nous « Mogheul »                    ·  Yalidine « Mougheul »
// Les correspondances exactes ou par inclusion ne rattrapent pas ça : il faut une
// comparaison tolérante aux fautes (distance de Levenshtein).
//
// Une commande bloquée ici, c'est une vraie vente qui ne part pas — d'où les
// passes successives, de la plus stricte à la plus tolérante.
// ─────────────────────────────────────────────────────────────────────────────

/** Minuscules, sans accents, tirets et apostrophes remplacés par des espaces */
export function normalizeCommune(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[-_']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Équivalences d'écriture très fréquentes entre notre référentiel et celui de
// Yalidine. La plus courante est kabyle : « Beni X » chez nous ↔ « Aït X » /
// « Ath X » chez Yalidine (Beni Yenni = Aït Yenni, Beni Maouche = Aït Maouche…).
// Sans ça, ces communes ne correspondent jamais : les deux noms n'ont qu'un mot
// en commun et la ressemblance globale reste trop faible.
function unifyVariants(s: string): string {
  return s
    .replace(/\b(ait|ayt|ath|at|bni|beni|benni)\b/g, 'beni')
    // Yalidine colle parfois le préfixe au nom : « Benimaouche » / « Aitmelikeche »
    .replace(/\b(beni|ait|ath)([a-z]{3,})\b/g, 'beni $2')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Normalisation agressive : retire les articles et préfixes très courants */
function deepNormalize(s: string): string {
  return normalizeCommune(s)
    .replace(/\b(el|les?|la|des?|du|ben|beni|bou|sidi|ain|oued|bir|ksar|bordj|djebel|mohamed|med)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Mots significatifs (≥ 3 caractères) */
function getTokens(s: string): string[] {
  return normalizeCommune(s).split(/\s+/).filter((w) => w.length >= 3)
}

/** Distance de Levenshtein (nombre d'éditions pour passer de a à b) */
function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length

  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min(current[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost)
    }
    prev = current
  }
  return prev[b.length]
}

/** Ressemblance entre 0 (rien à voir) et 1 (identique) */
export function similarity(a: string, b: string): number {
  const max = Math.max(a.length, b.length)
  if (max === 0) return 1
  return 1 - levenshtein(a, b) / max
}

// Seuils choisis sur les cas réels : « machraa… » vs « mechraa… » vaut 0,93 ;
// deux communes différentes de la même wilaya tombent sous 0,70.
const FULL_THRESHOLD = 0.82
const TOKEN_THRESHOLD = 0.80
/** Écart minimal avec le 2e candidat : en dessous, le choix est trop ambigu pour être sûr */
const AMBIGUITY_MARGIN = 0.04

export interface CommuneMatch {
  /** Le nom EXACT à envoyer à Yalidine */
  name: string
  /** Comment il a été trouvé — utile pour comprendre un cas douteux dans les logs */
  method: string
}

/**
 * Cherche le nom Yalidine correspondant à l'un de nos noms de commune.
 * `candidates` = les noms renvoyés par Yalidine pour la wilaya de destination.
 */
export function matchYalidineCommune(candidates: string[], ourNameFr: string): CommuneMatch | null {
  if (!ourNameFr || candidates.length === 0) return null

  const ourNorm = normalizeCommune(ourNameFr)

  // 1) Correspondance exacte (insensible à la casse)
  const pass1 = candidates.find((c) => c.toLowerCase() === ourNameFr.toLowerCase())
  if (pass1) return { name: pass1, method: 'exact' }

  // 2) Normalisée (sans accents ni tirets)
  const pass2 = candidates.find((c) => normalizeCommune(c) === ourNorm)
  if (pass2) return { name: pass2, method: 'normalisé' }

  // 3) Notre nom contient le nom Yalidine (Yalidine supprime parfois les préfixes)
  const pass3 = candidates.find((c) => {
    const yn = normalizeCommune(c)
    return yn.length >= 5 && ourNorm.includes(yn)
  })
  if (pass3) return { name: pass3, method: 'inclusion-yalidine' }

  // 4) Le nom Yalidine contient le nôtre
  const pass4 = candidates.find((c) => ourNorm.length >= 5 && normalizeCommune(c).includes(ourNorm))
  if (pass4) return { name: pass4, method: 'inclusion-locale' }

  // 5) Normalisation agressive (articles et préfixes retirés)
  const ourDeep = deepNormalize(ourNameFr)
  if (ourDeep.length >= 3) {
    const pass5 = candidates.find((c) => deepNormalize(c) === ourDeep)
    if (pass5) return { name: pass5, method: 'préfixes-retirés' }
  }

  // 6) Par mots : tous nos mots significatifs présents chez Yalidine, ou l'inverse
  const ourTokens = getTokens(ourNameFr)
  if (ourTokens.length > 0) {
    const pass6 = candidates.find((c) => {
      const yn = normalizeCommune(c)
      return ourTokens.every((t) => yn.includes(t))
    })
    if (pass6) return { name: pass6, method: 'mots-inclus' }

    const pass6b = candidates.find((c) => {
      const yTokens = getTokens(c)
      return yTokens.length > 0 && yTokens.every((t) => ourNorm.includes(t))
    })
    if (pass6b) return { name: pass6b, method: 'mots-inclus-inverse' }
  }

  // 7) Sans les espaces (« AinTaya » vs « Ain Taya »)
  const ourCompact = ourNorm.replace(/\s/g, '')
  if (ourCompact.length >= 5) {
    const pass7 = candidates.find((c) => normalizeCommune(c).replace(/\s/g, '') === ourCompact)
    if (pass7) return { name: pass7, method: 'sans-espaces' }
  }

  // 8) Ressemblance globale — rattrape les différences d'orthographe
  //    (« Machraa-Houari-Boumediene » ↔ « Mechraa Houari Boumedienne »)
  //    On retient la meilleure des trois comparaisons : telle quelle, avec les
  //    variantes d'écriture unifiées (Beni/Aït), et sans les espaces
  //    (« Benyagoub » ↔ « Beni Yagoub »).
  const ourUnified = unifyVariants(ourNorm)
  const ourCompactAll = ourUnified.replace(/\s/g, '')
  const scoreOf = (candidate: string): number => {
    const yn = normalizeCommune(candidate)
    const yUnified = unifyVariants(yn)
    return Math.max(
      similarity(ourNorm, yn),
      similarity(ourUnified, yUnified),
      similarity(ourCompactAll, yUnified.replace(/\s/g, '')),
    )
  }

  const scored = candidates
    .map((c) => ({ name: c, score: scoreOf(c) }))
    .sort((a, b) => b.score - a.score)

  const best = scored[0]
  const second = scored[1]
  if (best && best.score >= FULL_THRESHOLD) {
    // Deux candidats presque aussi proches : on préfère échouer plutôt que
    // d'expédier un colis dans la mauvaise commune.
    if (!second || best.score - second.score >= AMBIGUITY_MARGIN) {
      return { name: best.name, method: `ressemblance ${(best.score * 100).toFixed(0)}%` }
    }
  }

  // 9) Ressemblance mot à mot — rattrape un mot mal orthographié dans un nom composé
  if (ourTokens.length > 0) {
    const tokenScored = candidates
      .map((c) => {
        const yTokens = getTokens(c)
        if (yTokens.length === 0) return { name: c, score: 0 }
        // Chaque mot de notre nom doit trouver un mot proche chez Yalidine
        const scores = ourTokens.map((t) =>
          Math.max(...yTokens.map((y) => Math.max(similarity(t, y), similarity(unifyVariants(t), unifyVariants(y))))),
        )
        const worst = Math.min(...scores)
        return { name: c, score: worst }
      })
      .sort((a, b) => b.score - a.score)

    const bestToken = tokenScored[0]
    const secondToken = tokenScored[1]
    if (bestToken && bestToken.score >= TOKEN_THRESHOLD) {
      if (!secondToken || bestToken.score - secondToken.score >= AMBIGUITY_MARGIN) {
        return { name: bestToken.name, method: `mots proches ${(bestToken.score * 100).toFixed(0)}%` }
      }
    }
  }

  return null
}

/**
 * Les noms Yalidine les plus proches du nôtre.
 * Sert à écrire un message d'erreur utile quand aucune correspondance n'est sûre :
 * l'admin voit tout de suite quels noms la wilaya accepte réellement.
 */
export function closestCommunes(candidates: string[], ourNameFr: string, limit = 3): string[] {
  const ourNorm = normalizeCommune(ourNameFr)
  const ourUnified = unifyVariants(ourNorm)
  return candidates
    .map((c) => ({
      name: c,
      score: Math.max(
        similarity(ourNorm, normalizeCommune(c)),
        similarity(ourUnified, unifyVariants(normalizeCommune(c))),
      ),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((c) => c.name)
}
