# Cabinets près de moi — déploiement sur Netlify

## Contenu du dossier

```
cabinets-pres-de-moi/
├── netlify.toml                  Configuration Netlify (publication, fonctions, en-têtes, HTTPS/GPS)
├── package.json / package-lock   Dépendance : @netlify/blobs (stockage des données)
├── netlify/functions/api.mjs     API : cabinets, photos, rendez-vous, administration
└── public/                       Le site
    ├── index.html                L'application (GPS, recherche, spécialités, régions, rendez-vous, admin)
    ├── cabinets.json             Copie des 5 cabinets (secours si l'API est indisponible)
    ├── manifest.webmanifest      Installation sur l'écran d'accueil Android (PWA)
    ├── icon.svg, icon-192.png, icon-512.png
    └── img/                      Images de fond (kiné, opticien, infirmier)
```

## 1. Déployer (méthode recommandée : Git)

L'application a besoin des **fonctions Netlify** (données partagées + administration). Il faut donc un déploiement par Git ou par la CLI, pas un simple glisser-déposer.

1. Créez un dépôt GitHub et envoyez-y le contenu de ce dossier.
2. Sur https://app.netlify.com : **Add new site → Import an existing project** → choisissez le dépôt.
3. Les réglages sont lus dans `netlify.toml` (publish = `public`, functions = `netlify/functions`). Cliquez **Deploy**.
4. **Obligatoire** : *Site configuration → Environment variables* → ajoutez  
   `ADMIN_PASSWORD` = votre mot de passe administrateur (long, unique).  
   Optionnel : `AUTH_SECRET` = une longue chaîne aléatoire (sert à signer les sessions admin ; sinon `ADMIN_PASSWORD` est utilisé).
5. Relancez un déploiement (*Deploys → Trigger deploy*) pour que la variable soit prise en compte.

### Alternative : CLI Netlify

```bash
npm install -g netlify-cli
netlify login
cd cabinets-pres-de-moi
npm install
netlify init                      # relie le dossier à un nouveau site
netlify env:set ADMIN_PASSWORD "votre-mot-de-passe"
netlify deploy --prod
```

### Glisser-déposer (mode limité)

Si vous déposez uniquement le dossier `public/` sur https://app.netlify.com/drop, le site fonctionne en **mode hors serveur** : les cabinets viennent de `cabinets.json`, les rendez-vous restent sur le téléphone, et l'administration n'existe pas. Utile pour une démonstration seulement.

## 2. Premier test

1. Ouvrez `https://votre-site.netlify.app` sur un téléphone Android avec **Chrome**.
2. Autorisez la localisation, cherchez « Kinésithérapeute », ouvrez une fiche, prenez un rendez-vous.
3. En bas de l'accueil : **Espace administrateur** → mot de passe → vous pouvez ajouter / modifier / supprimer des cabinets et des photos, voir toute la base, filtrer par métier et consulter les rendez-vous reçus.

Au premier appel, la base se remplit avec les 5 cabinets de départ. Ensuite tout se gère depuis l'espace administrateur.

## 3. Géolocalisation sur Android (HTTPS)

- Netlify fournit **HTTPS automatiquement** (certificat Let's Encrypt, aussi pour un domaine personnalisé). La géolocalisation du navigateur n'est autorisée qu'en HTTPS (ou `localhost`).
- `netlify.toml` envoie l'en-tête `Permissions-Policy: geolocation=(self)` : le site peut demander la position.
- L'application demande la position **après un clic** sur « Activer ma position » (exigé par Android/Chrome), puis suit la position en continu.
- Si la position n'arrive pas :
  1. Réglages Android → **Localisation** activée (idéalement *Position précise* / *Améliorer la précision*).
  2. Chrome → ⋮ → **Paramètres → Paramètres des sites → Position** : le site doit être sur *Autorisé* (ou appuyez sur le cadenas à côté de l'adresse → *Autorisations*).
  3. Ouvrez le lien dans **Chrome**, pas dans le navigateur intégré de WhatsApp, Facebook ou Instagram (ils bloquent souvent la localisation) : menu ⋮ → *Ouvrir dans Chrome*.
  4. Ne pas intégrer le site dans une `<iframe>` d'un autre domaine.
- Les messages affichés par l'application disent quelle cause est en jeu (refusée, indisponible, délai dépassé).

## 4. Test en local

```bash
npm install
npx netlify dev        # http://localhost:8888 (la géolocalisation fonctionne sur localhost)
```
Définissez `ADMIN_PASSWORD` dans un fichier `.env` à la racine (déjà ignoré par Git) :
`ADMIN_PASSWORD=motdepasse-de-test`

## 5. Où sont les données ?

Netlify Blobs (inclus dans Netlify), trois espaces :
- `cabinets` : la liste des cabinets (visible par tous via `/api/cabinets`)
- `photos` : les photos de profil (réduites à 240 px par l'application)
- `rdv` : les rendez-vous (nom et téléphone du patient visibles **uniquement** par l'administrateur)

Un créneau déjà réservé ne peut pas l'être deux fois (réservation atomique côté serveur). Le patient peut annuler son propre rendez-vous depuis « Mes rendez-vous » ; l'administrateur peut tout annuler.

**Sauvegarde** : ouvrez `https://votre-site.netlify.app/api/cabinets` et enregistrez le JSON.

## 6. Ce qui reste local (par téléphone)

Favoris (cœur), notes en étoiles (démonstration), liste « Mes rendez-vous » du patient. Les notes partagées entre utilisateurs demanderaient une vraie modération côté serveur.

## 7. Avant d'ouvrir au public

- **Données personnelles** : vous collectez nom et téléphone des patients. En Tunisie, déclarez le traitement auprès de l'INPDP et ajoutez une mention d'information.
- **Mot de passe admin** : long et unique ; changez-le en cas de doute (variable d'environnement, puis redéploiement).
- **Abus** : il n'y a pas de limitation de débit. Si des rendez-vous factices apparaissent, ajoutez une limitation (règles de trafic Netlify ou un anti-robot) ou une confirmation par SMS.
- **Quotas** : vérifiez les limites du plan Netlify que vous utilisez (fonctions, bande passante).
- **Horaires de prière** : calculés dans l'application (Fajr 18°, Isha 17°, Asr standard), sans serveur externe. Comparez avec l'horaire officiel avant diffusion.
