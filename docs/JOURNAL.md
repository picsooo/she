# JOURNAL.md — Boutique She's Fit & Beauty

---

## [2026-12-10] — Offres pack multiples (2 ensembles = 10 000 ET 2 robes = 6 000)

### Demande client
Lancer une offre « 2 robes = 6 000 DA » sur 5 robes, **sans arrêter** l'offre
« 2 ensembles = 10 000 DA » déjà active depuis novembre. Et vérifier que la commande
part bien chez Yalidine avec le montant remisé.

### Vérifications faites avant de coder
- **Les 5 robes sont déjà en ligne** (captures du client = captures du site lui-même) :
  Robe Amara AMF26103 (5 500) · Robe Céleste R909# (4 800) · Robe à rayures Midi R907# (5 500)
  · Robe colle ecoliere N293 (5 500) · Robe coupe blazer SR69# (4 800).
  Aucune n'était dans l'offre pack (vérifié page par page : pas de badge).
- **L'offre de novembre est bien active en production** : global lu en ligne →
  `2 = 10 000 DA`, 15 produits, modifiée le 2026-12-04.
- **Blocage trouvé** : le global ne gérait qu'UNE offre. Baisser le prix à 6 000 aurait
  fait passer les 15 ensembles à 2 pour 6 000 (~4 000 DA perdus par commande).
  → d'où le passage au multi-offres.

### Architecture (multi-offres)
Le global `pack-offer` contient désormais un **tableau `offers`**. Chaque offre a sa liste
de produits, sa quantité, son prix, ses textes et son interrupteur.
`computePackOffers()` calcule toutes les offres d'un coup ; **un produit n'est remisé que
par la première offre qui le contient** (`dedupeOfferProducts`) — sinon double remise.

Les anciens champs à plat du global sont conservés (masqués) et relus **en secours** par
`parsePackOffers()` tant que le tableau est vide : le code peut donc être déployé AVANT la
migration de la base sans que le site perde son offre en cours.

