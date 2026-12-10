'use client'

import React, { useEffect, useState } from 'react'
import { OfferEditor } from './OfferEditor'
import type { AdminProduct, EditableOffer } from './ui'

// Écran de pilotage des offres pack « N articles = prix fixe ».
// Plusieurs offres tournent en parallèle (ex: 2 ensembles = 10 000 DA ET
// 2 robes = 6 000 DA) : cette page gère la liste, OfferEditor gère chaque offre.

// Forme brute d'une offre telle que l'API la renvoie (produits en objets, depth 1)
interface RawOffer {
  id?: string | number
  enabled?: boolean
  titleAr?: string
  subtitleAr?: string | null
  products?: unknown[]
  packQuantity?: number
  packPrice?: number
  repeatable?: boolean
}

let keyCounter = 0
const nextKey = () => `offer-${++keyCounter}`

function toEditable(raw: RawOffer): EditableOffer {
  return {
    key: nextKey(),
    enabled: raw.enabled === true,
    titleAr: raw.titleAr ?? '',
    subtitleAr: raw.subtitleAr ?? '',
    packQuantity: raw.packQuantity ?? 2,
    packPrice: raw.packPrice ?? 10000,
    repeatable: raw.repeatable !== false,
    // depth 1 → les produits arrivent en objets complets ; on ignore les IDs nus
    products: (raw.products ?? []).filter(
      (p): p is AdminProduct => typeof p === 'object' && p !== null,
    ),
  }
}

function emptyOffer(): EditableOffer {
  return {
    key: nextKey(),
    enabled: false,
    titleAr: '',
    subtitleAr: 'اختاري قطعتين: نفس الموديل أو موديلين مختلفين',
    packQuantity: 2,
    packPrice: 6000,
    repeatable: true,
    products: [],
  }
}

