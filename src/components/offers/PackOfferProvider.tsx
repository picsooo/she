'use client'

import { createContext, useContext } from 'react'
import type { PackOfferConfig } from '@/lib/pack-offer'

// Rend la configuration des offres pack disponible partout côté client
// (panier, drawer, checkout, cartes produit) sans la re-télécharger à chaque page.
// Elle est lue une seule fois côté serveur dans le layout frontend.
const PackOffersContext = createContext<PackOfferConfig[]>([])

export function PackOfferProvider({
  offers,
  children,
}: {
  offers: PackOfferConfig[] | null
  children: React.ReactNode
}) {
  return <PackOffersContext.Provider value={offers ?? []}>{children}</PackOffersContext.Provider>
}

/** Toutes les offres configurées (actives ou non — le calcul filtre ensuite) */
export function usePackOffers(): PackOfferConfig[] {
  return useContext(PackOffersContext)
}
