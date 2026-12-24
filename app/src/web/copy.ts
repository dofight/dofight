/** The site's own words, French then English: the page around the panel at /app/ (its header, the two tabs of a
 * phone, the « Dofight » tab, its foot) and the short texts of the presentation at the root (/, /en/: its head, its
 * header, the six sections and Ankama's rules, rendered at build time by web/sitePage.ts). The presentation's long
 * texts are HTML in app/site/<lang>/. The panel's texts are in i18n.ts like the installed app's. The owner decided every one of them
 * (2026-12-14); none says « automatisation » or « automatiser », Dofight is masculine, the list follows a
 * « sous-zone » (never a « carte »), and « Songes » is always plural. */
import type { Lang } from "../i18n";

/** A picture of the presentation: generated at each release (stage 4), `shots/<lang>/<id>.webp`; a placeholder until
 * then, which names it. */
export interface Shot {
  id: string;
  alt: string;
}

export interface Feature {
  id: string;
  title: string;
  text: string;
  /** « Avec l'application »: what the web version does not do. */
  app?: boolean;
  /** The whole width (sections 5 and 6). */
  wide?: boolean;
  shots: Shot[];
}

export interface Link {
  text: string;
  href: string;
}

export interface Copy {
  /** The page's title and description (what a search engine or a link's preview shows). */
  title: string;
  description: string;
  /** The whole sentence (the « Dofight » tab of a phone); the header says « webTag », then « headerLine ». */
  banner: string;
  webTag: string;
  headerLine: string;
  install: Link;
  support: string;
  /** The two tabs of a narrow screen, in their order: the short page (« Dofight »), then the panel (« App »). */
  tabs: [string, string];
  /** The links from the page at /app/ to the presentation's parts, named after their headings. */
  goTo: { features: string; reads: string; ankama: string; faq: string };
  /** The presentation at the root: what a search engine and a link's preview read, and its header's links. */
  site: { title: string; description: string; locale: string; imageAlt: string; nav: { features: string; reads: string; ankama: string; install: string; faq: string }; webVersion: string };
  /** What a screen reader calls the frames over the page (stage 3, new): a sheet, the settings' example. */
  frames: { sheet: string; example: string };
  kicker: string;
  heading: string;
  lead: string;
  appTag: string;
  /** The six sections. The presentation shows the first four and the sixth together, then the fifth beside « Ce que
   * Dofight lit », then Ankama's rules (owner, 2026-12-15). */
  features: Feature[];
  installNote: string;
  ankama: {
    title: string;
    lead: string;
    rules: { title: string; /** after the title, not bold */ note?: string; items: string[]; none: string; detail: { before: string; cgu: Link; between: string; rules: Link; after: string } };
    does: { title: string; text: string; link: Link };
    view: { title: string; paras: string[] };
    choose: { title: string; rows: [string, string][] };
  };
  foot: string;
}

const CGU = "https://www.dofus.com/fr/cgu";
const RULES = "https://www.dofus.com/fr/mmorpg/communaute/reglement";

