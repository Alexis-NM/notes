---
name: Notes
description: La page blanche de la famille Ondes : les jetons d'ondes.dev, son étiquette, son feutre et ses filets noirs, pour écrire vite.
colors:
  papier: "#ffffff"
  encre: "#0a0a0a"
  gris-crayon: "#6b6b6b"
  bleu-electrique: "#201aff"
  jaune-fluo: "#e8ff00"
  orange-balise: "#ff5b14"
  filet: "rgb(10 10 10 / 0.14)"
  survol: "rgb(10 10 10 / 0.05)"
  carreaux: "rgb(10 10 10 / 0.15)"
  voile: "rgb(10 10 10 / 0.28)"
  graphite-nuit: "#161616"
  encre-nuit: "#ebebeb"
  crayon-nuit: "#8c8c8c"
  bleu-nuit: "#807cff"
  filet-nuit: "rgb(235 235 235 / 0.16)"
  survol-nuit: "rgb(235 235 235 / 0.07)"
  carreaux-nuit: "rgb(255 255 255 / 0.15)"
  voile-nuit: "rgb(0 0 0 / 0.55)"
  ruban: "#0a0a0a"
  lettre: "#ffffff"
  ruban-nuit: "#000000"
  lettre-nuit: "#f4f4f4"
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
    fontSize: "2.25em"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.025em"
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
    fontFamily: "Archivo, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  interface-titre:
    fontFamily: "Archivo, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  interface-petit:
    fontFamily: "Archivo, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  meta:
    fontFamily: "Archivo, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
  etiquette:
    fontFamily: "Impact Label Reversed, Archivo, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "0.02em"
  feutre:
    fontFamily: "Permanent Marker, Archivo, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.2
  feutre-titre:
    fontFamily: "Permanent Marker, Archivo, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 400
    lineHeight: 1.2
rounded:
  radius: "0px"
  ruban: "2px"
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
    backgroundColor: "transparent"
    textColor: "{colors.bleu-electrique}"
  button-ruled:
    backgroundColor: "{colors.papier}"
    textColor: "{colors.encre}"
    typography: "{typography.interface-petit}"
    rounded: "{rounded.radius}"
    padding: "0 1rem"
    height: "2.25rem"
  button-ruled-hover:
    backgroundColor: "{colors.encre}"
    textColor: "{colors.papier}"
  button-solid:
    backgroundColor: "{colors.encre}"
    textColor: "{colors.papier}"
    typography: "{typography.interface-petit}"
    rounded: "{rounded.radius}"
    padding: "0 1rem"
    height: "2.25rem"
  button-solid-hover:
    backgroundColor: "{colors.papier}"
    textColor: "{colors.encre}"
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
    backgroundColor: "transparent"
    padding: "0 0.75rem 0 1.5rem"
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
  etiquette:
    backgroundColor: "{colors.ruban}"
    textColor: "{colors.lettre}"
    typography: "{typography.etiquette}"
    rounded: "{rounded.ruban}"
    padding: "0.22em 0.5em 0.16em"
---

# Design System: Notes

## Overview

**Creative North Star: « La Page blanche d'Ondes »**

Notes est un outil de la famille Ondes. D'abord sobre (choix d'Alexis du 2026-12-08), il a pris davantage d'ondes.dev le 2026-12-14, choix d'Alexis : son nom imprimé au ruban d'étiqueteuse, l'interface en Archivo, les intitulés et les indications au feutre, des filets noirs et des angles droits. Il garde ses jetons (papier blanc, encre noire, gris crayon, bleu électrique, surligneur jaune) et la molette jour et nuit d'ondes.dev ; la note, elle, reste dans la police du système (choix du 2026-12-09), ou dans celle que le lecteur choisit. Le 2026-12-31, il prend aussi l'orange, la flèche et les petits carreaux d'ondes.dev, chacun avec son sens et une utilité (demandé par Alexis) ; les fiches et les intercalaires restent là-bas. Ce qui reste est une feuille de papier étiquetée, et de quoi écrire dessus.

C'est un outil qu'on fait fonctionner, pas un lieu qu'on visite. La note occupe l'écran, centrée sur une colonne de lecture ; tout le reste (la barre au-dessus de la note, la barre latérale, les menus) se tait jusqu'à ce qu'on en ait besoin. Sur ordinateur, dès qu'on tape dans la note, les barres s'effacent et la page reste seule ; un geste de la souris les ramène. Sur un écran tactile elles restent, rien ne pourrait les rappeler.

La nuit, c'est la même feuille lumière éteinte : le papier devient graphite, l'encre claire, le bleu s'éclaircit ; le surligneur ne change pas, et son encre reste sombre. Le jour est la référence.

