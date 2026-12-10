// ─────────────────────────────────────────────────────────────────────────────
// Offre pack : « N articles achetés = prix fixe »
// Exemple en production : 2 ensembles au choix = 10 000 DA (au lieu de 11 600).
//
// POURQUOI CE FICHIER EXISTE :
// le panier (navigateur) et la Server Action createOrder (serveur) appellent
// TOUS LES DEUX computePackOffer(). Une seule règle, un seul code — le montant
// affiché à la cliente et le montant réellement facturé ne peuvent pas diverger.
// Le serveur ne fait jamais confiance au total envoyé par le navigateur : il le
// recalcule avec cette même fonction à partir des prix lus en base.
// ─────────────────────────────────────────────────────────────────────────────

// Configuration de l'offre, telle que le client la règle depuis /boutique-admin
export interface PackOfferConfig {
  /** Identifiant de la ligne d'offre (clé React côté admin) — absent sur l'ancienne offre unique */
  id?: string
  enabled: boolean
  titleAr: string
  subtitleAr?: string | null
  /** IDs des produits éligibles (toujours comparés en string : SQLite renvoie des nombres) */
  productIds: string[]
  /** Nombre d'articles qui forment un pack (2 pour l'offre actuelle) */
  packQuantity: number
  /** Prix total du pack en DZD (10 000 pour l'offre actuelle) */
  packPrice: number
  /** true : l'offre se répète (4 articles = 2 packs). false : une seule fois par commande. */
  repeatable: boolean
}

// Une ligne de panier réduite à ce dont l'offre a besoin
export interface PackLine {
  productId: string
  unitPrice: number
  quantity: number
}

export interface PackResult {
  /** Remise totale en DZD à soustraire du sous-total */
  discount: number
  /** Nombre de packs complets formés */
  packs: number
  /** Nombre d'articles éligibles dans le panier */
  eligibleUnits: number
  /** Articles manquants pour compléter le pack suivant (0 si aucun pack en cours) */
  unitsToNextPack: number
}

export const EMPTY_PACK_RESULT: PackResult = {
  discount: 0,
  packs: 0,
  eligibleUnits: 0,
  unitsToNextPack: 0,
}

// L'offre n'est active que si elle est complètement renseignée — une config
// à moitié remplie dans l'admin ne doit jamais fausser un prix.
export function isPackOfferActive(offer: PackOfferConfig | null | undefined): offer is PackOfferConfig {
  return (
    !!offer &&
    offer.enabled === true &&
    Array.isArray(offer.productIds) &&
    offer.productIds.length > 0 &&
    offer.packQuantity >= 2 &&
    offer.packPrice > 0
  )
}

// Ce produit fait-il partie de l'offre ? Sert à afficher le badge sur les cartes.
export function isProductInPackOffer(
  productId: string | number,
  offer: PackOfferConfig | null | undefined,
): boolean {
  return isPackOfferActive(offer) && offer.productIds.includes(String(productId))
}

/**
 * Calcule la remise apportée par l'offre pack sur un panier.
 *
 * Exemple avec packQuantity=2, packPrice=10000 et des ensembles à 5 800 :
 *   2 articles → 11 600 - 10 000 = 1 600 DA de remise
 *   3 articles → 1 pack + 1 article au prix normal = 1 600 DA de remise
 *   4 articles → 2 packs = 3 200 DA de remise
 */