const fr: Copy = {
  title: "Dofight, version web : les monstres de Dofus, leurs dangers, résistances et sorts",
  description: "Cherche un monstre, une sous-zone ou un donjon de Dofus 3 et vois le détail des monstres : dangers, résistances, sorts. Sans rien installer.",
  banner: "Ceci est la version web. Installe l'application pour que les monstres s'affichent tout seuls pendant que tu joues.",
  webTag: "Version web",
  headerLine: "Installe l'application pour que les monstres s'affichent tout seuls pendant que tu joues.",
  install: { text: "Installer l'application", href: "/#install" },
  support: "Soutenir",
  tabs: ["Dofight", "App"],
  goTo: { features: "Ce que fait Dofight", reads: "Ce que Dofight lit", ankama: "Ce que disent les règles d'Ankama", faq: "Questions fréquentes" },
  site: {
    title: "Dofight · L'assistant de combat pour Dofus 3",
    description: "Dofight : un panneau à côté de Dofus 3 qui te montre le détail des monstres autour de toi. Gratuit, open source, lecture de l'écran uniquement.",
    locale: "fr_FR",
    imageAlt: "Dofight ouvert à côté d'un combat de Dofus 3",
    nav: { features: "Fonctions", reads: "Ce qu'il lit", ankama: "Règles d'Ankama", install: "Installation", faq: "Questions" },
    webVersion: "Version web",
  },
  frames: { sheet: "Fiche", example: "Exemple de paramètres" },
  kicker: "Ce que fait Dofight",
  heading: "Tu joues, Dofight affiche les monstres autour de toi",
  lead: "Dofight affiche le détail des monstres de l'endroit où tu es : sous-zone, donjon, expédition… Cela marche aussi quand tu survoles une zone sur la carte du monde.",
  appTag: "Avec l'application",
  features: [
    {
      id: "follow",
      title: "Il suit ta sous-zone, ou tu cherches",
      text: "Avec l'application, la liste change quand tu changes de sous-zone ou que tu entres dans un donjon. Tu peux aussi chercher toi-même : sous-zones, donjons, avis de recherche, expéditions, archimonstres, monstres d'événement et monstres spéciaux (dont ceux de quête). Un filtre ne garde que les monstres qui ont un sort, un badge ou un effet donné (« pousse », « PA »…).",
      app: true,
      shots: [
        { id: "follow-1", alt: "La liste d'une sous-zone" },
        { id: "follow-2", alt: "Une autre sous-zone : la liste a suivi" },
        { id: "follow-3", alt: "Une recherche, avec le filtre" },
      ],
    },
    {
      id: "badges",
      title: "Badges de danger et fiches de mécanique",
      text: "Chaque monstre porte ses badges, de deux types : Danger et Mécanique. Ouvre sa fiche pour ses résistances et ses sorts. Les grosses mécaniques de donjon ou de zone (cycle lunaire, vagues de monstres…) ont leur propre fiche : survole la pastille « ⓘ », clique pour l'épingler. Une fois épinglée, la fiche a une loupe pour y chercher un mot.",
      shots: [{ id: "badges", alt: "La fiche d'un boss et ses badges" }],
    },
    {
      id: "songes",
      title: "Le mode Songes",
      text: "Dans les Songes, le mode s'active tout seul si l'option « Mode Songes automatique » est activée. Survole un groupe de monstres sur la carte : il s'affiche dans la liste, à son niveau, avant le combat. Sur la fiche d'un boss que les Songes changent, le bloc « En Songes » dit ce qui change.",
      app: true,
      shots: [
        { id: "songes-1", alt: "Le mode Songes attend un groupe" },
        { id: "songes-2", alt: "Un groupe survolé, à son niveau" },
      ],
    },
    {
      id: "spells",
      title: "Les fiches de sort",
      text: "Clique sur un sort : sa portée et sa zone sont dessinées sur une grille, et ses effets sont tirés des données du jeu, avec la description du jeu repliée juste au-dessus. Les dégâts et les soins affichés tiennent compte du niveau du monstre.",
      shots: [{ id: "spell", alt: "La fiche d'un sort : sa grille et ses effets" }],
    },
    {
      id: "trust",
      title: "Gratuit, code public, rien n'est envoyé",
      text: "Dofight est gratuit et son code est public. Rien n'est envoyé pendant que tu joues : pas de compte, pas de statistiques, et les captures de texte ne quittent jamais ton ordinateur. La lecture de l'écran se coupe dans les paramètres.",
      wide: true,
      shots: [{ id: "reading", alt: "Paramètres : Lecture de l'écran" }],
    },
    {
      id: "look",
      title: "Ton style, tes paramètres",
      text: "Garde seulement ce qui t'est utile : chaque élément se cache, le thème et la taille se règlent. Dofight a le même aspect que Ganymède, et ses thèmes sont assortis à ceux de Dofus. Avec l'application, il peut ne s'afficher qu'en combat : il s'ouvre tout seul au début du combat et se referme à la fin. À toi de le placer par-dessus Ganymède : il ne prend alors pas de place en plus à l'écran.",
      wide: true,
      shots: [
        { id: "look-1", alt: "Le thème par défaut" },
        { id: "look-2", alt: "Un autre thème, un texte plus grand" },
        { id: "look-3", alt: "Des éléments masqués" },
      ],
    },
  ],
  installNote: "Gratuit · Windows et Mac · code public",
  ankama: {
    title: "Logiciels tiers : ce que disent les règles d'Ankama",
    lead: "L'application installée lit un coin de la fenêtre Dofus, et rien d'autre ; la version web ne lit rien. À toi de décider.",
    rules: {
      title: "Les règles d'Ankama",
      items: [
        "Le règlement de DOFUS interdit tout « programme tiers non autorisé », « quel qu'en soit l'usage ». Sanction prévue : « Bannissement définitif ».",
        "Les CGU (art. 5.2.5) interdisent les programmes qui peuvent nuire au jeu, « altérer l'expérience des Jeux » ou en contourner les règles. Ankama peut détecter ceux qui tournent en même temps que le jeu.",
        "L'article 5.3.2, sur la conduite envers les autres joueurs, interdit aussi de « collecter des informations dans les Jeux », sans préciser lesquelles.",
      ],
      none: "Aucun de ces textes ne nomme la lecture d'écran. Nous n'y avons trouvé aucun passage qui autorise un programme tiers.",
      detail: {
        before: "Le détail : ",
        cgu: { text: "CGU d'Ankama", href: CGU },
        between: " (août 2025) et ",
        rules: { text: "règlement de DOFUS", href: RULES },
        after: ", lus le 14 décembre 2026.",
      },
    },
    does: {
      title: "Ce que fait Dofight",
      text: "Il lit l'écran, et rien d'autre : il ne clique pas, n'envoie rien au jeu, et ne lit ni sa mémoire, ni ses fichiers, ni ses échanges avec les serveurs. Les captures de texte ne quittent jamais ton ordinateur.",
      link: { text: "Ce qu'il lit, en détail", href: "#reads" },
    },
    view: {
      title: "Notre avis",
      paras: [
        "Pour nous, la lecture de l'écran est une zone grise. Ankama n'a ni validé ni approuvé Dofight, et décide seul de ce qu'il sanctionne.",
        "Ankama peut bannir définitivement un compte pour un programme tiers non autorisé. Nous ne connaissons aucun cas public de sanction visant un outil qui se contente de lire l'écran ; cela ne garantit rien. Tu utilises Dofight sous ta propre responsabilité.",
      ],
    },
    choose: {
      title: "Tu choisis ce que Dofight lit",
      rows: [
        ["La version web.", "Rien n'est installé, rien n'est lu : c'est un site web, pas un programme tiers."],
        ["L'application, « Lecture de l'écran » coupée.", "Dofight ne lit rien : tu cherches toi-même, comme sur la version web. Il ne capture la fenêtre Dofus que lorsque tu cliques sur « Scanner ma sous-zone »."],
        ["L'application, « Lecture de l'écran » activée.", "Dofight suit ta sous-zone, s'ouvre au début du combat, et le mode Songes fonctionne. C'est ici qu'il lit l'écran pendant que tu joues : la zone grise dont parle notre avis ne concerne que cette lecture."],
      ],
    },
  },
  foot: "Dofight est un outil fait par des fans, sans lien avec Ankama. Dofus, ses noms, ses images et ses données appartiennent à Ankama Games.",
};

