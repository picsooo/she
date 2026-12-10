'use client'

import React, { useEffect, useState, useCallback } from 'react'
import {
  Card, Field, Thumb, fmt, minPriceOf, thumbOf,
  type AdminProduct, type EditableOffer,
} from './ui'

// Édition d'UNE offre pack. La page parente gère la liste, la sauvegarde et les
// doublons entre offres ; ce composant ne connaît que l'offre qu'on lui passe.
export function OfferEditor({
  offer,
  index,
  duplicateIds,
  onChange,
  onRemove,
}: {
  offer: EditableOffer
  index: number
  /** IDs de produits présents dans une offre PRÉCÉDENTE — ils ne s'appliqueront pas ici */
  duplicateIds: Set<string>
  onChange: (next: EditableOffer) => void
  onRemove: () => void
}) {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<AdminProduct[]>([])
  const [searching, setSearching] = useState(false)

  const set = (patch: Partial<EditableOffer>) => onChange({ ...offer, ...patch })

  // ── Recherche produits (debounce 300ms) ────────────────────────────────
  const runSearch = useCallback(async (term: string) => {
    if (term.trim().length < 2) { setResults([]); return }
    setSearching(true)
    try {
      const where = JSON.stringify({
        or: [
          { nameAr: { like: term.trim() } },
          { nameFr: { like: term.trim() } },
        ],
      })
      const res = await fetch(`/api/boutique-admin/products?limit=12&depth=1&where=${encodeURIComponent(where)}`)
      const data = await res.json()
      setResults(data.docs ?? [])
    } catch {
      setResults([])
    } finally {
      setSearching(false)
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => runSearch(search), 300)
    return () => clearTimeout(timer)
  }, [search, runSearch])

  const isSelected = (id: string | number) => offer.products.some(p => String(p.id) === String(id))

  const addProduct = (p: AdminProduct) => {
    if (isSelected(p.id)) return
    set({ products: [...offer.products, p] })
  }

  const removeProduct = (id: string | number) => {
    set({ products: offer.products.filter(p => String(p.id) !== String(id)) })
  }

  // ── Aperçu du calcul ───────────────────────────────────────────────────
  // On prend les N articles les moins chers de la sélection : c'est le pire cas
  // pour la marge, donc le chiffre que le client doit voir avant d'activer.
  const unitPrices = offer.products.map(minPriceOf).filter(p => p > 0).sort((a, b) => a - b)
  const sampleUnits = unitPrices.slice(0, offer.packQuantity)
  const sampleTotal = sampleUnits.reduce((s, p) => s + p, 0)
  const hasFullSample = sampleUnits.length === offer.packQuantity
  const economy = hasFullSample ? sampleTotal - offer.packPrice : 0

  return (
    <div style={{
      border: `1.5px solid ${offer.enabled ? '#FBCFE8' : '#E3E5E7'}`,
      background: offer.enabled ? '#FFFBFD' : '#FAFAFA',
      borderRadius: 16, padding: 16, marginBottom: 18,
    }}>
      {/* En-tête de l'offre */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <span style={{
          fontSize: 12, fontWeight: 800, color: '#9F3A73', background: '#FCE7F3',
          borderRadius: 8, padding: '4px 10px', whiteSpace: 'nowrap',
        }}>
          Offre {index + 1}
        </span>
        <div style={{
          flex: 1, minWidth: 0, fontSize: 14, fontWeight: 700, color: '#1A1A1A',
          direction: 'rtl', textAlign: 'right',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {offer.titleAr || <span style={{ color: '#9A9A9A' }}>Sans titre</span>}
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer', whiteSpace: 'nowrap' }}>
          <input
            type="checkbox"
            checked={offer.enabled}
            onChange={e => set({ enabled: e.target.checked })}
            style={{ width: 17, height: 17, accentColor: '#E93D91', cursor: 'pointer' }}
          />
          <span style={{ fontSize: 12, fontWeight: 700, color: offer.enabled ? '#065F46' : '#6D7175' }}>
            {offer.enabled ? 'Active' : 'Désactivée'}
          </span>
        </label>
        <button
          onClick={onRemove}
          title="Supprimer cette offre"
          style={{
            background: 'none', border: '1px solid #E3E5E7', borderRadius: 8,
            cursor: 'pointer', fontSize: 12, color: '#B91C1C', padding: '5px 10px',
          }}
        >
          Supprimer
        </button>
      </div>

      {/* Règle de l'offre */}
      <Card title="Règle de l'offre">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <Field
            label="Nombre d'articles"
            type="number"
            value={String(offer.packQuantity)}
            onChange={v => set({ packQuantity: Math.max(2, parseInt(v, 10) || 2) })}
            hint="Minimum 2"
          />
          <Field
            label="Prix du pack (DA)"
            type="number"
            value={String(offer.packPrice)}
            onChange={v => set({ packPrice: Math.max(0, parseInt(v, 10) || 0) })}
            hint="Ex: 6000"
          />
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', marginTop: 14 }}>
          <input
            type="checkbox"
            checked={offer.repeatable}
            onChange={e => set({ repeatable: e.target.checked })}
            style={{ width: 16, height: 16, accentColor: '#E93D91', cursor: 'pointer' }}
          />
          <span style={{ fontSize: 13, color: '#1A1A1A' }}>
            L&apos;offre se répète —{' '}
            <span style={{ color: '#6D7175' }}>
              {offer.repeatable
                ? `${offer.packQuantity * 2} articles = ${fmt(offer.packPrice * 2)}`
                : 'une seule fois par commande'}
            </span>
          </span>
        </label>

        {/* Aperçu chiffré */}
        <div style={{
          marginTop: 16, padding: '12px 14px', borderRadius: 10,
          background: hasFullSample && economy > 0 ? '#F0FDF4' : '#F9F9F9',
          border: `1px solid ${hasFullSample && economy > 0 ? '#A7F3D0' : '#E3E5E7'}`,
        }}>
          {!hasFullSample ? (
            <span style={{ fontSize: 12, color: '#6D7175' }}>
              {`Sélectionne au moins ${offer.packQuantity} produits pour voir l'aperçu du calcul.`}
            </span>
          ) : economy > 0 ? (
            <span style={{ fontSize: 13, color: '#065F46' }}>
              Les {offer.packQuantity} articles les moins chers de la sélection :{' '}
              <strong>{sampleUnits.map(fmt).join(' + ')} = {fmt(sampleTotal)}</strong> →{' '}
              <strong>{fmt(offer.packPrice)}</strong> · la cliente économise <strong>{fmt(economy)}</strong>
            </span>
          ) : (
            <span style={{ fontSize: 13, color: '#B45309' }}>
              ⚠️ Le prix du pack ({fmt(offer.packPrice)}) est supérieur ou égal au prix réel de{' '}
              {offer.packQuantity} articles ({fmt(sampleTotal)}) : aucune remise ne sera appliquée
              sur ces articles.
            </span>
          )}
        </div>
      </Card>

      {/* Textes affichés */}
      <Card title="Texte affiché sur le site (arabe)">
        <Field
          label="Titre"
          value={offer.titleAr}
          onChange={v => set({ titleAr: v })}
          hint="Affiché sur les produits concernés et dans le panier. Ex: قطعتان بـ 6.000 دج"
          rtl
        />
        <div style={{ height: 12 }} />
        <Field
          label="Sous-titre (optionnel)"
          value={offer.subtitleAr}
          onChange={v => set({ subtitleAr: v })}
          hint="Ex: اختاري أي قطعتين من التشكيلة"
          rtl
        />
      </Card>

      {/* Sélection des produits */}
      <Card title={`Produits concernés (${offer.products.length})`}>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Rechercher un produit par nom… (ex: Robe Amara)"
          style={{
            width: '100%', padding: '10px 14px', borderRadius: 10,
            border: '1.5px solid #E3E5E7', fontSize: 13, outline: 'none', boxSizing: 'border-box',
          }}
        />

        {/* Résultats de recherche */}
        {search.trim().length >= 2 && (
          <div style={{ marginTop: 10, border: '1px solid #E3E5E7', borderRadius: 10, overflow: 'hidden' }}>
            {searching ? (
              <div style={{ padding: 14, fontSize: 12, color: '#6D7175' }}>Recherche…</div>
            ) : results.length === 0 ? (
              <div style={{ padding: 14, fontSize: 12, color: '#6D7175' }}>Aucun produit trouvé</div>
            ) : (
              results.map(p => {
                const already = isSelected(p.id)
                return (
                  <div key={String(p.id)} style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px',
                    borderBottom: '1px solid #F1F1F1', background: already ? '#FAFAFA' : '#fff',
                  }}>
                    <Thumb url={thumbOf(p)} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#1A1A1A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.nameAr || p.nameFr}
                      </div>
                      <div style={{ fontSize: 11, color: '#6D7175' }}>
                        {minPriceOf(p) > 0 ? fmt(minPriceOf(p)) : 'Prix non défini'}
                      </div>
                    </div>
                    <button
                      onClick={() => addProduct(p)}
                      disabled={already}
                      style={{
                        padding: '6px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700,
                        border: 'none', cursor: already ? 'default' : 'pointer',
                        background: already ? '#F1F1F1' : '#E93D91',
                        color: already ? '#9A9A9A' : '#fff',
                      }}
                    >
                      {already ? 'Ajouté' : '+ Ajouter'}
                    </button>
                  </div>
                )
              })
            )}
          </div>
        )}

        {/* Produits sélectionnés */}
        <div style={{ marginTop: 16 }}>
          {offer.products.length === 0 ? (
            <div style={{
              padding: '18px 14px', borderRadius: 10, border: '1px dashed #E3E5E7',
              fontSize: 12, color: '#6D7175', textAlign: 'center',
            }}>
              Aucun produit dans cette offre. Cherche-les ci-dessus et ajoute-les.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {offer.products.map(p => {
                // Produit déjà pris par une offre précédente : il ne sera PAS remisé ici
                const duplicate = duplicateIds.has(String(p.id))
                return (
                  <div key={String(p.id)} style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
                    border: `1.5px solid ${duplicate ? '#FDE68A' : '#FCE7F3'}`,
                    background: duplicate ? '#FFFBEB' : '#FEF3F8',
                    borderRadius: 10,
                  }}>
                    <Thumb url={thumbOf(p)} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#1A1A1A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.nameAr || p.nameFr}
                      </div>
                      <div style={{ fontSize: 11, color: duplicate ? '#92400E' : '#9F3A73' }}>
                        {duplicate
                          ? '⚠️ Déjà présent dans une offre au-dessus — c’est celle-là qui s’appliquera'
                          : (minPriceOf(p) > 0 ? fmt(minPriceOf(p)) : 'Prix non défini')}
                      </div>
                    </div>
                    <button
                      onClick={() => removeProduct(p.id)}
                      style={{
                        background: 'none', border: 'none', cursor: 'pointer',
                        fontSize: 16, color: '#9A9A9A', lineHeight: 1, padding: 4,
                      }}
                      title="Retirer de l'offre"
                    >
                      ✕
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  )
}
