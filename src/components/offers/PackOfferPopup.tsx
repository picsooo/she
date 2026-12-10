'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePackOffers } from './PackOfferProvider'
import { activePackOffers } from '@/lib/pack-offer'
import { formatPrice, t } from '@/lib/translations'

// Pop-up d'annonce de l'offre, affichée une fois par jour.
//
// Elle s'ouvre après un court délai : ouvrir pendant le chargement de la page
// donne l'impression d'une pub intrusive et fait fuir avant même que la photo
// produit soit visible.

const SEEN_KEY = 'she-offer-popup-seen'
const SEEN_HOURS = 24
const DELAY_MS = 3000

export function PackOfferPopup() {
  const offers = activePackOffers(usePackOffers()).filter((o) => o.titleAr)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (offers.length === 0) return

    let until = 0
    try {
      until = Number(localStorage.getItem(SEEN_KEY) ?? 0)
    } catch {
      /* navigation privée : on affiche quand même */
    }
    if (Date.now() <= until) return

    const timer = setTimeout(() => setOpen(true), DELAY_MS)
    return () => clearTimeout(timer)
  }, [offers.length])

  // La touche Échap ferme la fenêtre — réflexe attendu sur une modale
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!open || offers.length === 0) return null

  function close() {
    setOpen(false)
    try {
      localStorage.setItem(SEEN_KEY, String(Date.now() + SEEN_HOURS * 3600 * 1000))
    } catch {
      /* rien à mémoriser : la pop-up réapparaîtra au prochain chargement */
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={close}
    >
      <div
        className="relative w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={close}
          aria-label={t.offer.close}
          className="absolute end-3 top-3 z-10 rounded-full bg-black/5 p-2 text-foreground/50 transition-colors hover:bg-black/10 hover:text-foreground"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <div className="bg-gradient-to-b from-[#FEF9F0] to-white px-6 pb-6 pt-8 text-center">
          <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.2em] text-[#9F6F3B]">
            {t.offer.special}
          </p>

          {/* Une offre par bloc : la cliente voit toutes celles en cours */}
          <div className="space-y-5">
            {offers.map((offer, i) => (
              <div key={offer.id ?? i}>
                <p className="text-xl font-extrabold leading-tight text-foreground">
                  <span aria-hidden className="me-1.5">🎁</span>
                  {offer.titleAr}
                </p>
                {offer.subtitleAr && (
                  <p className="mt-1.5 text-xs leading-snug text-foreground/60">{offer.subtitleAr}</p>
                )}
                <p className="mt-2.5 inline-block rounded-full bg-[#E93D91] px-4 py-1.5 text-sm font-extrabold text-white">
                  {t.offer.rule(offer.packQuantity, formatPrice(offer.packPrice))}
                </p>
              </div>
            ))}
          </div>

          <div className="mx-auto my-5 h-px w-14 bg-[#CEA060]" />

          {/* Mention « dans la limite du stock disponible » */}
          <p className="text-[11px] text-foreground/45">{t.offer.stockLimit}</p>

          <Link
            href="/products"
            onClick={close}
            className="mt-5 block w-full rounded-xl bg-[#E93D91] py-3 text-sm font-extrabold text-white transition-colors hover:bg-[#D32D80]"
          >
            {t.offer.shopNow}
          </Link>
        </div>
      </div>
    </div>
  )
}