### Fichiers créés
- `scripts/migrate-pack-offers.js` — migration production (sauvegarde + `CREATE TABLE
  pack_offer_offers` + reprise de l'ancienne offre). Idempotent, ne supprime rien.
- `src/app/boutique-admin/offers/OfferEditor.tsx` — carte d'édition d'une offre
- `src/app/boutique-admin/offers/ui.tsx` — types + composants de présentation partagés

### Fichiers modifiés
- `src/lib/pack-offer.ts` — `computePackOffers`, `findPackOfferForProduct`,
  `packOffersLabel`, `parsePackOffers`, `dedupeOfferProducts`
- `src/globals/PackOffer.ts` — tableau `offers` + anciens champs masqués
- `src/lib/payload-client.ts` — `getPackOffer()` → `getPackOffers()`
- `src/app/(frontend)/layout.tsx` — fournit la liste des offres au provider
- `src/components/offers/PackOfferProvider.tsx` / `PackOfferBadge.tsx` / `PackOfferSummary.tsx`
  — contexte en tableau, badge de l'offre qui s'applique vraiment, une ligne de remise par offre
- `src/hooks/useCartTotals.ts` — totaux via `computePackOffers`
- `src/app/actions/createOrder.ts` — remise totale + libellé multi-offres côté serveur
- `src/app/api/boutique-admin/offers/route.ts` — POST d'un tableau d'offres
- `src/app/boutique-admin/offers/page.tsx` — liste d'offres, ajout/suppression, doublons
- `src/app/boutique-admin/orders/[id]/page.tsx` + `src/app/confirmatrice/orders/[id]/page.tsx`
  — recalcul de la remise à l'édition, sur toutes les offres

### Vérifications
- `tsc --noEmit` : **0 erreur** · `npm run build` : **OK, 40/40 pages**
- **20 tests de calcul passent** : 2 robes 5 500 → 5 000 de remise · 2 robes 4 800 → 3 600 ·
  panier mixte 2 ensembles + 2 robes → **6 600** (1 600 + 5 000) · cadeau 0 DA exclu ·
  produit en doublon remisé une seule fois · garde-fou prix pack trop élevé · ancien format relu.
- **Yalidine** : panier 22 600 avec les deux offres → `orderToYalidineParcel()` envoie
  **16 000 DA** (`price` ET `declared_value`), pas 22 600. C'est bien le prix remisé qui est encaissé.
- **Migration testée sur une COPIE de la base** (jamais sur la vraie) : table créée, ancienne
  offre + ses 3 produits recopiés, puis **relus correctement par Payload en mode production**.
- **Écriture testée de bout en bout** sur une base neuve : login admin → POST
  `/api/boutique-admin/offers` avec 2 offres → 200 → relecture OK, et en base les relations
  s'écrivent bien en `offers.0.products` / `offers.1.products` (même chemin que la migration).

### Pièges rencontrés (environnement local)
- `sharp` n'avait pas son binaire Windows → serveur local KO. Réglé avec
  `npm install --include=optional --os=win32 --cpu=x64 --no-save sharp@0.33.5`
  (package.json et package-lock.json NON modifiés — la prod reste sur 0.33.5 figé).
- `push: true` en dev pose une **question interactive** (« créer ou renommer la table ? ») que
  ne peut pas recevoir un serveur lancé en arrière-plan → requêtes bloquées 90 s.
  Contournement : générer le schéma dans une base vide jetable, où rien n'est ambigu.
- Les scripts `node --import tsx/esm scripts/*.ts` **ne fonctionnent plus** (ERR_REQUIRE_CYCLE_MODULE,
  pas de `"type": "module"` dans package.json). Problème préexistant, non corrigé ici.
- La base locale est un snapshot de juin : la colonne `users.active` y manque → impossible de
  se connecter dessus. Sans rapport avec les offres, mais ça bloque tout test d'auth en local.

### Déploiement en production (2026-12-10, même session) — FAIT ✅

Déployé depuis ce PC via la clé SSH `~/.ssh/claude_temp` (la clé par défaut `id_ed25519`
n'est PAS autorisée sur le VPS — utiliser `-i ~/.ssh/claude_temp`).

1. `git push` (commit `045ba0e`) → `git pull` sur le VPS → `npm install` → `npm run build` ✅
2. `node scripts/migrate-pack-offers.js` : table `pack_offer_offers` créée, ancienne offre
   reprise avec ses **15 produits** ✅ (sauvegardes : `boutique-she.db.avant-multi-offres-*`)
3. `pm2 reload boutique-she` ✅
4. **2e offre créée directement en base** (le client n'avait pas la main) :
   `قطعتان بـ 6.000 دج`, 2 articles = 6 000 DA, répétable, active, sur les produits
   **192 à 196** = Robe coupe blazer SR69# (4 800) · Robe colle ecoliere N293 (5 500) ·
   Robe à rayures Midi R907# (5 500) · Robe Amara AMF26103 (5 500) · Robe Céleste R909# (4 800).

**Vérifié en ligne après déploiement :**
- `/`, `/products`, `/cart`, `/checkout` → HTTP 200
- `/api/globals/pack-offer` → 2 offres : 15 produits à 10 000, 5 produits à 6 000
- badge `قطعتان بـ 6.000 دج` présent sur les 5 robes · `قطعتان بـ 10.000 دج` toujours sur les
  ensembles · aucun badge sur un produit hors offre (jean)

⚠️ Après un `pm2 reload`, la première réponse d'une page produit peut venir du cache et ne pas
montrer le badge : recharger avec un paramètre `?v=…` pour vérifier pour de vrai.

### Mise en avant des offres (2026-12-10, même session) — EN LIGNE ✅

Trois points de contact, tous alimentés par le global `pack-offer` (donc automatiques
pour les prochaines campagnes, aucun code à retoucher) :

| Quoi | Fichier | Comportement |
|---|---|---|
| Bandeau en haut de toutes les pages | `src/components/offers/PackOfferBar.tsx` | alterne entre les offres actives toutes les 5 s, fermable (mémorisé 24 h) |
| Pop-up | `src/components/offers/PackOfferPopup.tsx` | s'ouvre 3 s après l'arrivée, 1 fois / 24 h, fermable (✕, clic extérieur, Échap) |
| Section d'accueil sous le slider | `src/components/offers/PackOfferSection.tsx` | une section par offre active : titre, règle en pastille, mention stock, grille des articles |

- Les trois affichent **`في حدود المخزون المتوفر`** (demande du client).
- Textes fixes dans `src/lib/translations.ts` → `t.offer.*` (aucun arabe en dur).
- Nouveau helper `getProductsByIds()` dans `payload-client.ts` : charge les articles d'une
  offre **dans l'ordre choisi dans l'admin** (payload.find trie par id, pas par la liste).
- Montés dans `src/app/(frontend)/layout.tsx` (bandeau + pop-up) et
  `src/app/(frontend)/page.tsx` (sections).

Déployé (commit `d654a76`) et vérifié en ligne : accueil HTTP 200, les deux titres d'offres
présents, mention stock 4×, les **5 robes affichées** dans leur section.
⚠️ L'accueil est en `revalidate = 3600` : après un changement d'offre dans l'admin, la section
peut mettre jusqu'à 1 h à se mettre à jour (le bandeau et la pop-up, eux, sont immédiats).

### Reste à faire

1. **Tester un vrai parcours** : 2 robes → panier (total 6 000) → checkout → commande →
   envoyer à Yalidine et contrôler le montant COD du colis.
2. Montrer au client l'écran `/boutique-admin/offers` : il peut couper une offre d'un clic
   (case « Active ») et en créer d'autres lui-même pour ses prochaines campagnes.
3. **Yalidine « ouverture de colis »** — RÉSOLU ✅. Le champ est **`opening_decision`**
   (`accept` / `reject`), optionnel, **visible uniquement dans la section « Create the parcels »
   de la doc officielle** : il n'est pas renvoyé par `GET /v1/parcels`, d'où l'impasse initiale.
   Trouvé via le compte Yalidine du client (Développement → Documentation de l'API).
   Tous les colis de la boutique partent désormais avec `opening_decision: 'accept'`.
   ⚠️ Rappelé au client : article 5 des CGT Yalidine (août 2026) — autoriser l'ouverture
   dégage Yalidine de toute responsabilité, et nos colis partent sans assurance
   (`do_insurance: false`).

---

## [2026-11-05] — Offre pack « 2 articles = 10 000 DA » + bouton « commander maintenant »

### Demande client
1. Offre sur une sélection d'ensembles (N177, EN297, N179, Romy 182 — tous à 5 800 DA) :
   **si la cliente en prend 2, le total passe à 10 000 DA**. Les prix unitaires ne changent PAS.
2. Remettre un bouton « commander maintenant » sous « أضف إلى السلة ».

### Vérification faite avant de coder
- **Le bouton « commander maintenant » n'a JAMAIS existé** dans ce dépôt (`git log -S` sur toutes
  les variantes arabes + `buyNow` + `push('/checkout')` : aucun résultat). Le seul texte proche est
  « اطلبي الآن » dans `SocialProof.tsx` = phrase d'urgence sur le stock, pas un bouton.
  Le client le confond avec l'ancien site WooCommerce. Ajouté quand même, comme demandé.
- **La base locale est un snapshot ancien** (134 produits, dernier = « Robe Aliah »). Les 4 ensembles
  de l'offre n'existent qu'en PRODUCTION → impossible de figer leurs IDs dans le code.
  → L'offre est donc **configurable depuis l'admin** (c'est aussi ce qu'il faut pour les prochaines
  campagnes). **Le client doit sélectionner les 4 produits dans `/boutique-admin/offers`.**

### Architecture de l'offre pack
Règle centralisée dans **`src/lib/pack-offer.ts`** (`computePackOffer`), appelée à la fois par le
panier (navigateur) ET par `createOrder` (serveur). Une seule règle → le prix affiché et le prix
facturé ne peuvent pas diverger. Le serveur ne fait jamais confiance au montant du navigateur :
il recalcule à partir des prix lus en base.

- Les articles les plus chers entrent en premier dans les packs (avantage la cliente).
- Les cadeaux offerts (prix 0, chapeau burkini) sont exclus de l'offre.
- Garde-fou : si le prix du pack dépasse le prix réel, **aucune** remise (jamais d'augmentation).
- Remise plafonnée au sous-total.

### Fichiers créés
- `src/lib/pack-offer.ts` — la règle de calcul (pure, partagée client/serveur)
- `src/globals/PackOffer.ts` — global Payload `pack-offer` (lecture publique, écriture admin)
- `src/components/offers/PackOfferProvider.tsx` — contexte client, alimenté par le layout
- `src/components/offers/PackOfferSummary.tsx` — ligne « خصم العرض » + relance « ajoute 1 article »
- `src/components/offers/PackOfferBadge.tsx` — pastille sur les produits concernés
- `src/hooks/useCartTotals.ts` — source unique des totaux du panier
- `src/app/boutique-admin/offers/page.tsx` — écran de pilotage (recherche produits, %, on/off, aperçu)
- `src/app/api/boutique-admin/offers/route.ts` — GET/POST du global

### Fichiers modifiés
- `src/payload.config.ts` — enregistrement du global PackOffer
- `src/lib/payload-client.ts` — `getPackOffer()`
- `src/app/(frontend)/layout.tsx` — lit l'offre et la fournit via le provider
- `src/components/cart/CartDrawer.tsx`, `src/app/(frontend)/cart/page.tsx`,
  `src/app/(frontend)/checkout/page.tsx` — totaux via `useCartTotals` + ligne de remise
- `src/app/actions/createOrder.ts` — remise recalculée côté serveur, `total = subtotal - discount + shipping`
- `src/collections/Orders.ts` — champs `discount` + `discountLabel`
- `src/lib/email.ts` — ligne de remise dans les emails cliente (AR) et admin (FR)
- `src/app/(frontend)/order-confirmation/[orderNumber]/page.tsx` — ligne de remise
- `src/app/boutique-admin/orders/[id]/page.tsx` + `src/app/confirmatrice/orders/[id]/page.tsx` —
  **important** : ces pages recalculaient `total = subtotal + shippingFee` à l'édition, ce qui aurait
  effacé la remise. Elles recalculent maintenant l'offre sur les articles édités.
- `src/lib/translations.ts` — `product.buyNow`, `cart.packDiscount`, `packAddMore`, `packApplied`
- `src/components/product/ProductCard.tsx` + `VariantSelector.tsx` — bouton « اطلبي الآن » + badge offre
- `src/components/boutique-admin/Sidebar.tsx` — lien « Offre pack »
- `tsconfig.json` — exclusion de `backup boutique she/` (cette copie non versionnée était compilée
  en double et générait ~25 fausses erreurs, dont celles de `tracking.ts`)

### Vérifications
- `tsc --noEmit` : **0 erreur** (avant : ~25, toutes dues au dossier de backup)
- `npm run build` : **exit 0**, 40/40 pages générées
- Calcul testé : 2→10 000 · 3→15 800 · 4→20 000 · 6→30 000 · cadeau 0 DA exclu · offre off → 0 remise
- ⚠️ `next lint` ne fonctionne plus (supprimé en Next 16) et aucun `eslint.config.js` n'existe.
  Problème préexistant, non corrigé ici.

### Déploiement en production (2026-11-05, même session)

Déployé sur le VPS : sauvegarde base → `git pull` → `npm install` → `npm run build` → `pm2 reload`.
Site vérifié en ligne (HTTP 200 sur /, /products, /cart, /checkout).

**Incident rencontré — sharp.** Le build a d'abord échoué :
« Unsupported CPU: Prebuilt binaries for linux-x64 require v2 microarchitecture ».
Le CPU du VPS (QEMU Virtual CPU 2.5+) est un x86-64 v1. Le lock pointait sharp 0.34.5 mais
`node_modules` contenait encore une version compatible — le `npm install` du déploiement les a
alignés et cassé le build. Résolu en installant sharp 0.33.5 sur le VPS, puis figé à l'exact
dans `package.json` (commit `724f5f7`) pour que ça ne se reproduise plus.

**Reste à faire — schéma de base.** `push: true` ne s'applique qu'en développement : la table
`pack_offer`, la table `pack_offer_rels` et les colonnes `orders.discount` / `orders.discount_label`
n'existent pas encore en production. Le script est déjà déposé sur le serveur :
`/var/www/boutique-she/pack-schema.js` — à lancer avec `node pack-schema.js` puis `pm2 reload`.
Sauvegarde disponible : `boutique-she.db.avant-schema-pack` (9 663 commandes).
Tant que ce n'est pas fait, `/api/globals/pack-offer` renvoie une erreur et la page
`/boutique-admin/offers` ne pourra pas enregistrer. **Le reste du site fonctionne normalement.**

**IDs des 4 ensembles en production** (tous publiés, 5 800 DA) :
197 (N177) · 199 (EN297) · 218 (Femina N179) · 219 (Romy 182)

### À faire ensuite
1. **Le client doit aller dans `/boutique-admin/offers`**, chercher les 4 ensembles, les ajouter,
   vérifier prix du pack = 10 000 et **activer l'offre**. Rien n'est actif tant qu'il ne l'a pas fait.
2. Ne mettre dans l'offre que des produits **au même prix** : un article à 9 800 glissé dedans
   partirait aussi à 2 pour 10 000.
3. Tester un vrai parcours : 2 ensembles → panier → checkout → commande → vérifier le total en base.

---

## [2026-06-08] — Refonte complète : confirmatrices, livraison, FAQ, burkini

### Ce qui a été fait

**Collections (src/collections/)**
- `Orders.ts` : 3 nouveaux statuts (pending, in_progress, failed), champs `assignedTo` (confirmatrice), `deliveryMode`, `margin`, `stockDecremented`, `yalidineTrackingId`. Hook `afterChange` pour gestion stock auto (déduction à `confirmed`, retour à `cancelled`/`failed`).
- `Users.ts` : ajout rôle `confirmatrice`

**Checkout (frontend)**
- `checkout-schema.ts` : ajout champ `deliveryMode`
- `checkout/page.tsx` : sélecteur mode de livraison "توصيل إلى المنزل / مكتب ياليدين" avec tarifs dynamiques chargés depuis DeliverySettings. Total mis à jour en temps réel.
- `createOrder.ts` : auto-assign round-robin aux confirmatrices, calcul frais depuis settings, stockage du mode de livraison

**Frontend produit**
- `products/[slug]/page.tsx` : FAQ accordéon (4 questions en darija), cross-sell burkini (sacs/pareos), chapeau gratuit auto-add, bannière burkini
- `VariantSelector.tsx` : gestion du cadeau gratuit (chapeau avec burkini), notification visuelle, message ajout enrichi
- `ProductSidebar.tsx` : guide des tailles SUPPRIMÉ, bouton WhatsApp mis à jour avec icône

**Homepage**
- Bannière promo burkini "تشري بوركيني تربحي شابو باطل" (lien vers catalogue burkini)

**Page confirmation**
- Message mis à jour : "سنتواصل معك خلال 24 ساعة القادمة لتأكيد الطلب"
- Bouton WhatsApp cliquable (numéro à configurer : 213550000000)
- Affichage mode de livraison + frais dans le récap

**Admin**
- `Dashboard.tsx` : tableau statuts complet (8 statuts avec compteurs cliquables), rendement par confirmatrice (taux confirmation, confirmées/échouées/annulées), top produits du mois, colonne mode livraison et confirmatrice dans la liste
- `BulkVariationUpdate.tsx` : composant bulk edit prix/promo/stock pour toutes les variations simultanément
- `Products.ts` : BulkVariationUpdate intégré comme `beforeInput` sur le tableau de variations
- `importMap.js` : enregistrement BulkVariationUpdate

**Script**
- `scripts/seed-confirmatrices.ts` : créer les 3 comptes depuis le terminal
- `package.json` : `npm run seed:confirmatrices`

### Comptes confirmatrices à créer (si pas encore fait)
Aller sur `/admin/collections/users/create` et créer :
- confirmatrice01@boutique-she.dz
- confirmatrice02@boutique-she.dz
- confirmatrice03@boutique-she.dz
(mots de passe à définir directement dans l'admin — ne jamais mettre en clair dans un fichier)

### Numéro WhatsApp à configurer
Remplacer `213550000000` dans :
- `src/app/(frontend)/order-confirmation/[orderNumber]/page.tsx` (ligne ~23)
- `src/app/(frontend)/products/[slug]/page.tsx` (ligne ~21)
- `src/components/product/ProductSidebar.tsx` (href du bouton)

### Prochaines étapes
1. Créer les 3 comptes confirmatrices via /admin
2. Remplacer le numéro WhatsApp de Rania
3. Tester le checkout avec sélection mode livraison
4. Vérifier l'auto-assign des commandes
5. Intégration Yalidine API (stats + envoi auto)
6. Analytics avancées (recherche par article/couleur/taille)

---

## [2026-06-06] — Admin entièrement fonctionnel avec branding She's

### Ce qui a été fait
- Fix Payload 3.85.0 : route `[...payload]` → `[...slug]` (voir session précédente)
- Compte admin créé via SQLite direct + PBKDF2 : `wsaoudi@webminds.dz` (mot de passe dans gestionnaire)
- Composants admin personnalisés créés et enregistrés dans importMap :
  - `Logo.tsx` — logo She's dans le header admin
  - `Icon.tsx` — icône ronde pour la nav
  - `BeforeLogin.tsx` — page de connexion premium
  - `GlobalStyles.tsx` — CSS de marque injecté via afterNavLinks
  - `Dashboard.tsx` — tableau de bord e-commerce (stats, commandes récentes, actions rapides)
- Dashboard converti en `'use client'` (Server Component incompatible avec Payload admin context)
- Résultat final : admin ✅ opérationnel, branding ✅, dashboard ✅

### État au 2026-06-06
**TOUT TOURNE** — admin opérationnel en local sur http://localhost:3000/admin

---

## [2026-06-06] — Fix critique : Internal Server Error sur l'admin

### Problème
Toutes les routes REST API Payload (`/api/products`, `/api/categories`, etc.) retournaient 500.
L'admin affichait une erreur "internal server error" à chaque tentative de chargement de données.

### Cause
**Breaking change Payload 3.85.0** : le handler REST `@payloadcms/next/dist/routes/rest/index.js` lit `params.slug` (nom fixe). Le dossier de route était nommé `[...payload]` → `params.payload` → `params.slug` = `undefined` → `TypeError: Cannot read properties of undefined (reading 'map')`.

### Correctif appliqué
- Supprimé `src/app/api/[...payload]/route.ts`
- Créé `src/app/api/[...slug]/route.ts` avec le type `{ params: Promise<{ slug: string[] }> }`
- Redémarré le serveur
- Résultat : admin 200 ✅, API 403 (normal sans auth) ✅

---

## [2026-06-05] — Session 1 : Site complet + Pixels marketing

### Ce qui a été fait

**Site e-commerce complet (toutes les pages)**
- `/` : Accueil avec hero, catégories, produits en vedette, réassurance
- `/products` : Catalogue filtres catégorie + tri + pagination
- `/products/[slug]` : Page produit avec galerie, VariantSelector, produits similaires
- `/cart` : Page panier complète
- `/checkout` : Formulaire COD (nom, téléphone, wilaya→commune cascade, adresse)
- `/order-confirmation/[orderNumber]` : Confirmation avec récap complet
- `/admin` : Payload CMS opérationnel

**Composants (19 fichiers)**
- UI primitives : Button, Input, Select, Badge (tous RTL-native)
- Layout : Header (sticky + compteur panier), Footer (sombre + réassurance)
- Product : ProductCard, ProductGallery, VariantSelector, PriceDisplay
- Cart : CartDrawer (auto-ouvert), CartItem
- Analytics : 5 composants de tracking

**Pixels marketing Meta + TikTok**
- Global Payload `marketing-settings` → client configure ses IDs dans /admin
- 5 événements : PageView, ViewContent, AddToCart, InitiateCheckout, Purchase
- Anti-doublon localStorage sur Purchase
- `tracking.ts` : point d'entrée unique, aucun fbq/ttq dispersé

**Docker Compose** pour PostgreSQL local

**Build** : ✅ Sans erreur. 9 routes générées.

### Fichiers créés/modifiés
- docker-compose.yml (nouveau)
- 19 composants React
- 3 pages frontend
- 1 Server Action (createOrder.ts)
- src/globals/MarketingSettings.ts (nouveau)
- src/lib/tracking.ts (nouveau)
- src/lib/payload-client.ts (+ getMarketingSettings)
- src/payload-types.ts (+ MarketingSettings)
- CLAUDE.md (+ section Pixels Marketing)

### Prochaines étapes
1. Démarrer Docker + `npm run dev` + créer admin
2. Tester le parcours complet (ajout panier → checkout → confirmation)
3. Importer les produits CSV
4. Compléter les communes algériennes

---

## [2026-06-05] — Session 0 : Initialisation complète du projet

### Contexte
Projet vierge (seulement CLAUDE.md, logo.png, produits.csv). Première session : mise en place de toute la structure.

### Ce qui a été fait

**Infrastructure**
- Création de toute l'arborescence : src/, docs/, scripts/, data/legacy/, branding/
- Installation des dépendances : npm install (703 packages)
- TypeScript strict : 0 erreur après corrections

**Collections Payload**
- Products : avec variations (couleur×taille), prix DZD, stock, legacyId pour import idempotent
- Categories : hiérarchique, bilingue FR/AR
- Orders : workflow COD algérien (5 statuts)
- Customers : identifié par téléphone (clé algérienne)
- Media : sharp avec 3 formats (thumbnail/card/large), legacyUrl pour dédupliquer
- Users : auth stricte, rôles admin/editor

**Librairies créées**
- translations.ts : centralisation de tous les textes arabes + tables couleurs/catégories FR→AR
- algeria-geo.ts : 58 wilayas (dont 10 nouvelles de 2019) + communes principales
- checkout-schema.ts : validation Zod (téléphone 05/06/07+8 chiffres, wilaya, commune)
- cart.ts : store Zustand persisté, gestion variations

**Problèmes rencontrés et résolus**
1. `@payloadcms/storage-uploadthing` → vulnérabilité high (effect) → retiré (non requis en dev)
2. Routes admin Payload : pattern `import('@payload-config')` incorrect → corrigé en `import configPromise from '@payload-config'`
3. `generatePageMetadata` ne prend pas `importMap` → signature corrigée avec `searchParams`
4. `UploadConfig.fileSize` n'existe pas → retiré, limite définie dans payload.config.ts global
5. `ExperimentalConfig.reactCompiler` n'existe pas dans Next.js 16.2.7 → retiré

### Fichiers modifiés
- Tous créés (session 0)

### Prochaines étapes
1. Configurer PostgreSQL et tester `npm run dev`
2. Composants Header, Footer, ProductCard, CartDrawer
3. Pages catalogue, produit, panier, checkout, confirmation
4. Server Action createOrder
5. Import CSV des produits
