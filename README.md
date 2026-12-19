<h1 align="center">Dofight</h1>

<p align="center">
  <b>L'assistant de combat pour Dofus 3.</b><br>
  Un panneau à côté du jeu qui te montre le détail des monstres autour de toi.
</p>

<p align="center">
  <a href="https://github.com/dofight/dofight/releases/latest"><b>⬇ Télécharger pour Windows, Mac ou Linux</b></a>
  · <a href="https://dofight.github.io">Site</a>
  · <a href="https://dofight.github.io/app/">Version web</a>
  · <a href="https://discord.gg/G8G4cyvpx6">Discord</a>
  · <a href="#english">English</a>
</p>

<p align="center">
  <a href="https://github.com/dofight/dofight/releases/latest"><img alt="Dernière version" src="https://img.shields.io/github/v/release/dofight/dofight?label=version"></a>
  <img alt="Windows 10 et 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-blue">
  <img alt="macOS 14 ou plus récent" src="https://img.shields.io/badge/macOS-14%2B-lightgrey">
  <img alt="Linux" src="https://img.shields.io/badge/Linux-.deb%20%7C%20.rpm%20%7C%20AppImage-orange">
  <img alt="Licence MIT" src="https://img.shields.io/github/license/dofight/dofight">
</p>

<p align="center">
  <img src="docs/images/dofight-panel.png" alt="Le panneau Dofight : les monstres de la sous-zone, leurs badges de danger, leurs résistances et leurs sorts" width="308">
</p>

Gratuit et open source. Dofight lit **le coin en haut à gauche de la fenêtre Dofus** : le nom de la sous-zone, les
coordonnées de la carte et la barre d'icônes, qui lui indique qu'un combat commence. En mode Songes, il cherche
aussi les infobulles de groupes de monstres dans toute la fenêtre, et n'en garde que le texte. Une option
coupe cette lecture (Paramètres → « Lecture de l'écran »). Il ne joue pas à ta place, n'envoie rien au jeu et ne
lit ni sa mémoire, ni ses fichiers, ni son trafic réseau.

Dofight affiche le détail des monstres de l'endroit où tu es (sous-zone, donjon, expédition…) : ce qui est dangereux
(un one-shot, une invulnérabilité, une mécanique), leurs résistances et leurs sorts. Cela marche aussi quand tu
survoles une zone sur la carte du monde.

## Avant de commencer

- Dofus 3 (en français ou en anglais), sur Windows 10 ou 11, sur un Mac avec macOS 14 ou plus récent, ou sur Linux.
- Sur Windows, si la reconnaissance de texte manque, Dofight propose de l'installer. Sur Mac, il n'y a rien à ajouter.
  Sur Linux, il faut Tesseract et sa langue française : le paquet `.deb` les installe.

## Installation

1. Ouvre la page de la [dernière version](https://github.com/dofight/dofight/releases/latest) et télécharge, sur
   Windows, le fichier `Dofight_…_x64-setup.exe`, sur Mac, le fichier `Dofight_…_universal.dmg` (Mac Intel et
   Apple Silicon), ou sur Linux, le fichier `Dofight_…_amd64.deb`, `Dofight-….x86_64.rpm` ou
   `Dofight_…_amd64.AppImage`.
2. **Sur Windows**, lance-le. Si Windows affiche « Windows a protégé votre ordinateur », clique sur « Informations
   complémentaires », puis sur « Exécuter quand même » : Dofight est un petit projet, qui n'a pas de certificat
   payant.
   **Sur Mac**, ouvre le `.dmg` et glisse Dofight dans Applications. Lance Dofight une première fois : macOS refuse
   de l'ouvrir, pour la même raison. Ferme le message, puis ouvre Réglages Système → Confidentialité et sécurité,
   descends jusqu'à « Sécurité » et clique sur « Ouvrir quand même ». Autorise ensuite Dofight dans Réglages
   Système → Confidentialité et sécurité → Enregistrement de l'écran (« Enregistrement de l'écran et de l'audio
   système » sur macOS 15 et plus récent), puis quitte et rouvre-le.
   **Sur Linux**, installe le paquet `.deb` ou `.rpm`, ou rends l'AppImage exécutable et lance-la.
3. Dans Dofus, active **« Afficher les coordonnées de la carte »** dans les options (Interface → Cartes) : Dofight lit le nom de la
   sous-zone juste au-dessus des coordonnées.
4. Garde visible la barre d'icônes en haut à gauche du jeu, dépliée ou repliée : c'est elle qui indique à Dofight
   qu'un combat commence. Rien du jeu ne doit couvrir ce coin ni les coordonnées ; les autres fenêtres, Dofight
   compris, ne gênent pas.

Lance Dofus : Dofight affiche les monstres de ta sous-zone et s'ouvre tout seul en combat. **Ctrl+Maj+D**
(⌃⇧D sur Mac) l'affiche ou le cache (raccourci modifiable dans les paramètres). Sur Mac, Dofight vit dans la barre des menus, sans icône dans le Dock : clique son icône pour afficher ou masquer le panneau.
Sur Linux en session Wayland, le raccourci ne répond que quand Dofus ou Dofight est au premier plan.
Les mises à jour se font toutes seules.

**Désinstaller :** Paramètres Windows → Applications → Applications installées → Dofight → Désinstaller. Sur Mac,
glisse Dofight d'Applications à la Corbeille. Sur Linux, désinstalle le paquet ou supprime l'AppImage.

## Ce que fait Dofight

- **Les monstres autour de toi** : ceux de ta sous-zone ou de ton donjon, affichés dès que tu y entres.
- **Ce qui est dangereux** : des badges (danger, mécanique) et un court résumé rédigé à
  partir des données du jeu. La fiche du boss est dépliée ; pour les autres monstres, les dangers apparaissent directement
  sur leur ligne.
- **Résistances et sorts** de chaque monstre, avec le détail de chaque sort.
- **Les grosses mécaniques expliquées** (cycle lunaire, vagues de monstres, modificateurs de dimension…) : survole
  la pastille « ⓘ » pour un aperçu, clique pour l'épingler.
- **Les succès du donjon** : le bouton « Succès » 🏆 de l'en-tête liste ses succès (Premier, Duo,
  Spécial…) avec l'icône et la règle du jeu.
