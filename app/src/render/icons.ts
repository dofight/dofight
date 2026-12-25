/** The navigation icons of the panel (chevron, back, undo, external link), drawn inline so they take the text colour
 * of any theme (currentColor) and need no file. One stroke for all of them: 2 units, round, in a 24-unit box; the
 * size is set in styles.css (.ic). The static HTML asks for one with `data-icon="<name>"` (see applyIcons). */
const PATHS = {
  // « ⧉ »: a monster's card into a window of its own (F7): a box with an arrow going out of its corner
  popout: "M14 3h7v7M21 3l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5",
  // « › »: a folding row or picker; CSS turns it down when open
  chevron: "m9 18 6-6-6-6",
  // « ← »: back to the previous view
  back: "M19 12H5m7 7-7-7 7-7",
  // « – »: hide the panel (a short stroke, as narrow as the other icons)
  minus: "M7 12h10",
  // « × »: quit Dofight, close a sheet, clear the filter. Shorter and lighter than the other icons (styles.css .ic-close):
  // full-size it read heavy and jagged at 14 px (owner, 2026-12-08: « simple and smooth »)
  close: "M7.5 7.5l9 9M16.5 7.5l-9 9",
  // a map pin: a sub-area among the search results
  pin: "M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.800 12 21 12 21ZM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z",
  // « ↺ »: back to a previous state (the zone the player is in, the hovered group cleared)
  undo: "M3 3v5h5M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8",
  // « ⓘ »: a mechanic's sheet (hover it). A solid disc with the « i » cut out (Fable's design, owner 2026-11-25): a
  // thin ring could not look smooth at 14 px; the stem and dot sit on whole pixels at that size. Filled, not stroked
  // (see `icon`).
  info: "M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24ZM12 5.143a1.714 1.714 0 1 1 0 3.428 1.714 1.714 0 0 1 0-3.428ZM11.286 10.286h1.428a1 1 0 0 1 1 1v6.571a1 1 0 0 1-1 1h-1.428a1 1 0 0 1-1-1v-6.571a1 1 0 0 1 1-1Z",
  // « ↗ »: opens outside the panel (the browser)
  external: "M7 7h10v10M7 17 17 7",
  // a page with its corner folded and three lines of text: a monster's stats sheet (F18, owner 2026-12-17: « une
  // icône de document » in place of the chevron)
  sheet: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8M10 9H8",
  // two sheets: copies a command (to paste in the game chat)
  copy: "M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2",
  // two links of a chain: « Partager », a link to the web version (F20)
  link: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
  // a gear: the settings
  gear: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  // a funnel: « Filtrer les résultats » (a filter on the list, not the main search)
  filter: "M22 3H2l8 9.46V19l4 2v-8.54L22 3Z",
  // « 🔍 »: search inside a pinned sheet (render/sheetFind.ts)
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM21 21l-5.2-5.2",
  // « ☰ »: the menu (suggestion, Discord, support)
  menu: "M4 6h16M4 12h16M4 18h16",
  // a padlock, closed: the panel can't be moved or resized; open: it can
  lock: "M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 11V7a5 5 0 0 1 10 0v4",
  unlock: "M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 11V7a5 5 0 0 1 9.9-1",
  // a pencil: write a suggestion
  edit: "M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z",
  // a heart: support the project
  heart: "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z",
  // a spell's range: « + » with four arrows, cast in a line
  inLine: "M12 3v18M3 12h18M12 3 9.5 5.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5",
  // « × » with four arrows, cast in a diagonal
  inDiagonal: "m5 5 14 14M19 5 5 19M5 5h3.5M5 5v3.5M19 19h-3.5M19 19v-3.5M19 5h-3.5M19 5v3.5M5 19h3.5M5 19v-3.5",
  // a crossed eye: cast without line of sight
  // an open eye: an area that only reaches what the caster sees (« en ligne de vue »)
  sight: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  noSight:"M10.7 5.1A10.7 10.7 0 0 1 22 11.7a1 1 0 0 1 0 .7 10.7 10.7 0 0 1-1.4 2.5M14.1 14.2a3 3 0 0 1-4.2-4.2M17.5 17.5A10.7 10.7 0 0 1 2.1 12.3a1 1 0 0 1 0-.7 10.7 10.7 0 0 1 4.4-5.1M2 2l20 20",
} as const;

