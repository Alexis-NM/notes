# Notes

Un bloc-notes minimaliste qui accepte le Markdown, prévu à l'adresse
`notes.ondes.dev`. Une page blanche pour tout le monde, gardée par le
navigateur ; derrière un mot de passe et un code, un espace privé pour un
seul propriétaire : des notes rangées dans des dossiers, sur tous ses
appareils, chiffrées en base. Le système visuel est décrit dans
[`DESIGN.md`](DESIGN.md).

## Démarrer

```sh
bun install
docker compose up -d          # Postgres et le proxy qui imite Neon (lib/neon.ts)
cp env.example .env.local     # puis remplir SESSION_SECRET et SITE_PASSWORD_HASH
bun run migrate
bun dev
```

`SESSION_SECRET` et `NOTES_KEY` : `openssl rand -base64 32` chacun.
`SITE_PASSWORD_HASH` : copier un mot de passe (16 caractères au moins, fait par
un gestionnaire), puis `pbpaste | bun run --silent hash-password`.
`SITE_TOTP_SECRET` : `bun run --silent totp-secret`, à ajouter aussi à un
gestionnaire de mots de passe ou à une appli d'authentification (voir
« Sécurité »).

Si un changement de `styles/globals.scss` ne se voit pas en développement :
arrêter `bun dev`, supprimer `.next/dev` (le cache de Turbopack), relancer.
Le service worker n'existe qu'en production (`bun start`) ; `bun dev` le retire
du navigateur, pour qu'il ne serve pas de vieux fichiers.

`docker compose stop` arrête la base locale sans perdre ses données ;
`docker compose down -v` la supprime. Elle et `bun dev` ne répondent qu'à cet
ordinateur ; `bun dev --hostname 0.0.0.0` ouvre la page au réseau, le temps d'un
essai.

## Commandes