**Key Characteristics:**
- Papier blanc, encre noire ; des filets noirs de 1 px pour ce qui tient la page (barre latérale, papier flottant, champs, boutons à filet), à l'encre légère dans les listes et dans la note ; des angles droits partout, sauf le ruban de l'étiquette (2 px).
- La couleur ne sert qu'à montrer (bleu), à surligner (jaune) et à dire ce qui est en cours (orange, toujours un trait) ; jamais une surface.
- Les petits carreaux disent « ici, quelque chose se pose » : une place à remplir, ou une citation.
- Pas de gris au survol : un tiret orange pousse le nom, une icône passe au bleu.
- Le seul aplat est l'encre : bouton plein, option choisie, ruban de l'étiquette, message en bas de page ; une tâche faite se coche d'un trait de feutre bleu.
- Le texte de la note est au choix du lecteur (police du système, Source Serif 4 ou JetBrains Mono, trois tailles) ; l'interface parle Archivo, le nom de l'outil est au ruban, les intitulés et les indications au feutre.
- Plat au repos ; seule l'ombre du papier qui flotte (menus, palette, bulle de lien, message, tiroir ouvert).
- L'icône : le « n » de notes à l'encre, passé au surligneur jaune, sur une feuille blanche (choisie par Alexis le 2026-12-14, à la place de la feuille sur l'encre) ; dessinée pour l'app, sans police (`scripts/generate-icons.ts`).

## Colors

Un monochrome papier-encre et trois couleurs d'ondes.dev, chacune avec un seul sens ; la nuit, les mêmes rôles sur graphite.

### Primary
- **Encre** (`encre`, `--fg`) : le texte, le bouton plein, l'option choisie d'un sélecteur, le fond du message en bas de page ; les filets qui tiennent la page (barre latérale et son pied, papier flottant, champs, sélecteur segmenté, bandeau du brouillon, cases de tâche), le cadre d'un avis au-dessus de la note, et 2 px pour un champ refusé.
- **Ruban et lettres** (`ruban`, `lettre`, `--tape`, `--tape-ink`) : l'étiquette du nom, un ruban noir à lettres blanches, de jour comme de nuit.

### Secondary
- **Bleu électrique** (`bleu-electrique`, `--accent`) : ce qui montre. Les liens dans la note et l'adresse de la bulle de lien, le curseur de saisie (`caret-color`) et le curseur entre deux blocs, l'anneau de focus au clavier, le bord d'un champ en cours de saisie ou d'un nom en cours de renommage, les indications au feutre de la barre latérale, la coche des tâches faites et le trait qui les barre, l'icône d'un bouton discret sous la souris.
- **Orange balise** (`orange-balise`, `--orange`) : ce qui est en cours, comme sur ondes.dev, et toujours un trait (3.1:1 sur papier : assez pour un dessin, pas pour un texte). La flèche de la note ouverte dans la barre latérale, le tiret de la ligne pointée dans une liste, le trait où une ligne tenue va tomber.

### Tertiary
- **Jaune fluo** (`jaune-fluo`, `--highlight`) : le surligneur. La sélection de texte, le texte surligné dans la note (`==texte==`, un peu plus large que les mots, coupé net en fin de ligne), les mots trouvés dans les résultats de la recherche, le trait passé sur le « n » de l'icône et sous l'intitulé « notes » de la barre latérale (demandé par Alexis le 2026-12-31). Toujours sous une encre sombre (`--highlight-ink`, l'encre), de jour comme de nuit.

### Neutral
- **Papier** (`papier`, `--bg`) : le fond de tout, y compris sous la barre latérale, les menus, les champs et les boutons à filet. Pas de gris de surface. C'est aussi la couleur des barres du navigateur et, sur un téléphone, de la bande autour de l'encoche (`theme-color`, `lib/bars.ts`) : celle de la page à tout moment, quel que soit le thème du système ; elle fond avec elle au tour de la molette, et s'assombrit comme elle sous le voile d'une palette.
- **Gris crayon** (`gris-crayon`, `--muted`) : le secondaire. L'icône d'enregistrement, dates, libellés de choix, la corbeille vide au feutre, puces et numéros de liste, citations, texte barré et tâches faites, titre de niveau 6, texte d'attente d'une note vide, icônes des menus et boutons discrets au repos. 5.3:1 sur papier.
- **Filet** (`filet`, `--rule`) : l'encre à 14 %. Ce qui sépare sans tenir : séparateurs des menus et des listes (corbeille, appareils), bords du code et des tableaux, trait des citations et des lignes horizontales de la note.
- **Survol** (`survol`, `--hover`) : l'encre à 5 %. Les blocs d'attente au chargement et les cellules sélectionnées d'un tableau. Plus jamais sous la souris (« bof », Alexis, le 2026-12-31).
- **Carreaux** (`carreaux`, `--grid`) : l'encre à 15 %, en filets de 1 px. Le papier quadrillé : voir la règle des Carreaux.
- **Voile** (`voile`, `--scrim`) : derrière la palette et le tiroir ouvert sur téléphone.

### La nuit
`--bg`, `--fg`, `--muted`, `--accent`, `--grid`, `--rule`, `--hover`, `--scrim`, `--shadow`, `--tape` et `--tape-ink` basculent ; rien d'autre. La nuit est pour les écrans : un PDF est toujours de jour. Le thème suit celui du système jusqu'à ce qu'on tourne la molette jour et nuit ; le choix est posé sur `<html>` en `data-theme` avant le premier rendu.
- **Graphite** (`graphite-nuit`) : le papier de nuit, et les barres du navigateur.
- **Encre claire** (`encre-nuit`) : le texte et tous les aplats d'encre.
- **Crayon de nuit** (`crayon-nuit`) : même rôle que le gris crayon, 5.4:1 sur graphite.
- **Bleu de nuit** (`bleu-nuit`) : le bleu électrique éclairci, même rôle.
- **Filet, survol et voile de nuit** (`filet-nuit`, `survol-nuit`, `voile-nuit`) : l'encre claire à 16 % et 7 %, le noir à 55 %.
- **Ruban et lettres de nuit** (`ruban-nuit`, `lettre-nuit`) : le noir pur et le blanc cassé ; l'étiquette ne devient jamais un rectangle clair.

### Named Rules
**La règle des Trois Feutres.** Le bleu montre (lien, curseur, focus, champ en cours), le jaune surligne (sélection, mot trouvé, intitulé « notes »), l'orange dit ce qui est en cours (note ouverte, ligne pointée, ligne tenue), et n'écrit jamais un mot. Aucune autre couleur, et jamais l'une d'elles en fond de surface, de bouton ou de barre.

**La règle des Carreaux.** Les petits carreaux seulement là où quelque chose se pose, ou va se poser, comme sur ondes.dev : la place laissée par une ligne qu'on tient, une colonne ou un dossier encore vides, la ligne ou la colonne qu'un tableau peut recevoir, le dossier où une note va tomber ; et une citation, pièce rapportée d'ailleurs. Une place à remplir a un bord pointillé au crayon. Jamais en décor, jamais sous un petit texte gris : un mot posé dessus garde son papier.

**La règle du Tiret.** Dans toute liste (barre latérale, menus, « / », emojis, recherche), ce que pointe la souris ou le clavier reçoit un tiret orange qui se trace en 180 ms et pousse son nom ; la note ouverte, une flèche. Jamais un fond.

**La règle de l'Encre pleine.** Le seul aplat de l'interface est l'encre : le bouton plein unique d'un formulaire, l'option choisie, le message en bas de page, le ruban de l'étiquette, et le bouton à filet sous la main. Il n'y a pas de couleur d'erreur : un champ refusé prend 2 px d'encre, et le message dit ce qui ne va pas.

**La règle de la Lumière éteinte.** La nuit ne change que des valeurs de jetons, jamais un composant ni une règle. Le surligneur et son encre sombre ne changent pas.

## Typography

**Interface Font:** Archivo (`--font-ui`), la police d'ondes.dev, variable en graisse, servie par le site (`app/fonts`), repli Helvetica Neue, Arial
**Label Font:** Impact Label Reversed (`--font-tape`), réduite aux capitales latines (21 Ko), pour le nom de l'outil seulement
**Hand Font:** Permanent Marker (`--font-permanent-marker`), chargée dans l'espace privé seulement (`app/notes/layout.tsx`)
**Note Font:** la police du système (`--font-sans`) : San Francisco sur Mac et iPhone, Segoe UI sous Windows, Roboto sur Android ; rien à charger. Au choix, Source Serif 4 (`--font-serif`, repli Georgia) et JetBrains Mono (`--font-mono`, repli ui-monospace), chargées seulement si choisies
**Mono:** JetBrains Mono pour le code dans la note

**Character:** Archivo porte l'interface, comme tout ondes.dev ; l'étiquette nomme l'outil ; le feutre écrit à la main ce qui guide. La note, elle, appartient à celui qui écrit, qui choisit sa police et sa taille dans le menu Réglages.

### Hierarchy
- **Note** (400, `--note-size`, `--note-leading`) : le texte de la note. Taille M 1.0625rem sur téléphone, 1.125rem dès 600 px ; S 1rem partout (sous 16 px, Safari agrandit la page dès qu'on écrit) ; L 1.1875 / 1.25rem. Interligne 1.65 en police système, 1.7 en serif, 1.6 en mono. Ligatures coupées.
- **Titres de la note** (police du système quelle que soit la police choisie, interligne 1.25, `text-wrap: balance`) : niveau 1 à 2.25em (2em sur téléphone), 700, -0.025em, interligne 1.15, le titre de la note (agrandi à la demande d'Alexis le 2026-12-14) ; niveau 2 à 1.375em, 650, -0.015em ; niveau 3 à 1.125em, 650 ; niveaux 4 à 6 à 1em, 650, le 6 au gris crayon. Le gras de la note est à 650 aussi.
- **Code** (JetBrains Mono, 0.875em) : en ligne et en bloc ; bloc à interligne 1.55, sa langue en Archivo 0.75em au gris crayon dans le coin.
- **Tableaux** (0.9375em, interligne 1.45) : en-tête à 650.
- **Interface** (Archivo 400, 1rem, 1.5) : le corps de la page, les champs de connexion.
- **Titre d'interface** (Archivo 600, 1rem) : le titre de la page dans sa barre (Corbeille, Sécurité), le chemin de la note.
- **Étiquette** (Impact Label 400, 0.9375rem, capitales, +0.02em, interligne 1.2, ruban de 2 px, marges 0.22em 0.5em 0.16em) : « NOTES » en tête de la barre latérale (1.1875rem sur ordinateur) et de la page publique (suivie de « .ondes.dev » au gris crayon dès 600 px), à 1.375rem à la connexion.
- **Feutre** (Permanent Marker 400, interligne 1.2, en minuscules dans le texte) : les intitulés « dossiers » et « notes » à 1rem à l'encre (1.25rem sur ordinateur), « dans cette note » à 1.125rem, les titres de la page Sécurité à 1.375rem, les indications de la barre latérale au feutre bleu à 0.9375rem, « La corbeille est vide. » au gris crayon à 1.125rem.
- **Interface petit** (0.875rem) : presque toute l'interface : boutons, menus, lignes de la barre latérale (0.9375rem sur ordinateur), avis, messages.
- **Meta** (Archivo, 0.75rem) : libellés de choix, compteurs, détails de la palette, erreurs de la bulle de lien.

### Named Rules
**La règle des Deux Voix.** La note parle dans la police et la taille choisies par le lecteur ; l'interface parle toujours Archivo, à 0.875rem le plus souvent. Les titres de la note sont à la note : en police du système, même dans une note en serif ou en mono, jamais en Archivo.

**La règle du Nom.** L'étiquette ne porte que le nom de l'outil, sur une ligne ; jamais une phrase, un bouton ou un intitulé, comme sur ondes.dev.

**La règle du Feutre.** Le feutre écrit ce qui guide ou ce qui n'est pas encore là : intitulés, indications, corbeille vide. Jamais un bouton, une ligne de la barre latérale, une donnée ni un message.

**La règle de la Mesure.** La colonne de la note fait 32em dans les polices proportionnelles (environ 68 lettres), 72ch en mono ; sur ordinateur (dès `lg`), 40em (environ 85 lettres) et 85ch, la colonne d'avant étant trop étroite (Alexis, le 2026-12-14). Ce qui se pose au-dessus de la note (avis, conflit, corbeille) prend la même largeur.

**La règle des Chiffres.** Compteurs, numéros de liste et nombres de la barre latérale en chiffres tabulaires, jamais en police mono.

## Layout

Mobile d'abord, deux seuils : `md` à 600 px (taille de la note, marge haute) et `lg` à 1024 px (la barre latérale). Rythme d'espacement sur une échelle de 0.25rem (`space-1` à `space-12`).

- **Ordinateur, connecté :** une grille à deux colonnes, la barre latérale (17rem, collante, pleine hauteur, séparée par un filet noir) et la note. La barre latérale se replie (colonne à 0), état retenu par le navigateur et posé avant le premier rendu.
- **Téléphone et tablette :** la barre latérale devient un tiroir (min(20rem, 86vw)) qui glisse de la gauche sur un voile.
- **La barre au-dessus de la note** fait 3rem, collante, sur papier, sans filet ; elle respecte les zones sûres (`safe-area-inset`).
- **La note :** colonne centrée de largeur `--note-measure`, marges latérales de 1rem au moins ; marge haute de 1.5rem sur téléphone, 10vh (connecté) ou 14vh (page publique) dès 600 px ; 40dvh d'air sous le texte pour ne jamais écrire en bas de l'écran.
- **Rythme de la note :** l'espace vient d'au-dessus : 0.75em entre blocs, 1.6em avant un titre 2 ou 3 et 1.25em (de sa taille) avant un titre 1, 1.2em avant un titre 4 à 6, 0.5em après un titre.
- **Le clavier d'un téléphone** rétrécit la page au lieu de couvrir la note (`interactive-widget: resizes-content`). Safari l'ignore avant la version 27.3 : la page reçoit alors, à sa fin, la hauteur du clavier (`--keyboard`). Un seul mouvement à son ouverture, celui de Safari, qui glisse la page pour montrer la ligne qu'on écrit ; l'app ne s'en mêle que si cette ligne reste cachée (`components/editor/caret.ts`).
- **Ce qui flotte** (menus, listes, palette, message) se pose une fois, dans ce que le clavier laissera une fois entier, ses deux barres comprises, et n'en bouge plus tant qu'on le voit en entier : ni quand l'iPhone annonce son clavier en plusieurs fois, ni quand la note s'enregistre (`components/place.ts`).
- **Le doigt** tombe à côté : le texte prend le curseur jusque dans ses marges de 1rem, et un intitulé qu'on touche répond à 0.75rem autour de lui.
- **Côte à côte :** les colonnes d'une note se partagent sa largeur, à 2em d'écart ; l'une sous l'autre sous 600 px.
- **Sur papier** (« Exporter en PDF ») : la note seule, telle qu'elle se lit de jour, sur A4, marges de 18 mm, pages numérotées au pied, sans adresse ni date. Texte de 11 pt (10 et 12.5 pour les tailles S et L), dans les polices que tout lecteur de PDF possède : Helvetica, Times ou Courier selon la police choisie. Les surlignages, les coches et les carreaux gardent leur couleur ; un titre reste avec ce qu'il ouvre, une ligne n'est jamais coupée ni laissée seule, un tableau répète ses intitulés d'une page à l'autre.
- **Téléphone en paysage** (peu de hauteur, écran tactile, `landscape-phone`) : la barre défile avec la page au lieu de rester en haut, à 2.75rem, et l'air au-dessus de la note se réduit à 0.5rem : la note garde la hauteur, que le clavier partage encore. Choisi par Alexis le 2026-12-14 plutôt que de bloquer le portrait, que l'iPhone ne permet pas à une app web (Safari ignore le manifeste, et le verrou par script exige un plein écran qu'il n'offre pas).

### Named Rules
**La règle de la Page seule.** Sur ordinateur, à la première lettre tapée dans la note, les barres s'effacent (opacité 0 en 400 ms) ; elles reviennent au survol, au focus, ou quand la souris bouge de plus de 8 px. Jamais sur un écran tactile.

**La règle du Pouce.** Sur un écran tactile, toute commande fait au moins 44 px (`coarse`) ; les boutons carrés aussi en largeur.

## Elevation & Depth

Plat au repos : la page, la barre latérale, les barres et les avis n'ont pas d'ombre, seulement des filets. Une seule ombre, `--shadow`, l'ombre « soulevée » d'ondes.dev, pour ce qui flotte au-dessus de la page.

### Shadow Vocabulary
- **Papier flottant** (`box-shadow: 0 18px 26px -18px rgb(10 10 10 / 0.6)` ; la nuit `0 18px 28px -16px rgb(0 0 0 / 0.95)`) : menus, palette de recherche, bulle de lien, liste des emojis, message en bas de page, tiroir ouvert sur téléphone. Une ombre basse et étroite sous un filet noir, jamais un décalage dur.

### Named Rules
**La règle du Papier flottant.** Ce qui flotte est une feuille de papier : fond papier, filet noir, angles droits, l'ombre unique. Rien d'autre ne porte d'ombre.

## Shapes

Des angles droits sur tout ce qui a un bord, comme sur ondes.dev : boutons, champs, menus, lignes survolées, code, cases de tâche, images, blocs d'attente ; seul le ruban de l'étiquette garde ses 2 px. Les bords qui tiennent la page sont des filets noirs de 1 px (barre latérale et son pied, papier flottant, champs, sélecteur segmenté, boutons à filet, avis au-dessus de la note, bandeau du brouillon) ; dans les listes et dans la note, l'encre légère. La citation se pose sur des petits carreaux, texte à l'encre : deux carreaux par ligne, au pixel près (`--square`, 13 à 17 px selon la taille du texte), des carreaux entiers autour (demandé par Alexis le 2026-12-31). La case de tâche est un carré de 1.05em bordé de 1.5 px d'encre, comme les étapes d'ondes.dev, centré sur la première ligne de la tâche ; faite, une grande coche de feutre bleu épais, un peu courbe comme tracée à la main, plus grande que la case (1.5em pour 1.05em) et centrée sur elle, qui en sort en haut à droite (demandé par Alexis le 2026-12-14), dessinée en 320 ms quand on la coche ; au survol, elle s'esquisse à 25 %. Le texte d'une tâche faite passe au gris crayon, barré d'un trait de feutre bleu épais (0.3em, le bleu à 70 %), comme d'un gros marqueur. Ce qui la coche déborde dans la marge et l'espace qui la suit, jamais sur le texte ; cocher laisse le curseur (et le clavier du téléphone) dans le texte. Une tâche faite barre sa ligne, pas les sous-tâches.

Les icônes sont dessinées pour le site sur une grille de 24, d'un seul trait de 1.5 px aux bouts arrondis, en ligne dans le texte, à la taille et à la couleur du texte (1.125rem dans les boutons et les menus).

## Components

### Buttons
Trois boutons, et rien d'autre.
- **Shape:** angles droits ; contenu centré, écart de 0.5rem entre icône et texte.
- **Discret** (`button-quiet`) : rien au repos, gris crayon ; au survol, il passe au bleu, comme les liens d'ondes.dev. Pour les icônes et les petites actions des barres. 2rem de côté (2.25rem pour les boutons de barre, leurs icônes à 1.375rem dans la barre latérale), désactivé à 40 % d'opacité.
- **À filet** (`button-ruled`) : papier, filet d'encre de 1 px, texte à 500. Pour les actions qu'on demande : choix d'un avis, vider la corbeille, réessayer. Au survol, il s'emplit d'encre, texte papier, en 0.18 s, comme les boutons clairs d'ondes.dev ; il s'enfonce d'1 px à l'appui ; désactivé à 50 %.
- **Plein** (`button-solid`) : le bouton à filet rempli d'encre, texte papier ; au survol, il s'inverse en papier, texte d'encre. Un seul par formulaire (se connecter, reprendre la note du navigateur).
- **Annuler plutôt que confirmer** (demandé par Alexis le 2026-12-31, « trop de double validations ») : supprimer une note, un dossier avec tout ce qu'il contient, une ligne, un tableau, ou vider la corbeille se fait d'un clic, et un message en bas de page le défait pendant 8 s. Dans la barre latérale, l'icône de la corbeille est sur la ligne survolée. Seule la page Sécurité, où déconnecter un appareil ne se défait pas, demande encore deux fois, à sa place (`data-asking`).

### Inputs / Fields
- **Style:** papier, filet noir de 1 px, angles droits ; 2.75rem de haut à la connexion, plus serrés dans la bulle de lien et au renommage.
- **Focus:** le bord passe au bleu électrique.
- **Error:** le bord passe à 2 px d'encre, et un message en clair (au gris crayon dans la bulle de lien).

### Menus et sélecteurs
- **Menu** (`menu`) : papier flottant, 15rem au moins, s'ouvre en glissant de 4 px en 140 ms. Lignes de 2.25rem, icône au gris crayon, tiret orange sous la souris ou au clavier ; séparateurs en filet. Au doigt, rien n'est marqué tant que rien n'est choisi, et le clavier du téléphone reste ouvert.
- **Tout ce qui flotte** (menus, listes, bulle, barre de mise en forme, icônes, aperçus) suit une seule règle (`lib/place.ts`) : toujours entier dans ce qu'on voit, à 8 px des bords au moins ; dessous, ou dessus s'il n'y tient pas ; à côté quand il y a moins de 200 px des deux côtés (téléphone couché, clavier ouvert). Trop haut, il défile, coupé au milieu d'une ligne : on voit qu'il continue.
- **Sélecteur segmenté** (Réglages : police, taille) : options côte à côte dans un filet noir, séparées par des filets noirs ; l'option choisie est remplie d'encre, texte papier à 600 ; les autres au gris crayon.

### La molette jour et nuit
Le bouton d'ondes.dev (sa molette façon sélecteur de vieille radio), première pièce de sa mise en scène reprise, choisie par Alexis le 2026-12-09 ; il remplace le réglage « Thème » du menu. Le même dessin, sans ses mots et plus petit : 1.875rem au lieu de 52 px, ses traits les plus fins un peu épaissis pour rester visibles. Dans le coin en haut à droite de chaque barre, après le menu ⋯ : toujours à la même place, quoi que la page montre à côté (demandé par Alexis le 2026-12-14). Deux crans, jour à midi et nuit à 3 h, sur une course au gris crayon ; la molette à l'encre, striée de 24 crans, son aiguille couleur papier. Un quart de tour, amorti en 0.45 s ; au survol, elle cède de 10°. La page s'assombrit en un fondu de 0.5 s, la molette tournant devant (View Transitions) ; rien ne bouge avec `prefers-reduced-motion`. Le thème suit le système jusqu'au premier tour.

### Navigation
- **Barre latérale :** tête avec l'étiquette « NOTES » (un clic ouvre une note neuve, hors des dossiers) et ses boutons, arbre défilant, pied séparé d'un filet noir (la corbeille, une icône seule, et les réglages) ; un filet noir la sépare de la note. Intitulés « dossiers » et « notes » au feutre, le second passé au surligneur ; indications au feutre bleu. Dossiers et notes en lignes de 2.25rem, indentées de 1rem par niveau. Ce qu'un dossier ou une note contient pend à un pointillé au crayon, sous son chevron, jusqu'au dernier. La note ouverte est en gras, avec une flèche orange qui descend de ce pointillé et tourne vers elle ; quand elle est dans un dossier fermé, la flèche montre le dossier. Tout se ferme, même le dossier de la note ouverte ; un clic dans le vide, ou sur « dossiers », ferme tout. Une note sans titre en italique au gris crayon ; les actions d'une ligne (corbeille, menu) n'apparaissent qu'au survol ou au focus. Un dossier vide montre une place à remplir. Une ligne se glisse dans un dossier ou dans une note ; « Déplacer… » fait de même au clavier et au doigt. Une note dont le titre commence par un emoji le montre comme son icône, dans la colonne des chevrons des dossiers, son nom aligné sur les leurs ; sans emoji, rien.
- **D'une note à l'autre :** celle qu'on lit reste à l'écran jusqu'à ce que l'autre soit là, puis l'une remplace l'autre d'un coup, sans attente dessinée entre les deux. La flèche montre aussitôt la note demandée ; sur téléphone, le tiroir s'efface devant elle quand elle arrive. Passé une demi-seconde, il s'efface quand même et la page attend, à 35 % d'encre.
- **Barre de la note :** bouton de barre latérale, chemin de la note au gris crayon (ses dossiers, puis les notes qui la contiennent, qui s'ouvrent d'un clic), puis à droite les flèches annuler et rétablir, l'icône d'enregistrement et les actions, et la molette jour et nuit dans le coin. Les flèches arrivent en fondu avec la première modification (une page blanche reste blanche) ; celle qui n'a rien à faire s'estompe à 35 %. Les toucher laisse le curseur et le clavier d'un téléphone où ils sont (demandé par Alexis le 2027-01-02). Pas de compteur de mots (retiré le 2026-12-14).
- **Icône d'enregistrement :** un nuage dessiné comme les autres icônes, au gris crayon : vide tant que ce qui est tapé attend, coché quand le serveur l'a (la coche arrive en fondu de 240 ms, pour qu'une sauvegarde à chaque pause ne clignote pas), barré hors ligne, marqué d'un point d'exclamation en conflit ; rien pour une note pas encore touchée ou dans la corbeille (l'avis le dit). Ses mots (« Enregistré », « Hors ligne · gardé sur cet appareil »…) au survol et pour les lecteurs d'écran (demandé par Alexis le 2026-12-14, à la place du texte qui faisait bouger la barre).
- **Palette de recherche :** papier flottant de 36rem au plus, posée à 10vh du haut sur un voile ; champ de 3.25rem séparé d'un filet noir (2.75rem sur un téléphone couché, qui ne montre pas non plus la ligne du bas) ; résultat actif au tiret orange, mots trouvés au surligneur.

### Message en bas de page
- **Toast** (`toast`) : l'encre inversée, centré en bas au-dessus de la zone sûre, ou du clavier d'un téléphone, ombre du papier flottant, monte de 8 px en 200 ms. Son action est un bouton à filet de la couleur du texte, qui s'inverse en papier au survol.

### Avis au-dessus de la note
Conflit entre deux appareils, note dans la corbeille : un cadre d'encre de 1 px, de la largeur de la colonne de la note, avec ses choix en boutons à filet.

### L'éditeur
Liens bleus soulignés à 1 px (décalage 0.2em) ; code et tableaux bordés de filets légers ; citations sur petits carreaux ; texte d'attente de la note vide au gris crayon (« Écrivez, ou collez du Markdown. ») ; curseur bleu. La bulle de lien est un papier flottant d'une ligne : l'adresse en bleu, qui se raccourcit s'il le faut, ses boutons discrets à l'encre.

**Le menu « / »** (demandé par Alexis le 2026-12-14) : « / » au début d'une ligne ou après une espace ouvre la liste des blocs, comme celle des emojis (papier flottant de 17rem, ligne choisie au tiret orange, mêmes touches) : Texte, Titre 1 à 3, Liste à puces, numérotée, de tâches, Citation, Code, Séparateur, Tableau, 2 ou 3 colonnes, et dans l'espace privé Note à l'intérieur et Lien vers une note ; chacun avec son icône au gris crayon (son niveau pour un titre) et, à droite, le Markdown qui le tape, en mono au gris crayon, pour l'apprendre en passant. Les lettres qui suivent filtrent (sans accents, en français et en anglais). La ligne devient le bloc choisi (une ligne de liste en sort pour devenir un titre ou du code) ; un séparateur ou un tableau se pose à sa place si elle est vide, sinon après elle. Rien ne s'ouvre sur « 14/12 », une adresse ou dans un tableau.

**La barre de mise en forme** : sur du texte sélectionné, une fois la souris relâchée, un papier flottant au-dessus (dessous sur un écran tactile, sous le menu du téléphone) : Gras, Italique, Barré, Surligner (« ab » sur le jaune), Code, Lien, chacun rempli d'encre quand toute la sélection l'a ; Lien ouvre la bulle de lien. Taper un délimiteur sur une sélection la met en forme au lieu de la remplacer : `*` ou `_` en italique, un second en gras, `~` barré, `=` surligné, `` ` `` code. Le surligné (demandé par Alexis le 2026-12-14) s'écrit `==texte==` en Markdown, se tape ainsi, ou ⇧⌘H ; il enveloppe les autres marques.

**Le collage** : un bloc de texte préformaté (du code) arrive en bloc de code, ses lignes gardées ; un texte en Markdown arrive mis en forme, plutôt que par le HTML qui l'accompagne et ne le rend qu'en partie (les cases des tâches, par exemple) ; ce qui a été copié dans l'éditeur lui-même garde sa forme. `[ ] ` tapé sur des lignes qui se suivent fait une seule liste, et `## ` tapé dans une liste en sort pour faire un titre.

**Emojis** (demandé par Alexis le 2026-12-14) : « : » au début d'un mot puis deux lettres ouvrent sous le deux-points une liste de six emojis au plus, papier flottant de 17rem, une ligne de 2rem par emoji (l'emoji, son nom français) ; la ligne choisie au tiret orange. Les flèches choisissent, Entrée ou Tab met l'emoji à la place du mot, Échap ferme la liste jusqu'au prochain deux-points ; un clic ou un appui aussi, sans quitter le texte. Rien ne s'ouvre sur « 12:30 », une adresse ou « Note : ». Les noms et mots-clés sont ceux d'Unicode (CLDR), en français puis en anglais (`lib/emoji-data.ts`, refait par `bun run generate-emoji`), chargés au premier deux-points. Un emoji en tête de la première ligne de la note (titre ou paragraphe) est l'icône de la note : il reste à côté du titre, à sa taille (choisi par Alexis le 2026-12-14, plutôt qu'au-dessus), et un clic dessus le change. Il reste du texte, pour le Markdown, le curseur et l'annulation.

**L'icône de la note** (demandé par Alexis le 2026-12-14) : sans icône, « Ajouter une icône » (bouton discret, le sourire dessiné pour le site et 0.8125rem) apparaît au-dessus de la première ligne quand la souris la survole ; partout, un emoji tapé en tête du titre fait de même. Un clic sur l'icône la change. Plus d'entrée dans le menu ⋯ (retirée à la demande d'Alexis le 2026-12-31). Les deux ouvrent un papier flottant de 19rem sous la ligne : un champ « Chercher : idée, coeur, fusée… » (prêt à taper sur ordinateur, sans clavier imposé au doigt), puis une grille de 48 emojis faits pour des notes, huit par rangée (six au doigt, cases de 44 px) ; la recherche les remplace par ceux qui répondent. Entrée prend le premier, les flèches vont d'un emoji à l'autre, Échap ou un clic à côté ferme ; « Retirer » quand la note en a une. L'emoji se pose en tête de la première ligne, suivi d'une espace.

**Les notes liées** (demandé par Alexis le 2026-12-31) : `[[` ou `@` ouvre la liste des notes, comme « / » ; après `[[`, la note qui manque se crée à l'intérieur de celle-ci. Le lien montre l'icône de la note, ou une petite flèche, puis son titre actuel, en bleu souligné ; vers une note qui n'est pas là, au crayon et en pointillé. Un clic l'ouvre. Sous le texte, « dans cette note » liste celles qu'elle contient et que le texte ne lie pas : aucune n'est hors d'atteinte, aucune n'apparaît deux fois.

**L'aperçu d'un lien** : la souris posée 300 ms, un papier flottant montre le début de la note, en petit, telle qu'elle se lit ; pour un site, son nom puis le reste de l'adresse. Rien n'est demandé au site : il saurait quand, et d'où, la note est lue.

**La poignée** (« la main », demandé par Alexis le 2026-12-31) : six points au crayon dans la marge, à gauche de la ligne survolée ; au doigt, à droite de la ligne qu'on écrit, loin des cases à cocher et du bord qui revient en arrière. Tenue, la ligne suit la main sur une feuille, sa place montre les carreaux, un trait orange dit où elle tombera ; à droite d'une autre, elles se mettent en colonnes. Un clic donne les mêmes gestes en mots (monter, descendre, dupliquer, supprimer), sans glisser.

**Les tableaux** : autour de celui qu'on survole ou qu'on écrit, une bande de carreaux marquée « + » à droite (une colonne) et dessous (une ligne), et sur le bord, à hauteur de la cellule, deux petites poignées d'encre dont le menu dit tout en toutes lettres. Un tableau laisse sous lui la place de cette bande.

Une image hébergée ailleurs n'est pas chargée (confidentialité) : elle se montre en étiquette au bord pointillé gris crayon, « Image : … », comme ce qui n'est pas encore là chez ondes.dev ; au survol, le trait devient plein et le texte à l'encre.

### L'étiquette
Le ruban de l'étiqueteuse d'ondes.dev, pour le nom de l'outil et rien d'autre (`components/Label.tsx`) : lettres blanches Impact Label sur ruban noir, en capitales, sur une ligne, 2 px d'arrondi ; le texte reste « Notes » pour les lecteurs d'écran. En tête de la barre latérale, de la page publique et de la connexion.

### Sécurité et appareils
Titres « appareils connectés » et « protections » au feutre. Une liste entre filets de 1 px : l'appareil à l'encre, ses dates au gris crayon en chiffres tabulaires, un bouton à filet par ligne, qui demande une seconde fois sur place et s'emplit d'encre. L'appareil courant porte « cet appareil » au surligneur, l'encre dessous : ce que l'on doit retrouver d'un coup d'œil. Sous « Protections », les faits restent au gris crayon ; un seul passe à l'encre, quand il demande d'agir (codes faux avec le bon mot de passe : le changer). Pas de rouge, comme partout.

## Do's and Don'ts

### Do:
- **Do** tirer chaque couleur d'un jeton de `styles/globals.scss` (`--bg`, `--fg`, `--muted`, `--accent`, `--highlight`, `--orange`, `--grid`, `--rule`, `--hover`, `--scrim`, `--shadow`, `--tape`, `--tape-ink`), pour que la nuit suive.
- **Do** prendre les mesures dans `styles/_tokens.scss` et les boutons dans `styles/_mixins.scss` (`quiet-button`, `ruled-button`, `solid-button`, `paper`, `marker`, `dash` et `dashed`, `squares`, `vacant`, `screen-only`, `coarse`, `landscape-phone`).
- **Do** lire le feutre là où il sert (`marker`) : sa police n'est chargée que dans l'espace privé, une variable posée sur `:root` ne la verrait pas.
- **Do** rendre à toute commande tactile ses 44 px : quand on réduit la hauteur d'un bouton après son mixin, inclure `coarse` à nouveau.
- **Do** garder l'anneau de focus au clavier seulement (2 px de bleu, décalé de 2 px, sous `[data-keyboard]`).
- **Do** laisser `prefers-reduced-motion` couper toutes les animations ; les mouvements ont la courbe `cubic-bezier(0.16, 1, 0.3, 1)` et durent de 120 à 500 ms.

### Don't:
- **Don't** reprendre le reste de la mise en scène d'ondes.dev : ni fiches, ni intercalaires, ni flèches tracées à main levée (jugées bâclées à cette taille, 2026-12-31). Notes en prend la molette jour et nuit (2026-12-09), l'étiquette pour le nom, le feutre pour les intitulés et les indications, les filets noirs et les angles droits (2026-12-14), l'orange et les petits carreaux pour ce qu'ils disent (2026-12-31).
- **Don't** mettre autre chose que le nom sur une étiquette, ni écrire au feutre un bouton, une donnée, un message ou une ligne de la barre latérale.
- **Don't** mettre de la couleur en surface : pas de fond bleu, jaune ou orange, pas de gris de surface ni de survol, pas de couleur d'erreur.
- **Don't** mettre des carreaux en décor, ni l'orange dans un texte.
- **Don't** ajouter une ombre à ce qui ne flotte pas, ni arrondir un angle : seul le ruban de l'étiquette a ses 2 px.
- **Don't** imposer la police de la note à l'interface, ni celle de l'interface à la note.
- **Don't** demander confirmation avant de supprimer : agir, puis laisser annuler.
