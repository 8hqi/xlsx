# XLSX : Excel → JSON (Next.js)

Application web **Next.js** (frontend et backend dans le même projet) qui convertit un fichier Excel en JSON, restructure ce JSON, l’envoie à une API pour la tester et le visualise sous forme de graphe ou de schéma de base de données.

Cas d’usage typique : vos données sont dans un tableur et une API REST attend un format JSON précis (par exemple `{ nom, adresse: { ville, cp } }`). L’application fait la conversion, la restructuration et l’envoi sans écrire de code, et retient la structure pour le fichier du mois suivant.

Les fichiers sont lus dans le navigateur (dans un worker, pour ne pas bloquer la page) et ne sont jamais envoyés au serveur. La base de données ne contient que les comptes et ce que l’utilisateur choisit d’enregistrer (structures, requêtes, messages de contact et leurs pièces jointes).

## Fonctionnalités

### 1. Excel → JSON (`/excel-to-json`)
- Fichiers `.xlsx`, `.xlsm`, `.xlsb`, `.xls`, `.xlam`, `.csv` et `.ods`, glissés n’importe où sur la page ou choisis sur l’ordinateur ; données d’exemple pour essayer.
- **Toutes les feuilles** du classeur, en onglets. Les lignes vides sont ignorées, les dates deviennent `2024-03-01`, les en-têtes vides ou en double reçoivent un nom unique.
- **Ligne d’en-tête** : détectée automatiquement (un titre ou des notes au-dessus du tableau sont ignorés) et modifiable.
- La feuille affiche, au-dessus de chaque colonne, la **clé JSON** qu’elle devient (`adresse.ville`).
- **Clés** : renommer, regrouper dans un objet, sortir d’un groupe, dégrouper, réordonner, exclure, **concaténer** plusieurs colonnes en une clé (ordre et séparateur au choix, aperçu en direct).
- **Type de chaque clé** : tel quel, texte, nombre, entier, vrai/faux, date. Les valeurs non convertibles sont signalées (elles deviennent `null`). `1 234,5`, `oui`/`non` et `31/12/2024` sont reconnus.
- Cellules vides : `null`, clé omise ou texte vide. Résultat sous forme de liste, ou d’objet `{ "clé": [ … ] }`.
- **Lignes regroupées en listes** : une commande écrite sur trois lignes devient un objet avec une liste de trois articles. Un groupe passe en « une entrée par ligne » ; les clés qui identifient l’objet se choisissent, et les valeurs qui se contredisent sont signalées.
- **Nettoyer** : espaces, majuscules, rechercher et remplacer, cellules vides remplies avec la valeur du dessus, dates, téléphones, colonne séparée en plusieurs, doublons, données personnelles masquées. Chaque étape indique ce qu’elle a changé et peut être désactivée. Le masquage cache des valeurs ; ce n’est pas une anonymisation certifiée.
- **Vérifier** : valeur obligatoire, unique, e-mail, téléphone, nombre, date, liste de valeurs, longueur. Les cellules en erreur sont marquées dans la feuille et se corrigent sur place (double-clic, Entrée ou F2). On peut n’afficher que les lignes à corriger et télécharger un fichier Excel avec une colonne des problèmes et un commentaire par cellule.
- **Suivre un format** : coller un exemple du JSON attendu, ou choisir un modèle (contacts, produits Shopify, factures, commandes, employés) ; l’outil propose la colonne de chaque clé, sans IA ni envoi de données.
- **Annuler** (Ctrl+Z) et réinitialiser. Le travail est conservé au rechargement de la page.
- **Structures enregistrées** : la structure (clés, types, options, nettoyage, vérifications) est enregistrée dans le compte et réappliquée à un nouveau fichier. Les colonnes sont retrouvées par leur en-tête, même déplacées ; les colonnes absentes et nouvelles sont signalées.
- **Lien de partage** : une structure enregistrée peut être partagée par un lien ; un collègue l’ouvre sans compte, dépose son fichier et obtient le résultat. Le lien montre les noms de colonnes, les clés et les règles, jamais les données d’un fichier. Il peut être révoqué.
- **CSV** : les zéros du début (`007`), les `+212…`, les longs identifiants et les dates comme `03/04/2024` restent tels qu’ils sont écrits ; l’encodage est reconnu.
- Aperçu JSON, **graphe** et **tables** (React Flow) ; copie ; téléchargement en JSON, **JSON Lines**, **CSV** ou Excel ; envoi vers *Test API* ou le visualiseur.

