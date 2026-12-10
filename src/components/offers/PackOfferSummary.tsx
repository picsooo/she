'use client'

import { formatPrice, t } from '@/lib/translations'
import type { CartTotals } from '@/hooks/useCartTotals'

// Lignes « خصم العرض » + incitations à compléter chaque pack.
// Composant unique réutilisé par le drawer, la page panier et le checkout :
// les trois écrans affichent donc exactement la même chose.
//
// Plusieurs offres peuvent tourner en même temps (ex: ensembles ET robes) :
// on affiche une ligne de remise par offre, avec son titre, pour que la cliente
// comprenne d'où vient chaque réduction.
export function PackOfferSummary({ totals, compact = false }: { totals: CartTotals; compact?: boolean }) {
  const { applied } = totals

  // Rien à dire si aucune offre active ne concerne le panier
  if (applied.length === 0) return null

  const discounting = applied.filter((a) => a.discount > 0)
  // Le titre de l'offre n'est utile que s'il y en a plusieurs en jeu —
  // avec une seule offre, « خصم العرض » suffit et la ligne reste courte.
  const showOfferTitle = discounting.length > 1

  return (
    <>
      {discounting.map((a, i) => (
        <div key={a.offer.id ?? i} className="flex justify-between text-sm font-semibold text-[#E93D91]">
          <span className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden>🎁</span>
            <span className="truncate">
              {t.cart.packDiscount}
              {showOfferTitle && a.offer.titleAr ? ` — ${a.offer.titleAr}` : ''}
            </span>
          </span>
          <span className="shrink-0">− {formatPrice(a.discount)}</span>
        </div>
      ))}

      {/* Confirmation que l'offre est prise en compte — uniquement si elle fait
          vraiment baisser le prix, jamais sur une config qui ne remise rien */}
      {!compact && discounting.length > 0 && (
        <p className="text-xs text-[#E93D91]/80">
          {t.cart.packApplied(discounting.reduce((sum, a) => sum + a.packs, 0))}
        </p>
      )}

      {/* Incitation : il manque N article(s) pour déclencher le pack suivant */}
      {applied
        .filter((a) => a.unitsToNextPack > 0)
        .map((a, i) => (
          <div key={`next-${a.offer.id ?? i}`} className="rounded-xl border border-[#CEA060]/40 bg-[#FEF9F0] px-3 py-2">
            <p className="text-xs font-semibold text-[#9F6F3B]">
              {t.cart.packAddMore(a.unitsToNextPack)}
            </p>
            {a.offer.titleAr && (
              <p className="mt-0.5 text-[11px] text-[#9F6F3B]/80">{a.offer.titleAr}</p>
            )}
            {a.offer.subtitleAr && (
              <p className="mt-0.5 text-[10px] text-[#9F6F3B]/70 leading-snug">{a.offer.subtitleAr}</p>
            )}
          </div>
        ))}
    </>
  )
}
