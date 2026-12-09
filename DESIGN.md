---
name: Notes
description: La page blanche de la famille Ondes, sobre : les jetons d'ondes.dev sans leur mise en scène, pour écrire vite.
colors:
  papier: "#ffffff"
  encre: "#0a0a0a"
  gris-crayon: "#6b6b6b"
  bleu-electrique: "#201aff"
  jaune-fluo: "#e8ff00"
  filet: "rgb(10 10 10 / 0.14)"
  survol: "rgb(10 10 10 / 0.05)"
  voile: "rgb(10 10 10 / 0.28)"
  graphite-nuit: "#161616"
  encre-nuit: "#ebebeb"
  crayon-nuit: "#8c8c8c"
  bleu-nuit: "#807cff"
  filet-nuit: "rgb(235 235 235 / 0.16)"
  survol-nuit: "rgb(235 235 235 / 0.07)"
  voile-nuit: "rgb(0 0 0 / 0.55)"
typography:
  note:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.65
  note-serif:
    fontFamily: "Source Serif 4, Georgia, serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.7
  note-mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.6
  note-titre-1:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "1.75em"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  note-titre-2:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "1.375em"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  note-titre-3:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "1.125em"
    fontWeight: 650
    lineHeight: 1.25
  interface:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  interface-titre:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  interface-petit:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  meta:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  radius: "2px"
spacing:
  space-1: "0.25rem"
  space-2: "0.5rem"
  space-3: "0.75rem"
  space-4: "1rem"
  space-6: "1.5rem"
  space-8: "2rem"
  space-12: "3rem"
components:
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.gris-crayon}"
    typography: "{typography.interface-petit}"
    rounded: "{rounded.radius}"
    padding: "0 0.5rem"
    height: "2rem"
  button-quiet-hover:
    backgroundColor: "{colors.survol}"
    textColor: "{colors.encre}"
  button-ruled:
    backgroundColor: "{colors.papier}"
    textColor: "{colors.encre}"
    typography: "{typography.interface-petit}"
    rounded: "{rounded.radius}"
    padding: "0 1rem"
    height: "2.25rem"
  button-ruled-hover:
    backgroundColor: "{colors.survol}"
  button-solid:
    backgroundColor: "{colors.encre}"
    textColor: "{colors.papier}"
    typography: "{typography.interface-petit}"
    rounded: "{rounded.radius}"
    padding: "0 1rem"
    height: "2.25rem"
  input:
    backgroundColor: "{colors.papier}"
    textColor: "{colors.encre}"
    typography: "{typography.interface}"
    rounded: "{rounded.radius}"
    padding: "0 0.75rem"
    height: "2.75rem"
  menu:
    backgroundColor: "{colors.papier}"
    textColor: "{colors.encre}"
    typography: "{typography.interface-petit}"
    rounded: "{rounded.radius}"
    padding: "0.25rem"
    width: "15rem"
  menu-item:
    backgroundColor: "transparent"
    textColor: "{colors.encre}"
    rounded: "{rounded.radius}"
    padding: "0 0.75rem"
    height: "2.25rem"
  menu-item-hover:
    backgroundColor: "{colors.survol}"
  option-checked:
    backgroundColor: "{colors.encre}"
    textColor: "{colors.papier}"
    height: "1.875rem"
  toast:
    backgroundColor: "{colors.encre}"
    textColor: "{colors.papier}"
    typography: "{typography.interface-petit}"
    rounded: "{rounded.radius}"
    padding: "0.5rem 0.5rem 0.5rem 1rem"
    height: "2.75rem"
  page-bar:
    backgroundColor: "{colors.papier}"
    height: "3rem"
  sidebar:
    backgroundColor: "{colors.papier}"
    width: "17rem"
---

# Design System: Notes

## Overview

**Creative North Star: « La Page blanche d'Ondes »**