### 2. Structure JSON (`/json-structure`)
- JSON ouvert depuis un fichier `.json` ou collé (erreur indiquée par ligne et colonne). Tableau d’objets ou objet seul.
- Mêmes outils que le convertisseur (clés, types, concaténation, annuler, structures enregistrées, formats).
- Chaque clé déplacée ou renommée indique son origine (« depuis client.ville ») ; une clé présente dans une partie des objets seulement est signalée (« dans 1 sur 3 »).
- Onglets Résultat, Original et Graphe pour comparer avant et après.

### 3. Test d’API (`/test-api`)
- Ligne de requête (méthode, URL, Envoyer ; Ctrl+Entrée), corps JSON validé avec la ligne de l’erreur, en-têtes activables, authentification Bearer ou Basic (jamais enregistrée).
- Réponse : statut, durée, taille, corps mis en forme, en-têtes ; copie, téléchargement, ouverture dans le visualiseur ; copie de la requête en cURL.
- **Une requête par élément** : chaque objet d’un tableau est envoyé dans sa propre requête, avec des marqueurs dans l’URL (`/clients/{{id}}`). Progression, envois simultanés (1 à 8), arrêt, résultat par ligne avec le message de l’API, renvoi des échecs, rapport CSV.
- **Envoi depuis le serveur XLSX** pour les API qui refusent les appels d’un navigateur (CORS) : utilisateurs connectés seulement, adresses publiques seulement (pas de localhost ni de réseau privé), redirections non suivies, 30 s et 5 Mo au plus, 120 requêtes par minute.
- **Requêtes enregistrées** dans le compte et requêtes récentes.

### 4. Visualiseur (`/visualizer`)
Graphe JSON, schéma de base de données déduit des données ou d’un SQL `CREATE TABLE`, génération SQL (PostgreSQL, MySQL, SQLite, SQL Server), Mermaid et Excel, export PNG.

### 5. Combiner des fichiers (`/combine`)
- **Empiler** plusieurs fichiers ou feuilles (douze mois en un seul tableau) : colonnes retrouvées par leur nom, colonnes manquantes signalées.
- **Rapprocher** deux tableaux par une colonne commune, comme RECHERCHEV sans formule ; lignes sans correspondance et clés en double signalées.

### 6. Comparer deux fichiers (`/compare`)
Lignes ajoutées, supprimées et modifiées (avant et après), selon une ou plusieurs colonnes clés ; export Excel, ou conversion en JSON des seuls changements.

### 7. API vers Excel (`/api-to-excel`)
Lit toutes les pages d’une liste (numéro de page, décalage, curseur ou lien suivant) et la télécharge en Excel ou CSV. Reprise après une erreur. Les identifiants restent en mémoire et ne sont jamais envoyés à un autre site.

### 8. Données fictives (`/fake-data`)
- Créer une structure champ par champ (nom de la clé, type, limites, part de valeurs vides), partir d’un modèle (clients, produits, commandes, employés), ou lire celle d’un fichier Excel, CSV ou JSON.
- `adresse.ville` crée un objet imbriqué, `articles[].prix` une liste d’objets. En Excel et CSV, une liste prend une ligne par élément.
- Jusqu’à 50 000 enregistrements en Excel, CSV ou JSON, créés dans le navigateur (`src/workers/fakeData.worker.js`). Noms, villes et téléphones du Maroc (français ou arabe), de France ou des États-Unis. Les e-mails sont en `example.com`.

