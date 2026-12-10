import Link from 'next/link'
import { ProductCard } from '@/components/product/ProductCard'
import { formatPrice, t } from '@/lib/translations'
import type { PackOfferConfig } from '@/lib/pack-offer'
import type { Product } from '@/payload-types'

// Section d'accueil mettant en avant une offre pack et ses articles.
//
// POURQUOI ELLE EST GÉNÉRIQUE : elle est alimentée par le global `pack-offer`.
// Quand le client crée une nouvelle offre dans /boutique-admin/offers, sa
// section apparaît toute seule sur l'accueil — aucun code à retoucher.
export function PackOfferSection({
  offer,
  products,
}: {
  offer: PackOfferConfig
  products: Product[]
}) {
  // Une offre sans assez d'articles publiés n'a rien à montrer
  if (products.length < offer.packQuantity) return null

  return (
    <section className="py-10 px-4">
      <div className="mx-auto max-w-7xl overflow-hidden rounded-3xl border border-[#CEA060]/40 bg-gradient-to-b from-[#FEF9F0] to-white">
        {/* En-tête de l'offre */}
        <div className="border-b border-[#CEA060]/25 px-5 py-6 text-center sm:px-10 sm:py-8">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#9F6F3B]">
            {t.offer.special}
          </p>

          <h2 className="text-2xl font-extrabold leading-tight text-foreground sm:text-3xl">
            <span aria-hidden className="me-2">🎁</span>
            {offer.titleAr}
          </h2>

          {offer.subtitleAr && (
            <p className="mt-2 text-sm text-[#9F6F3B] sm:text-base">{offer.subtitleAr}</p>
          )}

          {/* Règle chiffrée, pour qu'il n'y ait aucune ambiguïté sur le prix */}
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#E93D91] px-5 py-2 text-sm font-extrabold text-white shadow-sm">
            {t.offer.rule(offer.packQuantity, formatPrice(offer.packPrice))}
          </p>

          {/* Mention « dans la limite du stock disponible » */}
          <p className="mt-3 text-xs text-foreground/50">{t.offer.stockLimit}</p>

          <div className="mx-auto mt-4 h-px w-16 bg-[#CEA060]" />
        </div>

        {/* Articles concernés */}
        <div className="p-4 sm:p-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>

          <div className="mt-6 text-center">
            <Link
              href="/products"
              className="inline-block rounded-full border border-[#E93D91] px-7 py-2.5 text-sm font-semibold text-[#E93D91] transition-all hover:bg-[#E93D91] hover:text-white"
            >
              {t.offer.shopNow} ←
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