export default function OffersPage() {
  const [offers, setOffers] = useState<EditableOffer[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)

  function showToast(msg: string, ok: boolean) {
    setToast({ msg, ok })
    setTimeout(() => setToast(null), 3000)
  }

  // ── Chargement initial ─────────────────────────────────────────────────
  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch('/api/boutique-admin/offers')
        const data = await res.json()
        const g = (data.offer ?? {}) as RawOffer & { offers?: RawOffer[] }

        if (Array.isArray(g.offers) && g.offers.length > 0) {
          setOffers(g.offers.map(toEditable))
        } else if ((g.products ?? []).length > 0 || g.titleAr) {
          // Ancienne offre unique (avant migration) : on la reprend telle quelle.
          // Au premier enregistrement elle devient la première ligne du tableau.
          setOffers([toEditable(g)])
        } else {
          setOffers([])
        }
      } catch {
        showToast('Chargement impossible', false)
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  // ── Sauvegarde ─────────────────────────────────────────────────────────
  async function save() {
    setSaving(true)
    try {
      const res = await fetch('/api/boutique-admin/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offers: offers.map(o => ({
            enabled: o.enabled,
            titleAr: o.titleAr,
            subtitleAr: o.subtitleAr,
            products: o.products.map(p => p.id),
            packQuantity: o.packQuantity,
            packPrice: o.packPrice,
            repeatable: o.repeatable,
          })),
        }),
      })
      if (res.ok) showToast('Offres enregistrées ✅', true)
      else showToast('Échec de l\'enregistrement', false)
    } catch {
      showToast('Échec de l\'enregistrement', false)
    } finally {
      setSaving(false)
    }
  }

  // Un produit ne peut appartenir qu'à une offre : on calcule, pour chaque offre,
  // les produits déjà pris par une offre au-dessus d'elle (ce sont ceux qui
  // gagnent). Sert à afficher l'avertissement dans la bonne offre.
  const duplicatesFor = (index: number): Set<string> => {
    const seen = new Set<string>()
    for (let i = 0; i < index; i++) {
      offers[i].products.forEach(p => seen.add(String(p.id)))
    }
    return new Set(offers[index].products.map(p => String(p.id)).filter(id => seen.has(id)))
  }

  const duplicateCount = offers.reduce((sum, _, i) => sum + duplicatesFor(i).size, 0)
  const activeCount = offers.filter(o => o.enabled).length

  if (loading) {
    return <div style={{ padding: 32, color: '#6D7175' }}>Chargement…</div>
  }

  return (
    <div style={{ padding: '24px 28px', maxWidth: 960 }}>
      {/* En-tête */}
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: '#1A1A1A', margin: 0 }}>🎁 Offres pack</h1>
        <p style={{ fontSize: 13, color: '#6D7175', marginTop: 6 }}>
          « N articles achetés = prix fixe ». Plusieurs offres peuvent tourner en même temps.
          La remise est appliquée automatiquement dans le panier, recalculée côté serveur à la
          commande, et c&apos;est ce montant remisé qui part chez Yalidine.
        </p>
        <p style={{ fontSize: 12, color: '#6D7175', marginTop: 4 }}>
          {offers.length} offre{offers.length > 1 ? 's' : ''} · {activeCount} active{activeCount > 1 ? 's' : ''}
        </p>
      </div>

      {/* Avertissement doublons */}
      {duplicateCount > 0 && (
        <div style={{
          background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 12,
          padding: '12px 14px', marginBottom: 16, fontSize: 13, color: '#92400E',
        }}>
          ⚠️ {duplicateCount} produit{duplicateCount > 1 ? 's' : ''} apparaî
          {duplicateCount > 1 ? 'ssent' : 't'} dans plusieurs offres. Un article n&apos;est remisé
          qu&apos;une seule fois : c&apos;est l&apos;offre la plus haute dans la liste qui s&apos;applique.
        </div>
      )}

      {/* Liste des offres */}
      {offers.length === 0 ? (
        <div style={{
          padding: '26px 16px', borderRadius: 14, border: '1px dashed #E3E5E7',
          fontSize: 13, color: '#6D7175', textAlign: 'center', marginBottom: 16,
        }}>
          Aucune offre configurée. Clique sur « + Ajouter une offre » pour en créer une.
        </div>
      ) : (
        offers.map((offer, index) => (
          <OfferEditor
            key={offer.key}
            offer={offer}
            index={index}
            duplicateIds={duplicatesFor(index)}
            onChange={next => setOffers(prev => prev.map((o, i) => (i === index ? next : o)))}
            onRemove={() => {
              if (!confirm(`Supprimer l'offre ${index + 1} ?`)) return
              setOffers(prev => prev.filter((_, i) => i !== index))
            }}
          />
        ))
      )}

      <button
        onClick={() => setOffers(prev => [...prev, emptyOffer()])}
        style={{
          padding: '11px 20px', borderRadius: 10, border: '1.5px dashed #E93D91',
          background: '#fff', color: '#E93D91', fontWeight: 700, fontSize: 13, cursor: 'pointer',
        }}
      >
        + Ajouter une offre
      </button>

      {/* Barre de sauvegarde */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 22 }}>
        <button
          onClick={save}
          disabled={saving}
          style={{
            padding: '12px 28px', borderRadius: 10, border: 'none',
            background: saving ? '#F9A8D4' : '#E93D91', color: '#fff',
            fontWeight: 700, fontSize: 14, cursor: saving ? 'not-allowed' : 'pointer',
          }}
        >
          {saving ? '⏳ Enregistrement…' : '💾 Enregistrer les offres'}
        </button>
        {toast && (
          <span style={{
            padding: '9px 14px', borderRadius: 9, fontSize: 13, fontWeight: 600,
            background: toast.ok ? '#ECFDF5' : '#FEF2F2',
            color: toast.ok ? '#065F46' : '#991B1B',
          }}>
            {toast.msg}
          </span>
        )}
      </div>
    </div>
  )
}