### 9. Compte (`/account`) et contact (`/support`)
- Modifier le nom et l’e-mail, changer le mot de passe (les autres sessions sont déconnectées), voir ce qui est enregistré, supprimer le compte et toutes ses données.
- Formulaire de contact (sujet, message), prérempli pour un utilisateur connecté, protégé contre le spam. On peut y joindre jusqu’à 5 images ou vidéos (PNG, JPEG, WebP, GIF, MP4, MOV, WebM ; 5 Mo par image, 20 Mo par vidéo, 25 Mo en tout), aussi par glisser-déposer ou en collant une capture. Les grandes photos sont réduites avant l’envoi.
- Les administrateurs lisent et suppriment les messages et leurs fichiers dans `/admin/messages`. Les fichiers sont dans la base de données (table `contact_files`, 2 Go au plus) et ne sont servis qu’aux administrateurs.
- Un e-mail prévient `CONTACT_EMAIL_TO` de chaque nouveau message (30 par heure au plus) ; y répondre écrit au visiteur. Si l’envoi échoue, le message reste dans `/admin/messages` et l’erreur dans le journal du serveur.
- Derrière un proxy, autoriser des envois de 26 Mo (nginx : `client_max_body_size 26m;`).

### 10. Application installable (PWA)
Le site s’installe sur téléphone et ordinateur : « Installer l’application » dans le menu (sur iPhone : Partager, puis « Sur l’écran d’accueil »). HTTPS est obligatoire, sauf sur `localhost`.

Une fois l’application installée, un service worker (`public/sw.js`) garde une copie des outils : ils s’ouvrent et lisent vos fichiers sans connexion. Les visiteurs du site ne reçoivent jamais de fichiers issus de cette copie. Ni les données du compte, ni les réponses de l’API, ni les fichiers ouverts n’y sont enregistrés. Il n’est actif qu’en production.

### 11. Extension Chrome (`extension/`)
Liste les tableaux de la page affichée : les ouvrir dans le convertisseur, copier le JSON ou enregistrer un CSV. La page n’est lue qu’au clic sur l’extension, et rien n’est envoyé à un serveur.

1. Ouvrir `chrome://extensions` et activer le mode développeur.
2. « Charger l’extension non empaquetée », puis choisir le dossier `extension/`.
3. Dans les réglages de l’extension, indiquer l’adresse du site (par exemple `http://localhost:3000`).

Pour la distribuer, compresser le contenu du dossier `extension/` (sans les fichiers `*.test.js`) et l’envoyer sur le Chrome Web Store.

### 12. Blog (`/blog`, `/admin/blog`)
- Les administrateurs écrivent les articles dans `/admin/blog` : brouillon ou publié, langue, adresse, résumé, image de couverture, texte en Markdown avec aperçu.
- Les visiteurs les lisent dans `/blog`. Les articles sont dans `/sitemap.xml`, avec leur titre, leur résumé et leur image pour les moteurs de recherche et les réseaux sociaux.
- Donner le droit d’écrire à un compte existant : `npm run db:admin -- adresse@example.com` (`--remove` pour le retirer). `npm run db:seed` crée aussi un compte administrateur ; en production, `SEED_ADMIN_PASSWORD` est obligatoire.
- Les images sont dans la base de données (3 Mo au plus, PNG, JPEG, WebP ou GIF). Le HTML n’est jamais interprété.

## Sécurité