- **Mode Songes** : il s'active tout seul quand tu entres dans les Songes, si l'option « Mode Songes automatique »
  est activée ; survole un groupe de monstres sur la carte, ou affiche-les tous avec la touche du jeu, et Dofight
  les affiche avant le combat. Sur la fiche d'un boss que les Songes changent, un bloc « En Songes » reprend ce
  qu'en dit le jeu (« Aberration de … »).
- **Recherche** d'un donjon, d'une sous-zone ou d'un monstre (Ctrl+F dans Dofight) ; pour un donjon, « Aller en
  [x,y] » copie la commande de voyage à coller dans le tchat.
- **Filtrer les résultats** : tape un sort, un badge ou un effet (« pousse », « PA »…) pour ne garder que les
  monstres concernés (Ctrl+Maj+F, ⌘⇧F sur Mac).
- **Ouverture automatique** : il s'ouvre au début du combat et se ferme à la fin ; Ctrl+Maj+D l'affiche ou le cache.
- **Réglages** : thèmes assortis à ceux de Dofus, taille du texte, opacité, interface en français ou en anglais ;
  un cadenas fige la position et la taille du panneau.

**Version web** : pour chercher un monstre, une sous-zone ou un donjon sans rien installer,
[dofight.github.io/app](https://dofight.github.io/app/). Pas de lecture d'écran, recherche manuelle.
Dans l'application comme sur la version web, « Partager » copie le lien de ce qui est affiché (un donjon, une
sous-zone, un monstre, un groupe des Songes) : il s'ouvre dans la version web.

## Questions fréquentes

