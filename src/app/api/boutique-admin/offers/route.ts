import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import configPromise from '@payload-config'
import { requireAuth, unauthorizedResponse } from '@/lib/boutique-admin-auth'

/**
 * GET  /api/boutique-admin/offers — lit la config des offres pack
 * POST /api/boutique-admin/offers — enregistre les offres (authentification requise)
 *
 * Depuis décembre 2026 le global contient un TABLEAU d'offres : la boutique en
 * fait tourner plusieurs en parallèle (ensembles, robes…).
 */

interface OfferBody {
  enabled?: boolean
  titleAr?: string
  subtitleAr?: string
  products?: Array<string | number>
  packQuantity?: number
  packPrice?: number
  repeatable?: boolean
}

// On ne recopie que les champs attendus — pas de spread d'un corps de requête non filtré
function sanitizeOffer(body: OfferBody) {
  return {
    enabled: body.enabled === true,
    titleAr: (body.titleAr ?? '').trim(),
    subtitleAr: (body.subtitleAr ?? '').trim(),
    products: Array.isArray(body.products) ? body.products : [],
    packQuantity: Math.max(2, Math.floor(Number(body.packQuantity) || 2)),
    packPrice: Math.max(0, Math.round(Number(body.packPrice) || 0)),
    repeatable: body.repeatable !== false,
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth) return unauthorizedResponse()
  try {
    const payload = await getPayload({ config: configPromise })
    // depth 1 : on veut le nom des produits sélectionnés pour les afficher dans l'admin
    const offer = await payload.findGlobal({ slug: 'pack-offer', depth: 1, overrideAccess: true })
    return NextResponse.json({ offer })
  } catch (err) {
    console.error('[boutique-admin/offers GET]', err)
    return NextResponse.json({ offer: {} }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth) return unauthorizedResponse()
  try {
    const body = await req.json() as { offers?: OfferBody[] }
    const offers = (Array.isArray(body.offers) ? body.offers : []).map(sanitizeOffer)

    const payload = await getPayload({ config: configPromise })
    // On écrit uniquement le tableau. Les anciens champs à plat du global ne sont
    // plus touchés : ils ne servent que de secours tant que la migration de la
    // base n'a pas eu lieu, et le tableau prend le dessus dès qu'il est rempli.
    await payload.updateGlobal({ slug: 'pack-offer', data: { offers }, overrideAccess: true })

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[boutique-admin/offers POST]', err)
    return NextResponse.json({ error: 'Sauvegarde échouée' }, { status: 500 })
  }
}