- Mots de passe hachés avec bcrypt. Session : JWT (HS256, `JWT_SECRET`) dans un cookie **httpOnly** `token`.
- **Connexion avec Google** (facultative, `src/lib/google.js`) : flux OpenID Connect avec `state`, `nonce` et PKCE ; seuls les e-mails vérifiés par Google sont acceptés. Si un compte avec mot de passe utilise déjà l’e-mail, Google n’y est associé qu’après une connexion avec ce mot de passe (les e-mails ne sont pas vérifiés à l’inscription).
- Les outils sont accessibles sans compte. Un compte sert à enregistrer des structures et des requêtes, et à envoyer depuis le serveur XLSX ; ces routes API vérifient l’utilisateur.
- Pour `/account`, le middleware (`src/middleware.js`) vérifie la signature et redirige vers `/login?next=…` ; après connexion, l’utilisateur revient sur la page demandée (chemins du site uniquement).
- La page du compte, la page de connexion et les routes API vérifient aussi l’utilisateur en base (`src/lib/auth.js`) : un compte supprimé ou une session antérieure au dernier changement de mot de passe (`session_version`) n’est plus accepté.
- Limites de fréquence (`src/lib/rateLimit.js`) : connexion (par adresse et par compte), inscription, contact, changement de mot de passe, envoi depuis le serveur. Elles sont gardées en mémoire : avec plusieurs instances, utiliser un stockage partagé.
- Chaque donnée enregistrée appartient à un utilisateur ; les routes ne lisent et ne suppriment que celles de l’utilisateur connecté.

## Routes API

| Méthode | Route | Rôle |
|---|---|---|
| `POST` | `/api/auth/register` | Créer un compte `{ username, email, pwd }` |
| `POST` | `/api/auth/login` | Connexion `{ email, pwd }` ; `429` après trop d’essais |
| `GET` | `/api/auth/google` | Redirige vers la connexion Google (`?next=`) |
| `GET` | `/api/auth/google/callback` | Retour de Google : connecte l’utilisateur, crée le compte la première fois |
| `POST` | `/api/auth/logout` | Déconnexion |
| `GET` | `/api/auth/me` | Utilisateur connecté |
| `GET` `PATCH` `DELETE` | `/api/account` | Profil ; modifier `{ username, email }` ; supprimer `{ password }` (ou `{ confirm: true }` sans mot de passe) |
| `POST` | `/api/account/password` | `{ current, next }` |
| `GET` `POST` | `/api/mappings?kind=sheet\|json` | Structures enregistrées ; `{ kind, name, data, overwrite }` (`409` si le nom existe) |
| `DELETE` | `/api/mappings/:id` | Supprimer une structure |
| `POST` `DELETE` | `/api/mappings/:id/share` | Créer (ou retrouver) le lien de partage ; le révoquer |
| `GET` | `/api/shared/:token` | Structure partagée `{ name, kind, data }`, sans compte |
| `GET` `POST` | `/api/requests` | Requêtes enregistrées ; `{ name, method, url, headers, body, overwrite }` |
| `DELETE` | `/api/requests/:id` | Supprimer une requête |
| `POST` | `/api/contact` | `{ name, email, topic, message }` en JSON, ou un formulaire `multipart/form-data` avec des `files` |
| `DELETE` | `/api/admin/messages/:id` | Supprimer un message et ses fichiers (administrateurs) |
| `GET` | `/api/admin/contact-files/:id` | Image ou vidéo d’un message (administrateurs) |
| `POST` | `/api/proxy` | Envoi depuis le serveur `{ method, url, headers, body }` |

## Langues

