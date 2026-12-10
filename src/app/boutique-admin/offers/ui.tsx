'use client'

import React from 'react'

// Types et petits composants partagés par l'écran des offres pack.
// Extraits de page.tsx le jour où l'écran est passé au multi-offres :
// la page orchestre, ces blocs affichent.

export interface Variation {
  regularPrice?: number
  salePrice?: number
}

export interface AdminProduct {
  id: string | number
  nameAr?: string
  nameFr?: string
  variations?: Variation[]
  images?: Array<{ image?: { url?: string; thumbnailURL?: string } }>
}

/** Une offre en cours d'édition dans l'écran admin */
export interface EditableOffer {
  /** Clé stable côté React (les offres n'ont pas d'ID tant qu'elles ne sont pas enregistrées) */
  key: string
  enabled: boolean
  titleAr: string
  subtitleAr: string
  packQuantity: number
  packPrice: number
  repeatable: boolean
  products: AdminProduct[]
}

export const fmt = (n: number) => new Intl.NumberFormat('fr-DZ').format(n) + ' DA'

/** Prix effectif d'un produit = plus petit prix parmi ses variations (promo prise en compte) */
export function minPriceOf(product: AdminProduct): number {
  const prices = (product.variations ?? [])
    .map(v => (v.salePrice && v.salePrice > 0 && v.salePrice < (v.regularPrice ?? 0) ? v.salePrice : v.regularPrice ?? 0))
    .filter(p => p > 0)
  return prices.length ? Math.min(...prices) : 0
}

export function thumbOf(product: AdminProduct): string | null {
  const img = product.images?.[0]?.image
  return img?.thumbnailURL ?? img?.url ?? null
}

export function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div style={{
      background: '#fff', border: '1px solid #E3E5E7', borderRadius: 14,
      padding: 18, marginBottom: 16,
    }}>
      {title && (
        <div style={{ fontSize: 13, fontWeight: 700, color: '#1A1A1A', marginBottom: 14 }}>{title}</div>
      )}
      {children}
    </div>
  )
}

export function Field({
  label, value, onChange, hint, type = 'text', rtl = false,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  hint?: string
  type?: string
  rtl?: boolean
}) {
  return (
    <div>
      <label style={{
        fontSize: 11, fontWeight: 600, color: '#6D7175',
        textTransform: 'uppercase', letterSpacing: '0.06em',
      }}>
        {label}
      </label>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        dir={rtl ? 'rtl' : undefined}
        style={{
          width: '100%', marginTop: 5, padding: '9px 12px', borderRadius: 9,
          border: '1.5px solid #E3E5E7', fontSize: 13, outline: 'none', boxSizing: 'border-box',
        }}
      />
      {hint && <div style={{ fontSize: 11, color: '#9A9A9A', marginTop: 4 }}>{hint}</div>}
    </div>
  )
}

export function Thumb({ url }: { url: string | null }) {
  return (
    <div style={{
      width: 36, height: 44, borderRadius: 7, flexShrink: 0,
      background: '#F7F5F2', overflow: 'hidden',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <span style={{ fontSize: 9, color: '#CEA060', fontWeight: 700 }}>SHE</span>
      )}
    </div>
  )
}
