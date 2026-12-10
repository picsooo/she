'use client'

import { useEffect, useState } from 'react'
import { usePackOffers } from './PackOfferProvider'
import { activePackOffers } from '@/lib/pack-offer'
import { formatPrice, t } from '@/lib/translations'

// Bandeau d'annonce en haut du site : « 2 قطع = 6.000 دج · في حدود المخزون المتوفر ».
//
// Il défile entre les offres actives quand il y en a plusieurs, pour qu'aucune
// ne soit cachée, et se ferme définitivement si la cliente clique sur ✕
// (mémorisé 24 h, sinon le bandeau redevient agaçant à chaque page).

const DISMISS_KEY = 'she-offer-bar-dismissed'
const DISMISS_HOURS = 24
const ROTATE_MS = 5000

export function PackOfferBar() {
  const offers = activePackOffers(usePackOffers()).filter((o) => o.titleAr)
  const [visible, setVisible] = useState(false)
  const [index, setIndex] = useState(0)

  // Lecture du « déjà fermé » après le montage : le serveur ne connaît pas
  // localStorage, afficher directement provoquerait un écart d'hydratation.
  useEffect(() => {
    try {
      const until = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
      setVisible(Date.now() > until)
    } catch {
      setVisible(true)
    }
  }, [])

  // Rotation entre les offres
  useEffect(() => {
    if (offers.length < 2) return
    const timer = setInterval(() => setIndex((i) => (i + 1) % offers.length), ROTATE_MS)
    return () => clearInterval(timer)
  }, [offers.length])

  if (!visible || offers.length === 0) return null

  const offer = offers[index % offers.length]

  function dismiss() {
    setVisible(false)
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_HOURS * 3600 * 1000))
    } catch {
      /* navigation privée : le bandeau reviendra au prochain chargement */
    }
  }

  return (
    <div className="relative bg-[#E93D91] text-white">
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 px-10 py-2 text-center">
        <span aria-hidden className="text-sm">🎁</span>
        <p className="text-[12px] font-bold leading-tight sm:text-sm">
          {offer.titleAr}
          <span className="mx-1.5 opacity-60">·</span>
          <span className="font-semibold opacity-90">
            {t.offer.rule(offer.packQuantity, formatPrice(offer.packPrice))}
          </span>
          <span className="mx-1.5 opacity-60">·</span>
          <span className="text-[11px] font-medium opacity-80">{t.offer.stockLimit}</span>
        </p>
      </div>

      <button
        type="button"
        onClick={dismiss}
        aria-label={t.offer.close}
        className="absolute end-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
      >
        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}