Anglais, français et arabe (de droite à gauche), avec [i18next](https://www.i18next.com/). La langue vient du cookie `lang`, sinon de l’en-tête `Accept-Language`. Les textes sont dans `src/i18n/locales/<langue>.json` ; un test vérifie que toutes les langues ont les mêmes clés, les bonnes formes plurielles et les mêmes variables, et que chaque clé utilisée dans le code existe.

Pour ajouter une langue : créer `src/i18n/locales/<code>.json` en copiant `en.json`, puis l’ajouter à `LANGUAGES` dans `src/i18n/settings.js`, à `resources` dans `src/i18n/index.js` et à `PLURAL_FORMS` dans le test.

## Structure du code

```
prisma/
├── schema.prisma               # User, Mapping, SavedRequest, ContactMessage, ContactFile, Post, BlogImage
└── migrations/
extension/                      # Extension Chrome (Manifest V3, sans build)
public/sw.js                    # Copie hors connexion de l’application installée
src/
├── middleware.js               # Protection de /account (signature du JWT)
├── lib/                        # Serveur : auth, session, prisma, rateLimit, ssrf, validate, redirect
├── app/                        # Routes Next.js (App Router)
│   ├── (tools)/                # excel-to-json, json-structure, test-api, visualizer, combine, compare, api-to-excel, fake-data (sans compte)
│   ├── (protected)/            # account
│   ├── login/ support/         # Pages publiques
│   ├── offline/ offline-files/ # Page hors connexion, et liste des fichiers à garder
│   ├── manifest.js             # Manifeste de l’application installable
│   └── api/                    # auth, account, mappings, shared, requests, contact, proxy
├── workers/                    # Lecture des classeurs hors de la page
├── utils/                      # Logique pure et testée : converter, prepare, clean, checks, combine, compare, reshape, output, batch, http, schéma, SQL…
├── Components/
│   ├── Converter/              # Excel → JSON, et composants partagés (clés, concaténation, actions, structures)
│   ├── Prepare/                # Nettoyer et vérifier
│   ├── Combine/ Compare/ ApiToExcel/ FakeData/ TableSource/
│   ├── Reshape/                # Structure JSON
│   ├── ApiTester/              # Test d’API, envoi par élément, requêtes enregistrées
│   ├── Account/                # Compte
│   ├── Flow/ Visualizer/       # Graphe et schéma (React Flow)
│   └── Login/ Navbar …
├── home/                       # Page d’accueil
└── i18n/                       # Langues et traductions
```

## Démarrage

Prérequis : Node.js 18.18 ou plus, et Docker (pour PostgreSQL) ou un serveur PostgreSQL.

```bash
npm install
cp .env.example .env          # puis remplir JWT_SECRET (et DATABASE_URL si besoin)
docker compose up -d db       # PostgreSQL sur localhost:5432
npm run db:migrate            # crée les tables
npm run dev                   # http://localhost:3000
```

`xlsx` (SheetJS) est installé depuis `cdn.sheetjs.com` : la version publiée sur npm n’est plus mise à jour et contient des failles connues.

Autres scripts :
- `npm run build` puis `npm start` : build et serveur de production
- `npm test` : tests (conversion, types, structures, concaténation, envoi par élément, HTTP, limites, graphe, schéma, SQL, traductions)
- `npm run db:deploy` : applique les migrations en production

### Variables d’environnement

| Variable | Rôle |
|---|---|
| `DATABASE_URL` | Connexion PostgreSQL |
| `JWT_SECRET` | Clé de signature des sessions (obligatoire) |
| `JWT_EXPIRES_IN` | Durée de la session (`1d` par défaut) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Connexion avec Google (le bouton est masqué si elles sont vides) |
| `APP_URL` | Adresse publique de l’application, derrière un proxy qui ne transmet pas l’hôte |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Compte SMTP qui envoie les e-mails (facultatif ; port 587 par défaut, 465 pour TLS direct) |
| `CONTACT_EMAIL_TO` | Adresses prévenues à chaque message de contact, séparées par des virgules |
| `COOKIE_SECURE` | `false` pour servir l’application en http hors localhost (le cookie est `Secure` en production par défaut) |

### Connexion avec Google

1. Dans la [console Google Cloud](https://console.cloud.google.com/apis/credentials), configurer l’écran de consentement puis créer un ID client OAuth de type « Application Web ».
2. Ajouter l’URI de redirection `http://localhost:3000/api/auth/google/callback`, et la même avec l’adresse de production.
3. Copier l’ID client et le secret dans `.env`, puis relancer le serveur.

## Docker

`docker-compose.yml` lance PostgreSQL et l’application (build `standalone` de Next.js). Les migrations sont appliquées au démarrage du conteneur.

```bash
docker compose --profile app up -d --build   # http://localhost:3000
APP_PORT=8080 docker compose --profile app up -d --build   # sur un autre port
```

`JWT_SECRET` est lu depuis le fichier `.env`. Derrière un proxy inverse, transmettre l’en-tête `X-Forwarded-For` : il sert aux limites de fréquence.