/** The spiral of the « Songes » button (moved here from index.html, F15): also the « En Songes » block's, its chip's
 * and its sheet's, so all of them draw the same picture. Its own 20-unit box and a 2.1 stroke, as drawn for the
 * button; gold on the button, teal on a card (styles.css). */
const SONGES =
  "M9.40 10.00 L9.32 9.89 L9.27 9.76 L9.24 9.60 L9.25 9.44 L9.29 9.26 L9.37 9.09 L9.49 8.93 L9.64 8.78 L9.83 8.65 " +
  "L10.05 8.56 L10.30 8.50 L10.56 8.49 L10.84 8.52 L11.12 8.61 L11.39 8.75 L11.64 8.94 L11.87 9.19 L12.05 9.47 " +
  "L12.20 9.80 L12.28 10.16 L12.31 10.54 L12.27 10.94 L12.17 11.33 L11.99 11.72 L11.74 12.08 L11.43 12.40 L11.06 12.68 " +
  "L10.64 12.90 L10.17 13.04 L9.67 13.12 L9.16 13.11 L8.64 13.01 L8.13 12.82 L7.64 12.55 L7.20 12.19 L6.81 11.75 " +
  "L6.49 11.25 L6.25 10.69 L6.11 10.08 L6.06 9.45 L6.12 8.80 L6.29 8.16 L6.56 7.54 L6.94 6.96 L7.41 6.44 L7.98 6.00 " +
  "L8.62 5.64 L9.32 5.40 L10.07 5.26 L10.84 5.25 L11.61 5.37 L12.37 5.61 L13.10 5.98 L13.76 6.47 L14.35 7.07 " +
  "L14.84 7.76 L15.21 8.54 L15.46 9.39 L15.58 10.27 L15.54 11.18 L15.36 12.08 L15.03 12.95 L14.56 13.77 L13.96 14.52 " +
  "L13.23 15.16 L12.39 15.69 L11.47 16.08 L10.49 16.32 L9.46 16.40 L8.42 16.32 L7.40 16.06 L6.42 15.64 L5.51 15.06 " +
  "L4.69 14.33 L4.00 13.47 L3.44 12.49 L3.04 11.43 L2.82 10.30 L2.78 9.14 L2.93 7.97 L3.27 6.83 L3.79 5.75 L4.49 4.75 " +
  "L5.35 3.87 L6.35 3.13 L7.47 2.56 L8.67 2.16 L9.94 1.97 L11.24 1.98 L12.53 2.20";

/** The spiral as an icon of the panel (`ic ic-songes`), or as the button draws it (`songe-icon`, 15 px). */
export const songesIcon = (cls = "ic ic-songes"): string =>
  `<svg class="${cls}" viewBox="0 0 20 20"${cls === "songe-icon" ? ' width="15" height="15"' : ""} aria-hidden="true" focusable="false"><path d="${SONGES}" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export type IconName = keyof typeof PATHS;

/** The « ⓘ » is one filled shape (its « i » a hole, even-odd), the others are strokes. */
const FILLED = 'fill="currentColor" stroke="none" fill-rule="evenodd"';

export const icon = (name: IconName): string =>
  `<svg class="ic ic-${name}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${PATHS[name]}"${name === "info" ? ` ${FILLED}` : ""}/></svg>`;

/** Draws the icon named by `data-icon` inside each element of the page that asks for one. */
export function applyIcons(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>("[data-icon]").forEach((el) => {
    const name = el.dataset.icon as IconName | "songes";
    if (name === "songes") el.innerHTML = songesIcon("songe-icon");
    else if (name in PATHS) el.innerHTML = icon(name);
  });
}
