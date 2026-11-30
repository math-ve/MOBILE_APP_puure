# Fichiers de vérification des liens universels (go.puurefilters.com)

À servir par Cloudflare, en HTTPS, **sans redirection** et en `Content-Type: application/json` :

- `https://go.puurefilters.com/.well-known/apple-app-site-association` (sans extension) → iOS
- `https://go.puurefilters.com/.well-known/assetlinks.json` → Android

Les redirections de `/guide`, `/cartridges` et `/site` vers le site ne doivent pas s'appliquer à `/.well-known/*`.

- iOS : Team ID `ZSHLHP7GAS`, Bundle ID `com.puurefilters.mobile`.
- Android : package `com.puurefilters.mobile`. Remplacer `EMPREINTE_SHA256_SIGNATURE_PLAY_CONSOLE` par l'empreinte SHA-256 de la **clé de signature d'application** (Play Console › Intégrité de l'app › Signature d'application). La seconde empreinte est la clé d'importation EAS (builds installés hors Play Store).

Côté app : `app.json` (associatedDomains, intentFilters), `app/+native-intent.tsx` (ouvre l'accueil), `lib/qrLinks.ts` (chemins et sources).
