import type { GlobalConfig } from 'payload'

// Global Payload — Offres pack « N articles achetés = prix fixe »
// Ex: 2 ensembles au choix = 10 000 DA, ET 2 robes au choix = 6 000 DA.
//
// Depuis décembre 2026 plusieurs offres tournent en parallèle : chacune est une
// ligne du tableau `offers`, avec sa propre liste de produits et son propre prix.
// Les produits éligibles sont choisis par le client depuis /boutique-admin/offers :
// rien n'est figé dans le code, il peut changer la sélection à chaque campagne.
//
// Les champs « hérités » plus bas sont ceux de l'époque où il n'y avait qu'une
// seule offre. Ils restent lus en secours tant que le tableau `offers` est vide
// (entre le déploiement du code et la migration de la base en production).
export const PackOffer: GlobalConfig = {
  slug: 'pack-offer',
  admin: { group: 'Boutique' },
  label: 'Offres pack (N articles = prix fixe)',
  access: {
    // Lecture publique : le frontend doit connaître les offres pour afficher le bon total
    read: () => true,
    update: ({ req }) => !!req.user,
  },
  fields: [
    {
      name: 'offers',
      label: 'Offres',
      type: 'array',
      labels: { singular: 'Offre', plural: 'Offres' },
      admin: {
        description:
          'Chaque ligne est une offre indépendante. Un produit ne doit figurer que dans UNE offre : '
          + "s'il est dans deux, c'est la première de la liste qui s'applique.",
      },
      fields: [
        {
          name: 'enabled',
          label: 'Activer cette offre',
          type: 'checkbox',
          defaultValue: false,
          admin: { description: 'Décocher pour arrêter l\'offre immédiatement, sans rien supprimer.' },
        },
        {
          name: 'titleAr',
          label: 'Titre affiché (arabe)',
          type: 'text',
          admin: { description: 'Affiché sur les produits concernés et dans le panier.' },
        },
        {
          name: 'subtitleAr',
          label: 'Sous-titre (arabe, optionnel)',
          type: 'text',
          admin: { description: 'Ex: اختاري أي قطعتين من التشكيلة' },
        },
        {
          name: 'products',
          label: 'Produits concernés',
          type: 'relationship',
          relationTo: 'products',
          hasMany: true,
          admin: { description: 'Les articles qui entrent dans l\'offre. La cliente peut mélanger plusieurs modèles.' },
        },
        {
          name: 'packQuantity',
          label: 'Nombre d\'articles par pack',
          type: 'number',
          defaultValue: 2,
          min: 2,
          required: true,
        },
        {
          name: 'packPrice',
          label: 'Prix du pack (DZD)',
          type: 'number',
          defaultValue: 10000,
          min: 0,
          required: true,
          admin: { description: 'Prix total pour le nombre d\'articles ci-dessus. Ex: 6 000 DA pour 2 robes.' },
        },
        {
          name: 'repeatable',
          label: 'L\'offre se répète',
          type: 'checkbox',
          defaultValue: true,
          admin: {
            description: 'Coché : 4 articles = 2 packs. Décoché : l\'offre ne s\'applique qu\'une fois par commande.',
          },
        },
      ],
    },

    // ── Champs hérités de l'offre unique (ne plus utiliser) ──────────────────
    // Conservés uniquement pour que le site continue de fonctionner tant que la
    // migration du schéma n'a pas été lancée en production. Masqués dans l'admin
    // Payload pour que le client ne règle plus l'offre à deux endroits.
    { name: 'enabled',      type: 'checkbox', defaultValue: false, admin: { hidden: true } },
    { name: 'titleAr',      type: 'text',                          admin: { hidden: true } },
    { name: 'subtitleAr',   type: 'text',                          admin: { hidden: true } },
    { name: 'products',     type: 'relationship', relationTo: 'products', hasMany: true, admin: { hidden: true } },
    { name: 'packQuantity', type: 'number', defaultValue: 2,       admin: { hidden: true } },
    { name: 'packPrice',    type: 'number', defaultValue: 10000,   admin: { hidden: true } },
    { name: 'repeatable',   type: 'checkbox', defaultValue: true,  admin: { hidden: true } },
  ],
}