**C'est autorisé ?** Dofight n'est ni un bot ni un mod : il ne clique pas, n'envoie rien au jeu et ne modifie rien.
Il capture la fenêtre Dofus, seulement quand elle est au premier plan, et en lit le coin en haut à gauche (le nom
de la sous-zone, les coordonnées de la carte et la barre d'icônes). En combat, il lit surtout la barre
d'icônes ; si tu ouvres Dofight en plein combat, il lit aussi le nom de ta sous-zone, le temps de la trouver. En
mode Songes, hors combat, quand ta souris s'arrête, il cherche les infobulles de groupes de monstres dans toute la
fenêtre du jeu. Il n'en retient que leur texte, et rien d'autre de l'écran n'est gardé ni envoyé : ni le tchat, ni
les noms de joueurs, de guilde ou d'alliance, ni ton inventaire. Les captures de texte ne quittent jamais ton
ordinateur. Tu peux couper cette lecture dans Paramètres → « Lecture de l'écran » : Dofight ne capture alors la
fenêtre Dofus que lorsque tu cliques sur « Scanner ma sous-zone ». Ce qu'il affiche est public (données du
jeu). C'est un outil fait par des fans, sans lien avec Ankama, qui ne l'a ni validé ni approuvé : tu l'utilises
sous ta propre responsabilité. Les règles d'Ankama ([CGU](https://www.dofus.com/fr/cgu), art. 5.2.5, et
[règlement de DOFUS](https://www.dofus.com/fr/mmorpg/communaute/reglement)) interdisent les programmes tiers non
autorisés, sous peine de bannissement définitif, et ne nomment pas la lecture d'écran : les textes, cités, et notre
avis sont sur [le site](https://dofight.github.io/#ankama). La version web, elle, ne lit rien.

**Qu'est-ce que Dofight envoie sur Internet ?** Rien pendant que tu joues : pas de compte, pas de statistiques.
Il contacte GitHub pour ses mises à jour. Si tu envoies une suggestion, il transmet ton message et, si tu laisses
les deux options activées, l'état de Dofight (sous-zone lue, combat, version, paramètres) et son journal des 10
dernières minutes. Jamais de capture d'écran ni de tchat, ni de nom de personnage, de guilde ou de compte.

**Dofight n'affiche rien, ou pas les bons monstres ?** Revérifie les étapes 3 et 4 de l'installation, et, si un bouton
« Installer la reconnaissance de texte » apparaît sous la barre de recherche, clique dessus (sur Mac, vérifie que
Dofight est autorisé dans Enregistrement de l'écran ; sur Linux, que Tesseract est installé avec sa langue
française). Sur un PC géré par ton travail ou ton école, seul son
administrateur peut l'installer. Si tu joues sur plusieurs comptes, choisis la fenêtre à lire
dans Paramètres → Lecture de l'écran.

**Une erreur, une idée, besoin d'aide ?** Le bouton « Envoyer une suggestion » (en bas des résultats) envoie ton
message à l'équipe, de façon anonyme. Si tu veux une réponse, passe par le [Discord](https://discord.gg/G8G4cyvpx6).

Dofight est gratuit. Si tu veux soutenir le projet : [Ko-fi](https://ko-fi.com/dofight).

Dofight est un outil fait par des fans, sans lien avec Ankama. Dofus, ses noms, ses images et ses données appartiennent à
Ankama Games.

---

## English

Website: [dofight.github.io](https://dofight.github.io/en/) · [Web version](https://dofight.github.io/app/?lang=en) · [Discord](https://discord.gg/G8G4cyvpx6)

The fight assistant for Dofus 3: a panel next to the game that shows you the details of the monsters around you,
with their resistances and spells. Free and open source. Dofight reads **the top-left corner of the Dofus window**:
the subarea name, the map coordinates and the icon bar, which tells it when a fight starts. In Dreams mode, it also
looks for monster group tooltips anywhere in the window, and keeps only their text. One switch turns that off
(Settings → “Screen reading”). It doesn't play for you, sends nothing to the game, and doesn't read the game's
memory, files or network traffic.

### What you need

- Dofus 3 (French or English client), on Windows 10 or 11, on a Mac with macOS 14 or later, or on Linux.
- On Windows, if text recognition is missing, Dofight offers to install it. On a Mac, there is
  nothing to add. On Linux, Tesseract and its French language are needed: the `.deb` package installs them.

### Install

1. Open the [latest release](https://github.com/dofight/dofight/releases/latest) and download
   `Dofight_…_x64-setup.exe` on Windows, `Dofight_…_universal.dmg` on a Mac (Intel and Apple Silicon), or on Linux
   `Dofight_…_amd64.deb`, `Dofight-….x86_64.rpm` or `Dofight_…_amd64.AppImage`.
2. **On Windows**, run it. If Windows shows “Windows protected your PC”, click “More info”, then “Run anyway”:
   Dofight is a small project without a paid certificate.
   **On a Mac**, open the `.dmg` and drag Dofight to Applications. Open Dofight once: macOS refuses, for the same
   reason. Close the message, then open System Settings → Privacy & Security, scroll down to “Security” and click
   “Open Anyway”. Then allow Dofight in System Settings → Privacy & Security → Screen Recording (“Screen & System
   Audio Recording” on macOS 15 and later), and quit and reopen it.
   **On Linux**, install the `.deb` or `.rpm` package, or make the AppImage executable and run it.
3. In Dofus, turn on **“Show map coordinates”** in the options: Dofight reads the subarea name just above them.
4. Keep the icon bar in the game's top-left corner in sight, expanded or collapsed: it tells Dofight when a fight
   starts. Nothing in the game should cover that corner or the coordinates; other windows, Dofight included, don't
   get in the way.

Start Dofus: Dofight shows your subarea's monsters and opens by itself in fights.
**Ctrl+Shift+D** (⌃⇧D on a Mac) shows or hides it (you can change it in the settings). On a Mac, Dofight lives in the menu bar, with no Dock icon: click its icon to show or hide the panel.
On Linux in a Wayland session, the shortcut only answers while Dofus or Dofight is in the foreground.
Updates install themselves.
The interface is in French by default: switch to English in Paramètres → Langue.

**Uninstall:** Windows Settings → Apps → Installed apps → Dofight → Uninstall. On a Mac, drag Dofight from
Applications to the Trash. On Linux, uninstall the package or delete the AppImage.

### What it does

- **The monsters around you**: your subarea's or dungeon's monsters, shown as soon as you walk in.
- **What is dangerous**: badges (danger, mechanic) and a short summary written from the game's data.
  The boss is expanded; the others show their dangers on their line.
- **Resistances and spells** of each monster, with a detailed sheet for each spell.
- **The big mechanics explained** (lunar cycle, monster waves, dimension modifiers…): hover over the “ⓘ” chip for a
  preview, click to pin it.
- **The dungeon's achievements**: the header's “Achievements” 🏆 button lists its achievements (First, Duo,
  Special…) with the game's icon and rule.
- **Dreams mode**: it turns on by itself when you enter the Dreams, if the “Automatic Dreams mode” option is on;
  hover over a monster group on the map, or show them all with the game's own key, and Dofight shows them before the
  fight. On the card of a boss the Dreams change, an “In the Dreams” block gives what the game says
  about it (“… Aberration”).
- **Search** for a dungeon, a subarea or a monster (Ctrl+F in Dofight); for a dungeon, “Go to [x,y]” copies the
  travel command to paste in the chat.
- **Filter the results**: type a spell, a badge or an effect (“push”, “AP”…) to keep only the monsters concerned
  (Ctrl+Shift+F, ⌘⇧F on a Mac).
- **Opens by itself**: it opens when a fight starts and closes when it ends; Ctrl+Shift+D shows or hides it.
- **Settings**: themes matching Dofus's, text size, opacity, French or English interface; a padlock fixes the
  panel's position and size.

**Web version**: to look up a monster, a subarea or a dungeon with nothing to install,
[dofight.github.io/app](https://dofight.github.io/app/?lang=en). No screen reading, manual search.
In the app as on the web version, "Share" copies a link to what is shown (a dungeon, a subarea, a monster, a group
in the Dreams): it opens in the web version.

Summaries are available in English.

### FAQ

**Is it allowed?** Dofight is neither a bot nor a mod: it does not click, sends nothing to the game and changes
nothing. It captures the Dofus window, only while it's in the foreground, and reads its top-left corner (the
subarea name, the map coordinates and the icon bar). In a fight it mostly reads the icon bar; if you open
Dofight mid-fight, it also reads your subarea name, until it finds it. In Dreams mode, out of a fight, when your
mouse stops, it looks for monster group tooltips anywhere in the game window. It keeps only their text, and nothing
else on screen is kept or sent: not the chat, not player, guild or alliance names, not your inventory. The text
captures never leave your computer. You can turn this off in Settings → “Screen reading”: Dofight then captures the Dofus window only
when you click “Scan my subarea”. What it shows is public (game data). It is a fan-made tool, not
affiliated with, reviewed or approved by Ankama: you use it at your own risk. Ankama's rules (the
[terms of use](https://www.dofus.com/fr/cgu), art. 5.2.5, and the
[DOFUS rules](https://www.dofus.com/fr/mmorpg/communaute/reglement), in French) forbid unauthorised third-party
programs, with a permanent ban as the sanction, and do not name screen reading: the texts, quoted, and our view
are on [the website](https://dofight.github.io/en/#ankama). The web version reads nothing.

**What does Dofight send over the Internet?** Nothing while you play: no account, no statistics. It contacts
GitHub for its updates. If you use “Suggestion”, it sends your message and, if you leave both switches on,
Dofight's state (subarea read, fight, version, settings) and its log of the last 10 minutes. Never a screenshot,
the chat, or a character, guild or account name.

**Dofight shows nothing, or the wrong monsters?** Check steps 3 and 4 of the install, and, if an “Install text
recognition” button shows under the search bar, click it (on a Mac, check that Dofight is allowed in Screen
Recording; on Linux, that Tesseract is installed with its French language). On a PC managed by your work or school, only its administrator can install it. If you play several
accounts, pick the window to read in Settings → Screen reading.

**A mistake, an idea, need help?** The “Send a suggestion” button (at the bottom of the results) sends it anonymously to
the team. For an answer, use the [Discord](https://discord.gg/G8G4cyvpx6).

Dofight is free. To support the project: [Ko-fi](https://ko-fi.com/dofight).

---

## Contributing

Dofight is open source (MIT). Found a wrong summary or a bug? You can help without writing code: see
[CONTRIBUTING.md](CONTRIBUTING.md), which also covers building the app and running the tests.

## Credits

Dofight is a fan-made tool, not affiliated with Ankama. Dofus, its names, images and game data belong to Ankama
Games. The MIT licence covers Dofight's code and its own summaries, not the game data, names and images.