| Commande | Rôle |
|---|---|
| `bun dev` | Serveur de développement, sur http://localhost:3000 |
| `bun run build` | Build de production |
| `bun start` | Sert le build de production |
| `bun check` | Lint et format (Biome), sans rien modifier |
| `bun fix` | Corrige ce qui peut l'être automatiquement |
| `bun run test` | Tests de `lib/` (logique pure) |
| `bun run test:db` | Tests des requêtes SQL, sur une base temporaire du serveur local |
| `bun run test:ui` | Essais dans les navigateurs, sur le dernier `bun run build` (voir « Branches ») |
| `bun run migrate` | Applique les migrations SQL en attente |
| `pbpaste \| bun run --silent hash-password` | Empreinte du mot de passe copié, pour `SITE_PASSWORD_HASH` |
| `bun run generate-icons` | Redessine les icônes de la PWA |
| `bun run generate-emoji` | Refait la liste des emojis proposés après « : » (noms d'Unicode, CLDR) |
| `bun run seal-notes` | Chiffre ce qui serait en clair, change de clé (marche à suivre dans « Sécurité ») |
| `bun run --silent totp-secret` | Nouveau secret de double authentification |

## Variables d'environnement

Rangées dans Vercel en production ; en local, dans `.env.local` (ignoré par
git, modèle dans [`env.example`](env.example)).

- `DATABASE_URL`, `DATABASE_URL_UNPOOLED` : base Neon, fournies par
  l'intégration Neon du Vercel Marketplace. En local :
  `postgres://postgres:postgres@db.localtest.me:5432/notes`, la base de
  `docker-compose.yml`.
- `SESSION_SECRET` : signe le cookie de session. Le changer déconnecte tous les
  appareils.
- `SITE_PASSWORD_HASH` : empreinte scrypt du mot de passe de l'espace privé.
- `NOTES_KEY` : la clé qui chiffre les notes en base (32 octets en base64).
  **Perdue, les notes sont perdues** : en garder une copie dans le
  gestionnaire de mots de passe. `NOTES_KEY_PREVIOUS` seulement le temps d'un
  changement de clé.
- `SITE_TOTP_SECRET` : le secret du code de connexion (base32). Sans lui, le mot
  de passe suffit en développement ; en production (`bun start` compris),
  personne n'entre.

## Mise en ligne


1. **Dépôt** : GitHub, public (`main` pour la production, `dev` pour
   développer). Aucun secret n'y entre : ils vivent dans Vercel.
2. **Vercel** : importer le dépôt (Next.js, Bun détecté par `bun.lock`). Les
   fonctions tournent à Francfort (`vercel.json`).
3. **Neon** : Vercel → Storage → Marketplace → Neon, une base à Francfort
   (`aws-eu-central-1`), reliée au projet : `DATABASE_URL` et
   `DATABASE_URL_UNPOOLED` arrivent seules.
4. **Secrets** : `SESSION_SECRET`, `SITE_PASSWORD_HASH`, `NOTES_KEY` et
   `SITE_TOTP_SECRET` dans Vercel, en « sensitive », pour la production
   seulement (les préversions n'ont ni base ni clé) :
   `pbpaste | bun run --silent hash-password | bunx vercel env add SITE_PASSWORD_HASH production --sensitive`.
5. **Schéma** : `bunx vercel env pull .env.production.local --environment=production`,
   puis `(set -a; source .env.production.local; bun run migrate)` (les
   variables déjà posées l'emportent sur `.env.local`), puis supprimer
   `.env.production.local`. Une version qui apporte une migration se met en
   ligne de même : la base d'abord, puis le code.
6. **Domaine** : Vercel → Settings → Domains → `notes.ondes.dev` ; chez
   Cloudflare, un enregistrement `CNAME notes → cname.vercel-dns.com`, en
   « DNS only » (nuage gris). Vercel fournit le certificat.
7. **PWA** : sur iPhone, Safari → Partager → « Sur l'écran d'accueil » ; sur
   Mac, Safari → Fichier → « Ajouter au Dock », ou Chrome → Installer.

## Sécurité

Les notes peuvent contenir des informations privées : elles ne doivent fuiter
en aucun cas. Ce qui les protège :

- **Chiffrées en base** : titres, contenus et noms de dossiers sont chiffrés
  (AES-256-GCM, `lib/crypto.ts`) avant d'entrer dans la base, avec `NOTES_KEY`
  que seul le serveur détient. Chaque valeur est liée à sa ligne et à sa
  colonne. Une fuite de la base (identifiants Neon, sauvegarde, branche) ne
  révèle rien ; la base refuse même une note en clair.
- **Connexion** : mot de passe (scrypt) et code à 6 chiffres (TOTP, chaque code
  ne sert qu'une fois). Chaque essai est compté avant d'être vérifié, à tour
  de rôle : 10 en 15 minutes depuis une adresse au plus, 50 en tout, même
  envoyés d'un coup. Un échec ne dit pas ce qui était faux, ni par ses mots ni par
  sa durée, toujours la même. Après 10 codes faux avec le bon mot de passe dans la
  journée, plus aucune connexion n'est acceptée avant le lendemain, et la page
  Sécurité le signale : le mot de passe est connu. (Ce verrou l'apprend aussi à qui
  a fait ces dix essais ; le code le retient.) Les adresses des essais ratés sont
  gardées hachées, un jour. Sans le secret du code, le site n'ouvre à personne.
- **Sessions** : chacune a sa ligne en base (seule l'empreinte du jeton y est) ;
  30 jours après la dernière utilisation, 90 jours au plus. Le cookie est posé
  une fois, jamais prolongé. La page « Sécurité et appareils » liste les
  appareils et les déconnecte à distance : l'appareil revient à la connexion.
- **Sur l'appareil** : la déconnexion enregistre ce qui attend, arrête toute
  sauvegarde, vide ce que le navigateur gardait des notes et recharge la page,
  dans tous les onglets ouverts ; Retour ne réaffiche rien. Les pages privées
  ne sont jamais gardées en cache (`no-store`), ni par le service worker.
- **Dans le navigateur** : le titre de l'onglet reste « Notes » (l'historique
  garde les titres et les synchronise entre appareils) ; ni correcteur
  orthographique dans l'espace privé, ni traduction : certains navigateurs
  envoient le texte à un service en ligne.
- **Dans la page** : aucune requête hors du site (CSP), pas même une image
  distante, montrée en lien à ouvrir, ni l'aperçu d'un lien, qui ne montre que
  son adresse ; pas d'affichage dans un cadre ; HSTS.
  Les mots cherchés passent dans le corps de la requête, jamais dans
  l'adresse.
- **Journaux** : aucune note ni argument d'action n'y entre ; une erreur de base
  n'y laisse que son code.
- **Dépendances** : peu nombreuses, versions figées, scripts d'installation
  bloqués par Bun, sauf ceux de `trustedDependencies`. Les alertes Dependabot
  couvrent tous les paquets : GitHub lit `package.json` mais pas `bun.lock`,
  alors à chaque envoi sur `main`, `.github/workflows/dependencies.yml` lui en
  transmet la liste complète (`scripts/submit-dependencies.ts`). Une faille
  annoncée chez un paquet peut mettre des semaines à y arriver, comme à
  `bun audit` : lire aussi les notes de version, celles de Next.js surtout. Chaque
  lundi, Dependabot propose sur `dev` les nouvelles versions
  (`.github/dependabot.yml`), et les contrôles de « Branches » les essaient. Pour
  les paquets de ProseMirror, refaire `bun.lock` en entier plutôt que fusionner
  s'il en reste deux copies : `bun run build` échoue alors sur leurs types.
- **Corbeille** : une note y reste 30 jours, puis ne se voit plus nulle part ;
  elle est effacée de la base au passage suivant (une note jetée, ou supprimée
  pour de bon).

À faire une fois en ligne :

- **Double authentification partout** sur GitHub, Vercel, Neon et Cloudflare :
  ces comptes détiennent la clé et la base. C'est la porte qui reste.
- **Garder `NOTES_KEY`** dans le gestionnaire de mots de passe, avec le mot de
  passe et le secret TOTP.
- **Alertes Dependabot** : les activer dans les réglages du dépôt, et leur
  envoi par mail dans les notifications du compte GitHub.
- **Pare-feu Vercel** (facultatif, selon l'offre) : une règle de limite de
  débit sur `POST /login`, pour qu'une rafale d'essais n'atteigne même pas la
  base.
- **Rôle de base restreint** (facultatif) : dans Neon, un rôle `notes_app` qui
  ne fait que lire et écrire les données, pour `DATABASE_URL` ; le
  propriétaire reste pour les migrations (`DATABASE_URL_UNPOOLED`) :

  ```sql
  create role notes_app with login password '…';
  grant usage on schema public to notes_app;
  grant select, insert, update, delete
    on notes, folders, sessions, login_failures, totp_state to notes_app;
  ```

En cas de besoin :

| Situation | Que faire |
|---|---|
| Téléphone perdu ou volé | Depuis un autre appareil : Sécurité et appareils → Déconnecter. Sans autre appareil : changer `SESSION_SECRET` dans Vercel et redéployer (tout est déconnecté) |
| Mot de passe exposé | Nouveau mot de passe, nouvelle empreinte dans `SITE_PASSWORD_HASH`, redéployer, puis « Déconnecter tous les autres appareils » |
| Appli d'authentification perdue | `bun run --silent totp-secret`, nouveau `SITE_TOTP_SECRET` dans Vercel, redéployer |
| Clé `NOTES_KEY` exposée | Dans cet ordre, sans en sauter : 1. dans Vercel, la nouvelle clé dans `NOTES_KEY`, l'ancienne dans `NOTES_KEY_PREVIOUS` ; 2. **redéployer** : le site lit alors les deux et n'écrit plus qu'avec la nouvelle ; 3. `bun run seal-notes` contre la production, puis une seconde fois, qui doit répondre « Everything was already sealed. » ; 4. retirer `NOTES_KEY_PREVIOUS`, redéployer, ouvrir quelques notes ; 5. alors seulement, jeter l'ancienne clé. Sans l'étape 2, le site écrirait encore avec l'ancienne, et ces notes ne s'ouvriraient plus une fois celle-ci retirée. Les copies chiffrées avec l'ancienne clé restent dans l'historique de Neon (fenêtre de restauration), ses branches et toute sauvegarde : supprimer les branches et sauvegardes, réduire la fenêtre ou attendre qu'elle soit passée |
| « Trop d'essais » à la connexion | Attendre un quart d'heure. Si cela dure, quelqu'un connaît peut-être le mot de passe : le changer d'abord (ligne « Mot de passe exposé »), puis vider les essais depuis la console SQL de Neon : `delete from login_failures;` |

## Écrire

Le Markdown tapé se met en forme aussitôt : `# ` à `###### ` pour les titres,
`- ` ou `1. ` pour une liste, `[ ] ` pour une tâche, `> ` pour une citation,
`` ``` `` pour du code (`` ```js `` puis Entrée pour un langage), `---` pour un
filet, `| a | b |` puis Entrée pour un tableau, `**gras**`, `*italique*`,
`` `code` ``, `~~barré~~`, `==surligné==`, `[texte](https://…)`. Le Markdown
collé s'affiche mis en forme ; le texte copié sort en Markdown. Une adresse collée sur une sélection en fait un lien. Les
lignes vides restent là où on les laisse.

`/` au début d'une ligne propose les blocs (titres, listes, tâches, citation,
code, séparateur, tableau, 2 ou 3 colonnes), avec le Markdown qui les tape ;
`:` suivi d'un mot (`:pain`, `:coeur`, `:fire`) propose des emojis. Les flèches choisissent, Entrée
ou Tab prend, Échap ferme la liste. Sur du texte sélectionné, une barre propose
gras, italique, barré, surligné, code et lien ; taper `*`, `**`, `~`, `=` ou
`` ` `` sur la sélection la met en forme aussi.
Un emoji au début du titre devient l'icône de la note, dans la barre latérale :
« Ajouter une icône » apparaît au survol du titre, et un clic sur l'icône la
change ou la retire.

**Notes liées.** `[[` (ou `@`) suivi de quelques lettres propose les autres notes :
celle qu'on choisit est liée, sous son titre, qui suit s'il change. Après `[[`, une
note qui n'existe pas encore se crée à l'intérieur de celle-ci ; `/` propose aussi
« Note à l'intérieur ». Une note peut ainsi en contenir d'autres, à toute
profondeur : elles se déplient dans la barre latérale, et celles que le texte ne lie
pas sont listées dessous. Un clic sur un lien ouvre la note, le survol en montre le
début ; pour un site, il montre l'adresse, sans rien lui demander.

**La poignée.** À gauche de la ligne survolée (à droite de la ligne en cours, au
doigt), elle se glisse pour déplacer la ligne, ou la poser à droite d'une autre, en
colonnes. Un clic propose monter, descendre, dupliquer, supprimer.

**Les tableaux.** Un « + » à droite ajoute une colonne, un « + » dessous une ligne ;
les poignées du bord insèrent, déplacent, alignent ou suppriment celles qu'on
survole. Entrée descend d'une cellule.

**En PDF.** « Exporter en PDF », dans le menu ⋯, fait un fichier nommé d'après la
note : la note seule, de jour, pages numérotées, sans adresse ni date. Un téléphone
ouvre sa feuille de partage, un ordinateur le télécharge. C'est l'app qui l'écrit
(`lib/pdf/`, `components/pdf.ts`), sur l'appareil : imprimé par Safari, il porterait
au pied l'adresse de la note. Le texte y reste du texte, qu'on cherche et qu'on
copie, emojis compris.

**Depuis Notion.** Réglages → « Importer de Notion », sur un ordinateur : choisir le
dossier d'un export HTML décompressé. Ses pages deviennent des notes, dans un dossier
« Notion », les unes dans les autres comme là-bas, avec leurs liens ; tout se lit et
se convertit dans le navigateur (`lib/notion.ts`, `components/workspace/notion/`).
Restent dans l'export les fichiers joints, les couvertures et les icônes en image ;
une formule devient du texte. Un import refait, ou repris, n'ajoute rien en double et
ne touche pas à une note changée depuis.

| Touches | Effet |
|---|---|
| ⌘B, ⌘I, ⌘E, ⇧⌘X, ⇧⌘H | Gras, italique, code, barré, surligné |
| ⌘K | Lien sur la sélection ; ailleurs, la recherche dans les notes |
| ⌘Z, ⇧⌘Z | Annuler, rétablir ; les deux flèches de la barre font de même |
| ⌘⌥1 à ⌘⌥3, ⌘⌥0 | Titre 1 à 3, paragraphe |
| ⇧⌘7, ⇧⌘8, ⇧⌘9 | Liste numérotée, à puces, de tâches |
| ⌘Entrée | Cocher une tâche ; sortir d'un bloc de code |
| Tab, ⇧Tab | Imbriquer dans une liste, cellule suivante d'un tableau, colonne suivante, retrait dans le code |
| Entrée, ⇧Entrée dans un tableau | Cellule du dessous (une ligne de plus après la dernière), du dessus |
| ⌥⇧↑, ⌥⇧↓ | Monter ou descendre la ligne |
| ⌥F10 dans un tableau | Aller à ses outils ; Échap revient au texte |
| ⌫ en début de ligne | Un titre ou un bloc de code redevient texte, un élément sort de sa liste ; une seconde fois, la ligne rejoint celle du dessus ; au début d'une colonne, elle rejoint la précédente |
| Entrée trois fois | Sortir d'un bloc de code |
| ⌘⌥N | Nouvelle note, au même endroit que celle ouverte |
| ⌘\ | Afficher ou masquer la barre latérale |
| ⌘-clic | Ouvrir un lien ; une note liée, dans un nouvel onglet |

## Branches

On travaille sur `dev`. Une fonctionnalité testée passe sur `main` par une
fusion en avance rapide : `git merge --ff-only dev`.

À chaque envoi, GitHub refait les contrôles (`.github/workflows/checks.yml`) :
lint, tests et compilation d'un côté ; de l'autre, toutes les migrations sur une
base vide, puis les tests des requêtes ; enfin les essais dans les navigateurs.

Ces essais (`tests/`, avec Playwright) se servent de l'app comme on s'en sert :
taper, coller, ranger, exporter, ouvrir chaque menu, écrire sur deux appareils à la
fois, sur dix écrans, de l'iPhone SE au grand écran, téléphone couché et clavier
ouvert compris, dans les moteurs de Safari et de Chrome. La première fois,
`bunx playwright install webkit chromium` ; puis, la base locale lancée :

```sh
bun run build && bun run test:ui                          # tout, environ cinq minutes
bun run test:ui typing.spec --project="phone (webkit)"    # un fichier, un écran
```

Ils ont leur base à eux, à côté de celle de développement, vidée au début et retirée
à la fin, et un mot de passe tiré au sort à chaque fois. Quel que soit son sujet, un
essai échoue si le navigateur signale une erreur, si la page demande quelque chose à
un autre site, ou si un mot d'une note passe dans une adresse ou dans le titre de
l'onglet. Chez GitHub, ce qui a mené à un échec se revoit pas à pas : la trace est
jointe à l'exécution (`bunx playwright show-trace`).

### Sur un vrai iPhone

Ce que fait un iPhone est imité (`tests/iphone.ts`), mais aucun script n'ouvre son
clavier. Après un changement de `components/place.ts`, `components/editor/caret.ts`
ou `components/editor/safari.ts`, à refaire à la main, l'app installée :

- une note neuve : une lettre, Retour, une autre ligne ; puis un mot que le clavier
  corrige ;
- « / » et « [[ » dans une note vide, puis au bas d'une longue : la liste se pose une
  fois et ne bouge plus, même une seconde après, quand la note s'enregistre ;
- une ligne touchée en bas d'une longue note : la page ne monte qu'une fois ;
- les flèches de la barre pendant qu'on écrit : le clavier reste ouvert ;
- un lien touché en bas de l'écran : sa bulle au-dessus du clavier ;
- une tâche cochée clavier ouvert : le curseur reste où il était ;
- un dossier de plus quand il y en a déjà dix : son nom se voit pendant qu'on l'écrit ;
- un lien ouvert depuis une note, puis retour, de nuit : la bande de l'heure garde la
  couleur de la page ;
- le téléphone tourné, tiroir ouvert puis clavier ouvert.

## Licence

MIT, voir [`LICENSE`](LICENSE). Les polices de `app/fonts` gardent leurs
licences ([`app/fonts/LICENCES.txt`](app/fonts/LICENCES.txt)), les noms des
emojis celle d'Unicode (en tête de `lib/emoji-data.ts`).