Notes est un outil de la famille Ondes, version sobre (choix d'Alexis du 2026-12-08). Il reprend les jetons d'ondes.dev, son papier blanc, son encre noire, son gris crayon, son bleu électrique et son surligneur jaune ; pour le texte, la police du système, comme Notion (choix d'Alexis du 2026-12-09, à la place d'Archivo, la police d'ondes.dev). Il laisse à ondes.dev sa mise en scène : ni étiquette Dymo, ni quadrillage, ni feutre manuscrit. Ce qui reste est une feuille de papier et de quoi écrire dessus.

C'est un outil qu'on fait fonctionner, pas un lieu qu'on visite. La note occupe l'écran, centrée sur une colonne de lecture ; tout le reste (la barre au-dessus de la note, la barre latérale, les menus) se tait jusqu'à ce qu'on en ait besoin. Sur ordinateur, dès qu'on tape dans la note, les barres s'effacent et la page reste seule ; un geste de la souris les ramène. Sur un écran tactile elles restent, rien ne pourrait les rappeler.

La nuit, c'est la même feuille lumière éteinte : le papier devient graphite, l'encre claire, le bleu s'éclaircit ; le surligneur ne change pas, et son encre reste sombre. Le jour est la référence.

**Key Characteristics:**
- Papier blanc, encre noire, filets de 1 px à l'encre légère ; un seul rayon, 2 px, partout.
- La couleur ne sert qu'à montrer (bleu) et à surligner (jaune) ; jamais une surface.
- Le seul aplat est l'encre : bouton plein, option choisie, case cochée, message en bas de page.
- Le texte de la note est au choix du lecteur (police du système, Source Serif 4 ou JetBrains Mono, trois tailles) ; l'interface reste dans la police du système.
- Plat au repos ; seule l'ombre du papier qui flotte (menus, palette, bulle de lien, message, tiroir ouvert).
- L'icône : une feuille blanche sur l'encre, une ligne passée au surligneur jaune.

## Colors

Un monochrome papier-encre et deux couleurs d'ondes.dev, chacune avec un seul sens ; la nuit, les mêmes rôles sur graphite.

### Primary
- **Encre** (`encre`, `--fg`) : le texte, le bouton plein, l'option choisie d'un sélecteur, la case de tâche cochée, le fond du message en bas de page, le bord d'un champ refusé et le cadre d'un avis au-dessus de la note.

### Secondary
- **Bleu électrique** (`bleu-electrique`, `--accent`) : ce qui montre. Les liens dans la note et l'adresse de la bulle de lien, le curseur de saisie (`caret-color`) et le curseur entre deux blocs, l'anneau de focus au clavier, le bord d'un champ en cours de saisie ou d'un nom en cours de renommage.

### Tertiary
- **Jaune fluo** (`jaune-fluo`, `--highlight`) : le surligneur. La sélection de texte, les mots trouvés dans les résultats de la recherche, la ligne surlignée de l'icône. Toujours sous une encre sombre (`--highlight-ink`, l'encre), de jour comme de nuit.

### Neutral
- **Papier** (`papier`, `--bg`) : le fond de tout, y compris sous la barre latérale, les menus, les champs et les boutons à filet. Pas de gris de surface. C'est aussi la couleur des barres du navigateur (`theme-color`).
- **Gris crayon** (`gris-crayon`, `--muted`) : le secondaire. Statut d'enregistrement, compteur de mots, dates, étiquettes de groupe, libellés de choix, puces et numéros de liste, citations, texte barré et tâches faites, titre de niveau 6, texte d'attente d'une note vide, icônes des menus et boutons discrets au repos. 5.3:1 sur papier.
- **Filet** (`filet`, `--rule`) : l'encre à 14 %. Bords du papier flottant, des champs, du code et des tableaux ; séparateurs ; trait des citations et des lignes horizontales.
- **Survol** (`survol`, `--hover`) : l'encre à 5 %. Fond d'un bouton discret ou d'une ligne survolée, de la note ouverte dans la barre latérale, de l'élément actif de la palette, des cellules sélectionnées, des blocs d'attente au chargement.
- **Voile** (`voile`, `--scrim`) : derrière la palette et le tiroir ouvert sur téléphone.

### La nuit
`--bg`, `--fg`, `--muted`, `--accent`, `--rule`, `--hover`, `--scrim` et `--shadow` basculent ; rien d'autre. Le thème suit celui du système jusqu'à ce qu'on tourne la molette jour et nuit ; le choix est posé sur `<html>` en `data-theme` avant le premier rendu.
- **Graphite** (`graphite-nuit`) : le papier de nuit, et les barres du navigateur.
- **Encre claire** (`encre-nuit`) : le texte et tous les aplats d'encre.
- **Crayon de nuit** (`crayon-nuit`) : même rôle que le gris crayon, 5.4:1 sur graphite.
- **Bleu de nuit** (`bleu-nuit`) : le bleu électrique éclairci, même rôle.
- **Filet, survol et voile de nuit** (`filet-nuit`, `survol-nuit`, `voile-nuit`) : l'encre claire à 16 % et 7 %, le noir à 55 %.

### Named Rules
**La règle du Feutre et du Surligneur.** Le bleu montre (lien, curseur, focus, champ en cours), le jaune surligne (sélection, mot trouvé). Aucune autre couleur, et jamais l'une d'elles en fond de surface, de bouton ou de barre.

**La règle de l'Encre pleine.** Le seul aplat de l'interface est l'encre : le bouton plein unique d'un formulaire, l'option choisie, la case cochée, le message en bas de page. Il n'y a pas de couleur d'erreur : un champ refusé prend un bord d'encre, et le message dit ce qui ne va pas.

**La règle de la Lumière éteinte.** La nuit ne change que des valeurs de jetons, jamais un composant ni une règle. Le surligneur et son encre sombre ne changent pas.

## Typography

**Body Font:** la police du système, comme Notion (`--font-sans`, `styles/globals.scss`) : San Francisco sur Mac et iPhone, Segoe UI sous Windows, Roboto sur Android ; rien à charger
**Note Fonts au choix:** Source Serif 4 (`--font-serif`, repli Georgia) et JetBrains Mono (`--font-mono`, repli ui-monospace), chargées seulement si choisies
**Mono:** JetBrains Mono pour le code dans la note

**Character:** La police de l'appareil porte toute l'interface : Notes se fond dans le système, comme Notion, au lieu d'y imposer une voix. La note, elle, appartient à celui qui écrit, qui choisit sa police et sa taille dans le menu Réglages.

### Hierarchy
- **Note** (400, `--note-size`, `--note-leading`) : le texte de la note. Taille M 1.0625rem sur téléphone, 1.125rem dès 600 px ; S 0.9375 / 1rem ; L 1.1875 / 1.25rem. Interligne 1.65 en police système, 1.7 en serif, 1.6 en mono. Ligatures coupées.
- **Titres de la note** (police du système quelle que soit la police choisie, interligne 1.25, `text-wrap: balance`) : niveau 1 à 1.75em, 700, -0.02em ; niveau 2 à 1.375em, 650, -0.015em ; niveau 3 à 1.125em, 650 ; niveaux 4 à 6 à 1em, 650, le 6 au gris crayon. Le gras de la note est à 650 aussi.
- **Code** (JetBrains Mono, 0.875em) : en ligne et en bloc ; bloc à interligne 1.55, sa langue en police système 0.75em au gris crayon dans le coin.
- **Tableaux** (0.9375em, interligne 1.45) : en-tête à 650.
- **Interface** (police du système 400, 1rem, 1.5) : le corps de la page, les champs de connexion.
- **Titre d'interface** (600, 1rem) : le nom « notes » de la barre latérale et de la page publique (-0.01em), le titre de la note dans sa barre.
- **Interface petit** (0.875rem) : presque toute l'interface : boutons, menus, lignes de la barre latérale, statut, compteur, avis, messages.
- **Meta** (0.75rem) : étiquettes de groupe (500), libellés de choix, compteurs, détails de la palette, erreurs de la bulle de lien.

### Named Rules
**La règle des Deux Voix.** La note parle dans la police et la taille choisies par le lecteur ; l'interface parle toujours dans la police du système, à 0.875rem le plus souvent. Les titres de la note y restent aussi, même dans une note en serif ou en mono.

**La règle de la Mesure.** La colonne de la note fait 32em dans les polices proportionnelles (environ 68 lettres), 72ch en mono. Ce qui se pose au-dessus de la note (avis, conflit, corbeille) prend la même largeur.

**La règle des Chiffres.** Compteurs, numéros de liste et nombres de la barre latérale en chiffres tabulaires, jamais en police mono.

## Layout

Mobile d'abord, deux seuils : `md` à 600 px (taille de la note, marge haute) et `lg` à 1024 px (la barre latérale). Rythme d'espacement sur une échelle de 0.25rem (`space-1` à `space-12`).

- **Ordinateur, connecté :** une grille à deux colonnes, la barre latérale (17rem, collante, pleine hauteur, séparée par un filet) et la note. La barre latérale se replie (colonne à 0), état retenu par le navigateur et posé avant le premier rendu.
- **Téléphone et tablette :** la barre latérale devient un tiroir (min(20rem, 86vw)) qui glisse de la gauche sur un voile.
- **La barre au-dessus de la note** fait 3rem, collante, sur papier, sans filet ; elle respecte les zones sûres (`safe-area-inset`).
- **La note :** colonne centrée de largeur `--note-measure`, marges latérales de 1rem au moins ; marge haute de 1.5rem sur téléphone, 10vh (connecté) ou 14vh (page publique) dès 600 px ; 40dvh d'air sous le texte pour ne jamais écrire en bas de l'écran.
- **Rythme de la note :** l'espace vient d'au-dessus : 0.75em entre blocs, 1.6em avant un titre 1 à 3, 1.2em avant un titre 4 à 6, 0.5em après un titre.
- **Le clavier d'un téléphone** rétrécit la page au lieu de couvrir la note (`interactive-widget: resizes-content`).

### Named Rules
**La règle de la Page seule.** Sur ordinateur, à la première lettre tapée dans la note, les barres s'effacent (opacité 0 en 400 ms) ; elles reviennent au survol, au focus, ou quand la souris bouge de plus de 8 px. Jamais sur un écran tactile.

**La règle du Pouce.** Sur un écran tactile, toute commande fait au moins 44 px (`coarse`) ; les boutons carrés aussi en largeur.

## Elevation & Depth

Plat au repos : la page, la barre latérale, les barres et les avis n'ont pas d'ombre, seulement des filets. Une seule ombre, `--shadow`, pour ce qui flotte au-dessus de la page.

### Shadow Vocabulary
- **Papier flottant** (`box-shadow: 0 1px 2px rgb(0 0 0 / 0.04), 0 12px 32px rgb(0 0 0 / 0.1)` ; la nuit `0 1px 2px rgb(0 0 0 / 0.3), 0 12px 32px rgb(0 0 0 / 0.55)`) : menus, palette de recherche, bulle de lien, message en bas de page, tiroir ouvert sur téléphone.

### Named Rules
**La règle du Papier flottant.** Ce qui flotte est une feuille de papier : fond papier, filet, rayon de 2 px, l'ombre unique. Rien d'autre ne porte d'ombre.

## Shapes

Un seul rayon, 2 px, sur tout ce qui a un bord : boutons, champs, menus, lignes survolées, code, cases de tâche, images, blocs d'attente. Les bords sont des filets de 1 px ; l'encre pleine (1px d'encre) ne borde que le bouton à filet et l'avis au-dessus de la note. La citation se marque d'un trait de 2 px à gauche. La case de tâche est un carré de 1.05em à bord de 1.5 px au gris crayon, remplie d'encre une fois cochée, avec sa coche tracée en papier.

Les icônes sont dessinées pour le site sur une grille de 24, d'un seul trait de 1.5 px aux bouts arrondis, en ligne dans le texte, à la taille et à la couleur du texte (1.125rem dans les boutons et les menus).

## Components

### Buttons
Trois boutons, et rien d'autre.
- **Shape:** rayon de 2 px ; contenu centré, écart de 0.5rem entre icône et texte.
- **Discret** (`button-quiet`) : rien au repos, gris crayon ; au survol, fond survol et encre. Pour les icônes et les petites actions des barres. 2rem de côté (2.25rem pour les boutons de barre), désactivé à 40 % d'opacité.
- **À filet** (`button-ruled`) : papier, filet d'encre de 1 px, texte à 500. Pour les actions qu'on demande : choix d'un avis, vider la corbeille, réessayer. Au survol, fond survol ; désactivé à 50 %.
- **Plein** (`button-solid`) : le bouton à filet rempli d'encre, texte papier ; au survol, 85 % d'opacité. Un seul par formulaire (se connecter, reprendre la note du navigateur).
- **Demander deux fois :** une action sans retour (supprimer, vider la corbeille) demande une seconde fois à sa place, sans fenêtre : le bouton passe en `data-asking`, son texte change et prend du gras (le bouton à filet de la corbeille se remplit d'encre) ; quitter le bouton annule.

### Inputs / Fields
- **Style:** papier, filet de 1 px, rayon de 2 px ; 2.75rem de haut à la connexion, plus serrés dans la bulle de lien et au renommage.
- **Focus:** le bord passe au bleu électrique.
- **Error:** le bord passe à l'encre, et un message en clair (au gris crayon dans la bulle de lien).

### Menus et sélecteurs
- **Menu** (`menu`) : papier flottant, 15rem au moins, s'ouvre en glissant de 4 px en 140 ms. Lignes de 2.25rem, icône au gris crayon, fond survol au survol ; séparateurs en filet.
- **Sélecteur segmenté** (Réglages : police, taille) : options côte à côte dans un filet, séparées par des filets ; l'option choisie est remplie d'encre, texte papier à 600 ; les autres au gris crayon.

### La molette jour et nuit
Le bouton d'ondes.dev (sa molette façon radio Braun), seule pièce de sa mise en scène reprise, choisie par Alexis le 2026-12-09 ; il remplace le réglage « Thème » du menu. Le même dessin, sans ses mots et plus petit : 1.875rem au lieu de 52 px, ses traits les plus fins un peu épaissis pour rester visibles. En haut à droite de chaque barre, avant le menu ⋯. Deux crans, jour à midi et nuit à 3 h, sur une course au gris crayon ; la molette à l'encre, striée de 24 crans, son aiguille couleur papier. Un quart de tour, amorti en 0.45 s ; au survol, elle cède de 10°. La page s'assombrit en un fondu de 0.5 s, la molette tournant devant (View Transitions) ; rien ne bouge avec `prefers-reduced-motion`. Le thème suit le système jusqu'au premier tour.

### Navigation
- **Barre latérale :** tête de 3rem avec « notes » et ses boutons, arbre défilant, pied séparé d'un filet (la corbeille). Dossiers et notes en lignes de 2.25rem à 0.875rem, indentées de 0.875rem par niveau ; la note ouverte a le fond survol et le gras 600 ; une note sans titre en italique au gris crayon ; le menu d'une ligne n'apparaît qu'au survol ou au focus.
- **Barre de la note :** bouton de barre latérale, titre au gris crayon (le titre de la note en encre à 600), la molette jour et nuit, statut et actions à droite.
- **Palette de recherche :** papier flottant de 36rem au plus, posée à 10vh du haut sur un voile ; champ de 3.25rem séparé d'un filet ; résultat actif au fond survol, mots trouvés au surligneur.

### Message en bas de page
- **Toast** (`toast`) : l'encre inversée, centré en bas au-dessus de la zone sûre, ombre du papier flottant, monte de 8 px en 200 ms. Son action est un bouton à filet de la couleur du texte.

### Avis au-dessus de la note
Conflit entre deux appareils, note dans la corbeille : un cadre d'encre de 1 px, de la largeur de la colonne de la note, avec ses choix en boutons à filet.

### L'éditeur
Liens bleus soulignés à 1 px (décalage 0.2em) ; code et tableaux bordés de filets ; citations au gris crayon derrière un trait de 2 px ; texte d'attente de la note vide au gris crayon (« Écrivez, ou collez du Markdown. ») ; curseur bleu. La bulle de lien est un papier flottant : l'adresse en bleu, ses boutons discrets à l'encre.

Une image hébergée ailleurs n'est pas chargée (confidentialité) : elle se montre en étiquette au bord pointillé gris crayon, « Image : … », comme ce qui n'est pas encore là chez ondes.dev ; au survol, le trait devient plein et le texte à l'encre.

### Sécurité et appareils
Une liste entre filets de 1 px : l'appareil à l'encre, ses dates au gris crayon en chiffres tabulaires, un bouton à filet par ligne, qui demande une seconde fois sur place et s'emplit d'encre. L'appareil courant porte « cet appareil » au surligneur, l'encre dessous : ce que l'on doit retrouver d'un coup d'œil. Sous « Protections », les faits restent au gris crayon ; un seul passe à l'encre, quand il demande d'agir (codes faux avec le bon mot de passe : le changer). Pas de rouge, comme partout.

## Do's and Don'ts

### Do:
- **Do** tirer chaque couleur d'un jeton de `styles/globals.scss` (`--bg`, `--fg`, `--muted`, `--accent`, `--highlight`, `--rule`, `--hover`, `--scrim`, `--shadow`), pour que la nuit suive.
- **Do** prendre les mesures dans `styles/_tokens.scss` et les boutons dans `styles/_mixins.scss` (`quiet-button`, `ruled-button`, `solid-button`, `paper`, `coarse`).
- **Do** rendre à toute commande tactile ses 44 px : quand on réduit la hauteur d'un bouton après son mixin, inclure `coarse` à nouveau.
- **Do** garder l'anneau de focus au clavier seulement (2 px de bleu, décalé de 2 px, sous `[data-keyboard]`).
- **Do** laisser `prefers-reduced-motion` couper toutes les animations ; les mouvements ont la courbe `cubic-bezier(0.16, 1, 0.3, 1)` et durent de 140 à 400 ms.

### Don't:
- **Don't** reprendre la mise en scène d'ondes.dev : ni étiquette Dymo, ni quadrillage, ni police feutre (famille Ondes, sobre, choisie le 2026-12-08). Sa molette jour et nuit est la seule exception (2026-12-09).
- **Don't** mettre de la couleur en surface : pas de fond bleu ou jaune, pas de gris de surface, pas de couleur d'erreur.
- **Don't** ajouter une ombre à ce qui ne flotte pas, ni un second rayon.
- **Don't** imposer la police de la note à l'interface, ni celle de l'interface à la note.
- **Don't** ouvrir une fenêtre de confirmation : une action sans retour demande deux fois, à sa place.