const en: Copy = {
  title: "Dofight, web version: Dofus monsters, their dangers, resistances and spells",
  description: "Search for a Dofus 3 monster, subarea or dungeon and see the monsters' details: dangers, resistances, spells. Nothing to install.",
  banner: "This is the web version. Install the app and the monsters show up by themselves as you play.",
  webTag: "Web version",
  headerLine: "Install the app and the monsters show up by themselves as you play.",
  install: { text: "Install the app", href: "/en/#install" },
  support: "Support",
  tabs: ["Dofight", "App"],
  goTo: { features: "What Dofight does", reads: "What Dofight reads", ankama: "What Ankama's rules say", faq: "Frequently asked questions" },
  site: {
    title: "Dofight · The fight assistant for Dofus 3",
    description: "Dofight: a panel next to Dofus 3 that shows you the details of the monsters around you. Free, open source, it only reads the screen.",
    locale: "en_US",
    imageAlt: "Dofight open next to a Dofus 3 fight",
    nav: { features: "Features", reads: "What it reads", ankama: "Ankama's rules", install: "Install", faq: "FAQ" },
    webVersion: "Web version",
  },
  frames: { sheet: "Sheet", example: "Settings example" },
  kicker: "What Dofight does",
  heading: "You play, Dofight shows the monsters around you",
  lead: "Dofight shows the details of the monsters where you are: subarea, dungeon, expedition… It also works when you hover over a zone on the world map.",
  appTag: "With the app",
  features: [
    {
      id: "follow",
      title: "It follows your subarea, or you search",
      text: "With the app, the list changes when you move to another subarea or walk into a dungeon. You can also search by yourself: subareas, dungeons, wanted-poster monsters, expeditions, archmonsters, event monsters and special monsters (quest monsters among them). A filter keeps only the monsters that have a given spell, badge or effect (“pushes”, “AP”…).",
      app: true,
      shots: [
        { id: "follow-1", alt: "A subarea's list" },
        { id: "follow-2", alt: "Another subarea: the list has followed" },
        { id: "follow-3", alt: "A search, with the filter" },
      ],
    },
    {
      id: "badges",
      title: "Danger badges and mechanic sheets",
      text: "Each monster carries its badges, of two kinds: Danger and Mechanic. Open its card for its resistances and its spells. Big dungeon or zone mechanics (the lunar cycle, monster waves…) have a sheet of their own: hover over the “ⓘ” chip, click to pin it. Once pinned, the sheet gets a magnifier to find a word in it.",
      shots: [{ id: "badges", alt: "A boss's card and its badges" }],
    },
    {
      id: "songes",
      title: "Dreams mode",
      text: "Inside the Dreams, the mode turns on by itself if the “Automatic Dreams mode” option is on. Hover over a monster group on the map: it shows up in the list, at its level, before the fight. On the card of a boss the Dreams change, the “In the Dreams” block says what changes.",
      app: true,
      shots: [
        { id: "songes-1", alt: "Dreams mode waiting for a group" },
        { id: "songes-2", alt: "A hovered group, at its level" },
      ],
    },
    {
      id: "spells",
      title: "Spell sheets",
      text: "Click a spell: its range and its area are drawn on a grid, and its effects come from the game's data, with the game's own description folded just above them. The damage and healing shown take the monster's level into account.",
      shots: [{ id: "spell", alt: "A spell's sheet: its grid and its effects" }],
    },
    {
      id: "trust",
      title: "Free, public code, nothing is sent",
      text: "Dofight is free and its code is public. Nothing is sent while you play: no account, no statistics, and the text captures never leave your computer. Screen reading can be turned off in the settings.",
      wide: true,
      shots: [{ id: "reading", alt: "Settings: Screen reading" }],
    },
    {
      id: "look",
      title: "Your look, your settings",
      text: "Keep only what is useful to you: every element can be hidden, and the theme and the size can be set. Dofight looks like Ganymède, and its themes match Dofus's. With the app, it can show only in fights: it opens on its own when a fight starts and closes when it ends. Place it on top of Ganymède yourself: it then takes no extra room on screen.",
      wide: true,
      shots: [
        { id: "look-1", alt: "The default theme" },
        { id: "look-2", alt: "Another theme, a larger text" },
        { id: "look-3", alt: "Elements hidden" },
      ],
    },
  ],
  installNote: "Free · Windows and Mac · public code",
  ankama: {
    title: "Third-party software: what Ankama's rules say",
    lead: "The installed app reads one corner of the Dofus window, and nothing else; the web version reads nothing. The choice is yours.",
    rules: {
      title: "Ankama's rules",
      note: "(our translation; the texts are in French)",
      items: [
        "The DOFUS rules forbid any unauthorised third-party program, whatever it is used for. The sanction they give: a permanent ban.",
        "Ankama's terms of use (art. 5.2.5) forbid programs that can harm the game, alter the experience of the games or get around their rules. Ankama may detect those running alongside the game.",
        "Article 5.3.2, on conduct towards other players, also forbids collecting information in the games, without saying which.",
      ],
      none: "None of these texts names screen reading. We found no passage in them that authorises a third-party program.",
      detail: {
        before: "The detail, in French: ",
        cgu: { text: "Ankama's terms of use", href: CGU },
        between: " (August 2025) and the ",
        rules: { text: "DOFUS rules", href: RULES },
        after: ", read on 14 December 2026.",
      },
    },
    does: {
      title: "What Dofight does",
      text: "It reads the screen, and nothing else: it does not click, sends nothing to the game, and reads neither the game's memory, nor its files, nor its exchanges with the servers. The text captures never leave your computer.",
      link: { text: "What it reads, in detail", href: "#reads" },
    },
    view: {
      title: "Our view",
      paras: [
        "To us, screen reading is a grey area. Ankama has neither reviewed nor approved Dofight, and decides alone what it sanctions.",
        "Ankama may permanently ban an account over an unauthorised third-party program. We know of no public case of a sanction against a tool that only reads the screen; that guarantees nothing. You use Dofight at your own risk.",
      ],
    },
    choose: {
      title: "You choose what Dofight reads",
      rows: [
        ["The web version.", "Nothing is installed, nothing is read: it is a website, not a third-party program."],
        ["The app, with \"Screen reading\" off.", "Dofight reads nothing: you search by yourself, as on the web version. It captures the Dofus window only when you click \"Scan my subarea\"."],
        ["The app, with \"Screen reading\" on.", "Dofight follows your subarea, opens when a fight starts, and Dreams mode works. This is where it reads the screen while you play: the grey area in our view is about that reading only."],
      ],
    },
  },
  foot: "Dofight is a fan-made tool, not affiliated with Ankama. Dofus, its names, images and game data belong to Ankama Games.",
};

export const COPY: Record<Lang, Copy> = { fr, en };
