# Page web « Suppression de compte » (exigée par Google Play)

Google Play demande, dans la section « Sécurité des données », un **lien web public**
expliquant comment demander la suppression de son compte et des données associées.

- Où la créer : Shopify → Boutique en ligne → Pages → Ajouter une page
- Adresse conseillée : `https://puurefilters.com/pages/supprimer-mon-compte`
- Lien à renseigner dans la Play Console : Règles et programmes → Sécurité des données →
  « Suppression des données » → URL ci-dessus

---

## Titre
Supprimer votre compte de l'app Puure Filters

## Contenu (FR)

Vous pouvez demander la suppression de votre compte de l'application Puure Filters et des
données associées à tout moment.

**Depuis l'app :** Réglages (roue dentée en haut de l'écran Mon eau) → « Supprimer mon compte »
→ « Envoyer la demande ».

**Sans l'app :** écrivez à customercare@puurefilters.com depuis l'adresse e-mail de votre
compte, avec pour objet « Suppression de compte app ».

**Ce qui est supprimé, sous 30 jours :** votre compte de l'app, vos filtres et minuteurs de
cartouches, vos préférences (langue, notifications) et votre jeton de notification ; l'historique
d'utilisation de l'app est anonymisé. Nous vous confirmons la suppression par e-mail.

**Ce qui est conservé :** vos commandes et abonnements restent gérés par notre boutique
puurefilters.com et ne sont pas supprimés avec le compte de l'app (obligations comptables
et de livraison). Pour arrêter un abonnement, résiliez-le dans l'app (Mon Espace) ou
contactez-nous. Les échanges avec notre support sont conservés le temps nécessaire au
traitement de vos demandes.

## Content (EN)

You can ask us to delete your Puure Filters app account and its data at any time.

**In the app:** Settings (gear icon at the top of My Water) → "Delete my account" →
"Send the request".

**Without the app:** email customercare@puurefilters.com from your account's email address
with the subject "App account deletion".

**Deleted within 30 days:** your app account, your filters and cartridge timers, your
preferences (language, notifications) and your notification token; your app usage history
is anonymised. We confirm the deletion by email.

**Kept:** your orders and subscriptions stay with our store puurefilters.com and are not
deleted with the app account (accounting and delivery obligations). To stop a subscription,
cancel it in the app (My Space) or contact us. Support conversations are kept as long as
needed to handle your requests.

---

## Traitement côté équipe (ticket Zendesk « Demande de suppression du compte »)

Dans Supabase, pour l'e-mail du ticket : supprimer l'utilisateur dans Authentication → Users.
Tout part en cascade (profiles, filters, cartridge_timers, subscriptions_cache, orders_cache,
support_tickets, notification_logs, filter_sync_dismissals) ; analytics_events est anonymisé
(user_id remis à null). Puis répondre au client pour confirmer. Vérifié le 29/10/2026.
