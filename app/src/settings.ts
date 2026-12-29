import type { Lang } from "./i18n";
import type { Display } from "./types";
import type { SourceMode } from "./sourceMode";

export type Settings = Display & {
  showSpecial: boolean;
  showArch: boolean;
  showWanted: boolean;
  showEvent: boolean;
  /** Songe mode on by itself inside a Songe, off again when leaving it. */
  autoSonge: boolean;
  /** Global shortcut that shows or hides the overlay (see shortcut.ts). */
  shortcut: string;
  /** Shortcut inside Dofight that puts the cursor in the search box ("" = off). */
  searchShortcut: string;
  /** Shortcut inside Dofight that opens the filter bar over the list ("" = off). */
  filterShortcut: string;
  /** « Songe » mode: show the monster groups hovered on the map (toggle next to the search bar). */
  songe: boolean;
  /** Open the overlay when a fight starts and close it at its end (on by default). */
  autoFight: boolean;
  hideWhenAway: boolean; // hide Dofight while Dofus is not in front
  /** The panel can't be moved or resized (the padlock next to the menu, or Paramètres → Fenêtre). */
  locked: boolean;
  fromHeader: boolean;
  preview: boolean;
  expandAll: boolean;
  /** Hovering a folded monster shows its whole card beside the panel. */
  hoverPeek: boolean;
  /** A spell's damage, heals and reductions at the level of the card it was opened from; off: its base numbers. */
  computedDamage: boolean;
  opacity: number;
  /** Text size in %, one of TEXT_SIZES: the whole panel and its side windows are zoomed. */
  textSize: number;
  theme: string; // see theme.ts
  /** Interface language (French by default). */
  lang: Lang;
  /** La Source dungeons: the mode cards, room summaries and mechanics show (a sub-area is always Aventure). */
  sourceMode: SourceMode;
  referenceWindow: string | null;
  /** « Lecture de l'écran »: the permission to look at the game, moved only by the player (see reading.ts). */
  reading: boolean;
  /** The reading options that were on when « Lecture de l'écran » was turned off; they come back with it. */
  readingBefore: ReadingFlag[];
};

export type ReadingFlag = "fromHeader" | "autoFight" | "autoSonge" | "hideWhenAway";
const READING_FLAGS: readonly string[] = ["fromHeader", "autoFight", "autoSonge", "hideWhenAway"];

export const KEY = "dofight.settings";
export const OPACITY_MIN = 0; // the player may go fully see-through (the top bar stays opaque)
export const TEXT_SIZES = [90, 100, 110];

export const DEFAULTS: Settings = {
  autoFight: true,
  hideWhenAway: false,
  locked: false,
  fromHeader: true,
  preview: true, // the example beside the settings: shown until the player turns it off (then remembered)
  expandAll: false,
  hoverPeek: true,
  roomSummary: true,
  thumbnails: true,
  tagsDanger: true,
  tagsMechanic: true,
  resistances: true,
  spells: true,
  spellBadges: true,
  computedDamage: true, // owner, 2026-12-12: on by default
  details: false, // HP, AP, MP, initiative: in the stats sheet, one hover away (owner, 2026-12-29)
  showSpecial: false,
  showArch: false,
  showWanted: true,
  showEvent: false,
  autoSonge: true,
  shortcut: "Ctrl+Shift+KeyD",
  searchShortcut: "Ctrl+KeyF",
  filterShortcut: "Ctrl+Shift+KeyF",
  songe: false,
  opacity: 1,
  textSize: 100,
  theme: "default",
  lang: "fr",
  sourceMode: "aventure",
  referenceWindow: null,
  reading: true,
  readingBefore: [],
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function loadSettings(store: Pick<Storage, "getItem">): Settings {
  let saved: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(store.getItem(KEY) ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) saved = parsed;
  } catch {
    saved = {};
  }
  // « monstres de quête » became « monstres spéciaux » (v0.7.0): keep the player's choice
  if (saved.showSpecial === undefined && saved.showQuest !== undefined) saved.showSpecial = saved.showQuest;
  const out: Settings = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const value = saved[key];
    const def = DEFAULTS[key];
    if (key === "referenceWindow") {
      if (value === null || typeof value === "string") out.referenceWindow = value;
    } else if (key === "readingBefore") {
      if (Array.isArray(value)) out.readingBefore = [...new Set(value.filter((f): f is ReadingFlag => typeof f === "string" && READING_FLAGS.includes(f)))];
    } else if (key === "lang") {
      if (value === "fr" || value === "en") out.lang = value;
    } else if (key === "sourceMode") {
      if (value === "aventure" || value === "avance") out.sourceMode = value;
    } else if (typeof value === typeof def && (typeof value !== "number" || Number.isFinite(value))) {
      (out as unknown as Record<string, unknown>)[key] = value;
    }
  }
  if (out.reading) out.readingBefore = []; // remembered only while the switch is off
  out.opacity = clamp(out.opacity, OPACITY_MIN, 1);
  // the nearest of the sizes offered
  out.textSize = TEXT_SIZES.reduce((best, size) => (Math.abs(size - out.textSize) < Math.abs(best - out.textSize) ? size : best));
  return out;
}

export function saveSettings(store: Pick<Storage, "setItem">, s: Settings): void {
  store.setItem(KEY, JSON.stringify(s));
}

/** Re-reads what is saved now, applies `patch`, saves and returns the result (several windows share the store). */
export function updateSettings(store: Pick<Storage, "getItem" | "setItem">, patch: Partial<Settings>): Settings {
  const current = loadSettings(store);
  const next = loadSettings({ getItem: () => JSON.stringify({ ...current, ...patch }) });
  saveSettings(store, next);
  return next;
}
