# Questionnaires confidentialité — réponses préparées

Basé sur l'audit du code et du backend (tables Supabase, edge functions,
intégrations Shopify/Appstle/Expo Push/17track/Cloudflare Worker).

## Google Play — Data Safety (mis à jour le 29 oct. 2026, build Android 1.0.2)

**L'app collecte-t-elle des données utilisateur ?** → Oui
**Toutes les données sont-elles chiffrées en transit ?** → Oui (HTTPS partout)
**Possibilité de demander la suppression ?** → Oui — ⚠️ Google exige un **lien web** où l'on
peut demander la suppression du compte (et, si un compte se crée dans l'app, un moyen
dans l'app). Une adresse e-mail seule ne suffit plus : voir « À trancher » plus bas.

| Catégorie Play → donnée | Collectée | Partagée | Finalités | Obligatoire |
|---|---|---|---|---|
| Infos personnelles → Adresse e-mail | ✅ | ❌ | Fonctionnement, Gestion du compte | ✅ |
| Infos personnelles → Nom | ✅ | ❌ | Fonctionnement, Gestion du compte | ✅ |
| Infos personnelles → Adresse | ✅ | ❌ | Fonctionnement (livraison des abonnements) | ✅ |
| Infos personnelles → Numéro de téléphone | ✅ | ❌ | Fonctionnement (livraison) | ❌ |
| Infos financières → Historique d'achats | ✅ | ❌ | Fonctionnement (commandes, abonnements) | ✅ |
| Photos et vidéos → Photos | ✅ | ❌ | Assistance client (photo du robinet, « Mon filtre ne va pas ») | ❌ |
| Messages → Autres messages dans l'app | ✅ | ❌ | Assistance client (tickets support) | ❌ |
| Activité dans l'app → Interactions avec l'app | ✅ | ❌ | Analyse, Fonctionnement (écrans vus, actions, sessions) | ✅ |
| Infos et performances de l'app → Journaux de plantage, Diagnostics | ✅ | ❌ | Analyse (erreurs JS, version de l'app, modèle d'appareil) | ✅ |
| Identifiants de l'appareil ou autres → ID de l'appareil | ✅ | ❌ | Fonctionnement (jeton de notification push) | ❌ |

**Données traitées de façon éphémère** : non.
**Ne PAS déclarer** : localisation, contacts, audio (micro bloqué dans le manifeste), agenda,
santé, historique web, numéro de carte (les paiements restent chez Shopify/Appstle ; seule une
carte masquée est affichée).

**Partage avec des tiers** : aucun au sens Play Store. Supabase, Shopify, Appstle, Expo,
Zendesk (tickets + photo) et Cloudflare agissent comme sous-traitants du service.

**Permissions Android du build** : INTERNET, CAMERA (photo du robinet, demandée au moment de
l'utiliser), POST_NOTIFICATIONS, RECEIVE_BOOT_COMPLETED, VIBRATE. Stockage, superposition
(SYSTEM_ALERT_WINDOW) et micro sont bloqués dans `app.json`.

### À trancher avant l'envoi
- Suppression de compte : lien web public (page puurefilters.com ou formulaire) + bouton dans
  l'app, ou au minimum la page web décrivant la demande par e-mail.

## Apple — App Privacy (App Store Connect)

**Data Types collectés, liés à l'identité (Linked to You) :**

| Type Apple | Détail | Finalité Apple |
|---|---|---|
| Contact Info → Email Address | e-mail du compte | App Functionality |
| Contact Info → Name | nom complet | App Functionality |
| Contact Info → Physical Address | adresse de livraison | App Functionality |
| Contact Info → Phone Number | tél. de livraison (optionnel) | App Functionality |
| Purchases → Purchase History | commandes & abonnements | App Functionality |
| Identifiers → Device ID | jeton push Expo | App Functionality |

**Tracking (ATT)** : ❌ Aucun — l'app ne suit pas l'utilisateur entre
apps/sites, pas de publicité, pas de data broker. Ne pas cocher
« Used for Tracking » nulle part.

**Data Not Collected** : localisation, données financières, santé,
messages, photos, audio, historique de navigation, données d'usage
publicitaires.

## Rappels

- Ces réponses supposent qu'aucun SDK analytics/pub n'est ajouté.
  Si un jour Sentry/Amplitude/etc. entre dans l'app → mettre à jour.
- La politique de confidentialité du site doit mentionner l'app mobile
  et les données ci-dessus (vérifier avec le juridique).
- Apple exige que la suppression de compte soit possible si l'app
  permet la création de compte — ici pas de création in-app (clients
  Shopify existants), le mentionner dans les notes de review.