export function computePackOffer(
  lines: PackLine[],
  offer: PackOfferConfig | null | undefined,
): PackResult {
  if (!isPackOfferActive(offer)) return EMPTY_PACK_RESULT

  // On déplie les lignes en articles individuels : un pack se compte en articles,
  // pas en lignes de panier (2 fois le même modèle en 2 tailles = 2 articles).
  const units: number[] = []
  for (const line of lines) {
    if (!offer.productIds.includes(String(line.productId))) continue
    // Les cadeaux offerts (prix 0, ex: le chapeau burkini) n'entrent pas dans l'offre
    if (line.unitPrice <= 0) continue
    const qty = Math.max(0, Math.floor(line.quantity))
    for (let i = 0; i < qty; i++) units.push(line.unitPrice)
  }

  // Les articles les plus chers entrent en premier dans les packs : c'est ce qui
  // avantage le plus la cliente, donc ce qu'elle s'attend à voir sur son total.
  units.sort((a, b) => b - a)

  const maxPacks = Math.floor(units.length / offer.packQuantity)
  const packs = offer.repeatable ? maxPacks : Math.min(maxPacks, 1)

  let discount = 0
  for (let p = 0; p < packs; p++) {
    const group = units.slice(p * offer.packQuantity, (p + 1) * offer.packQuantity)
    const groupTotal = group.reduce((sum, unitPrice) => sum + unitPrice, 0)
    // Garde-fou : si le prix du pack est supérieur aux prix réels, on ne touche à rien.
    // Sans ça, une mauvaise saisie dans l'admin ferait AUGMENTER le total.
    if (groupTotal > offer.packPrice) discount += groupTotal - offer.packPrice
  }

  // Combien d'articles manquent pour déclencher le pack suivant ? Sert à afficher
  // « ajoutez 1 article et payez 10 000 DA » dans le panier.
  const remainder = units.length % offer.packQuantity
  const canFormAnotherPack = offer.repeatable || packs === 0
  const unitsToNextPack = canFormAnotherPack && remainder > 0 ? offer.packQuantity - remainder : 0

  return {
    discount: Math.round(discount),
    packs,
    eligibleUnits: units.length,
    unitsToNextPack,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PLUSIEURS OFFRES EN PARALLÈLE
//
// POURQUOI : à partir de décembre 2026 la boutique fait tourner deux offres en
// même temps (ex: « 2 ensembles = 10 000 DA » ET « 2 robes = 6 000 DA »). Chaque
// offre a sa propre liste de produits, son propre prix et son propre titre.
//
// RÈGLE D'ATTRIBUTION : un produit n'appartient qu'à UNE SEULE offre — la
// première de la liste qui le contient. Sans cette règle, un article présent
// dans deux offres serait remisé deux fois et le total deviendrait faux.
// L'écran /boutique-admin/offers prévient le client quand un produit est en
// double, pour qu'il sache quelle offre va réellement s'appliquer.
// ─────────────────────────────────────────────────────────────────────────────

/** Résultat d'une offre donnée sur le panier, avec l'offre qui l'a produit */
export interface AppliedPackOffer extends PackResult {
  offer: PackOfferConfig
}

export interface PackOffersResult {
  /** Remise totale, toutes offres confondues */
  discount: number
  /** Une entrée par offre ayant au moins un article éligible dans le panier */
  applied: AppliedPackOffer[]
}

export const EMPTY_PACK_OFFERS_RESULT: PackOffersResult = { discount: 0, applied: [] }

/** Ne garde que les offres complètement renseignées et activées */
export function activePackOffers(
  offers: PackOfferConfig[] | null | undefined,
): PackOfferConfig[] {
  return (offers ?? []).filter(isPackOfferActive)
}

/**
 * Découpe les offres pour qu'aucun produit n'apparaisse dans deux d'entre elles.
 * La première offre de la liste garde le produit ; les suivantes le perdent.
 */
function dedupeOfferProducts(offers: PackOfferConfig[]): PackOfferConfig[] {
  const claimed = new Set<string>()
  const result: PackOfferConfig[] = []

  for (const offer of offers) {
    const own = offer.productIds.filter((id) => !claimed.has(id))
    own.forEach((id) => claimed.add(id))
    // Une offre dont tous les produits sont déjà pris par une offre précédente
    // ne sert plus à rien : on la retire au lieu de la laisser remiser du vide.
    if (own.length > 0) result.push({ ...offer, productIds: own })
  }

  return result
}

/** L'offre qui s'applique à ce produit (la première qui le contient), ou null */
export function findPackOfferForProduct(
  productId: string | number,
  offers: PackOfferConfig[] | null | undefined,
): PackOfferConfig | null {
  const id = String(productId)
  return dedupeOfferProducts(activePackOffers(offers)).find((o) => o.productIds.includes(id)) ?? null
}

/**
 * Calcule la remise totale apportée par TOUTES les offres actives sur un panier.
 * Chaque offre est calculée indépendamment, sur ses seuls produits, avec la même
 * fonction computePackOffer() que lorsqu'il n'y avait qu'une offre.
 */
export function computePackOffers(
  lines: PackLine[],
  offers: PackOfferConfig[] | null | undefined,
): PackOffersResult {
  const scoped = dedupeOfferProducts(activePackOffers(offers))
  if (scoped.length === 0) return EMPTY_PACK_OFFERS_RESULT

  const applied: AppliedPackOffer[] = []
  let discount = 0

  for (const offer of scoped) {
    const result = computePackOffer(lines, offer)
    discount += result.discount
    // On n'affiche une offre dans le panier que si elle concerne vraiment
    // un article présent — sinon la cliente verrait des offres hors sujet.
    if (result.eligibleUnits > 0) applied.push({ ...result, offer })
  }

  return { discount, applied }
}

/** Libellé stocké sur la commande : titres des offres qui ont réellement remisé */
export function packOffersLabel(result: PackOffersResult): string {
  return result.applied
    .filter((a) => a.discount > 0)
    .map((a) => a.offer.titleAr)
    .filter(Boolean)
    .join(' + ')
}

/**
 * Lit le global Payload `pack-offer` et renvoie la liste des offres.
 *
 * Compatibilité : tant que la migration n'a pas été lancée en production, le
 * tableau `offers` n'existe pas et l'offre vit encore dans les champs à plat
 * du global. On retombe alors sur cette ancienne offre — le site continue de
 * tourner normalement entre le déploiement du code et la migration de la base.
 */
export function parsePackOffers(raw: unknown): PackOfferConfig[] {
  if (!raw || typeof raw !== 'object') return []

  const g = raw as {
    enabled?: boolean
    titleAr?: string
    subtitleAr?: string | null
    products?: unknown[] | null
    packQuantity?: number
    packPrice?: number
    repeatable?: boolean
    offers?: unknown[] | null
  }

  // Le champ relationship renvoie soit des IDs bruts (depth 0) soit des objets produit
  const toIds = (list: unknown[] | null | undefined): string[] =>
    (list ?? []).map((p) =>
      typeof p === 'object' && p !== null ? String((p as { id: string | number }).id) : String(p),
    )

  const fromRow = (row: unknown, index: number): PackOfferConfig => {
    const o = (row ?? {}) as {
      id?: string | number
      enabled?: boolean
      titleAr?: string
      subtitleAr?: string | null
      products?: unknown[] | null
      packQuantity?: number
      packPrice?: number
      repeatable?: boolean
    }
    return {
      id: String(o.id ?? index),
      enabled: o.enabled === true,
      titleAr: o.titleAr ?? '',
      subtitleAr: o.subtitleAr ?? null,
      productIds: toIds(o.products),
      packQuantity: o.packQuantity ?? 2,
      packPrice: o.packPrice ?? 0,
      repeatable: o.repeatable !== false,
    }
  }

  if (Array.isArray(g.offers) && g.offers.length > 0) {
    return g.offers.map(fromRow)
  }

  // ── Ancienne offre unique (avant migration) ───────────────────────────────
  const legacyIds = toIds(g.products)
  if (legacyIds.length === 0 && !g.titleAr) return []

  return [
    {
      id: 'legacy',
      enabled: g.enabled === true,
      titleAr: g.titleAr ?? '',
      subtitleAr: g.subtitleAr ?? null,
      productIds: legacyIds,
      packQuantity: g.packQuantity ?? 2,
      packPrice: g.packPrice ?? 0,
      repeatable: g.repeatable !== false,
    },
  ]
}
