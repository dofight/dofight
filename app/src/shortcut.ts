/** The global shortcut that shows or hides the overlay: stored as the plugin reads it ("Ctrl+Shift+KeyD"), shown to
 * the player in the interface language ("Ctrl + Maj + D", "Ctrl + Shift + D"). */

import { getPlatform, t } from "./i18n";

export const DEFAULT_SHORTCUT = "Ctrl+Shift+KeyD"; // D for Dofight
/** Inside Dofight only, never global (owner, 2026-11-25: nothing opens Dofight but the show-or-hide shortcut, so
 * Dofight never takes the keyboard from the game): the cursor in the search box... */
export const DEFAULT_SEARCH_SHORTCUT = "Ctrl+KeyF";
/** ...and the filter bar over the monster list. */
export const DEFAULT_FILTER_SHORTCUT = "Ctrl+Shift+KeyF";

type KeyLike = Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">;

const MODIFIER_CODES = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/;

/** The shortcut a key press makes, or null: a lone modifier, or a plain key without Ctrl/Alt (Cmd too on a Mac: it
 * would catch ordinary typing and game keys); F1–F12 may be used alone. Cmd is « Super », the global shortcut's own
 * name for it: it was never written down, so a Mac player could not choose a shortcut with Cmd at all, and Cmd alone
 * with a key was refused (owner, 2026-11-28). The Windows key stays out, as before. */
export function fromKeyEvent(e: KeyLike): string | null {
  if (!e.code || MODIFIER_CODES.test(e.code)) return null;
  const fkey = /^F([1-9]|1[0-2])$/.test(e.code);
  const cmd = e.metaKey && getPlatform() === "macos";
  if (!fkey && !e.ctrlKey && !e.altKey && !cmd) return null;
  const parts = [cmd && "Super", e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.code].filter(Boolean);
  return parts.join("+");
}

/** Whether a key press is exactly this combination ("" never matches: the shortcut is off). Cmd on a Mac also stands
 * for Ctrl, as Cmd+F is the Mac's find: Ctrl+F is matched by Cmd+F too. */
export function matchesShortcut(e: KeyLike, keys: string): boolean {
  return !!keys && (fromKeyEvent(e) === keys || fromKeyEvent(cmdAsCtrl(e)) === keys);
}

/** The key press with Cmd read as Ctrl (and no longer as Cmd). Its fields copied one by one: a KeyboardEvent's are
 * getters on its prototype, which `{ ...e }` leaves behind. */
export function cmdAsCtrl(e: KeyLike): KeyLike {
  // on a Mac only: elsewhere metaKey is the Windows key, which never stood for Ctrl (Win+Shift+F moved the cursor to
  // the filter, review of 1.19.0, 2026-11-29)
  if (getPlatform() !== "macos") return e;
  return { code: e.code, ctrlKey: e.ctrlKey || e.metaKey, altKey: e.altKey, shiftKey: e.shiftKey, metaKey: false };
}

/** Whether two shortcuts fire on the same keys. On a Mac a shortcut inside Dofight (search, filter) is recorded
 * with Ctrl and fires on Cmd too, while the global one records Cmd as « Super »: ⌘F for the global shortcut and the
 * search's Ctrl+F clash although their strings differ (review of 1.19.0, 2026-11-29). */
export function shortcutsClash(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (getPlatform() !== "macos") return a === b;
  const fold = (s: string) => {
    const parts = s.split("+");
    const held = new Set(parts.slice(0, -1).map((p) => (p === "Super" ? "Ctrl" : p)));
    return [...held].sort().join("+") + "+" + parts[parts.length - 1];
  };
  return fold(a) === fold(b);
}

const KEY_NAME = (code: string) =>
  code.replace(/^Key/, "").replace(/^Digit/, "").replace(/^Numpad/, t("key.numpad"));

/** The Mac's own signs, in the order its menus write them (⌃⌥⇧⌘, then the key, nothing between): « ⌃⇧D » as macOS
 * shows it, rather than words (owner, 2026-11-28). */
const MAC_SIGNS: [string, string][] = [["Ctrl", "⌃"], ["Alt", "⌥"], ["Shift", "⇧"], ["Super", "⌘"]];

/** A shortcut as the player reads it: « Ctrl + Maj + D » on Windows, « ⌃⇧D » on a Mac. `inDofight`: a shortcut
 * inside Dofight (search, filter), where Cmd is recorded as Ctrl and both keys work: shown with ⌘, the Mac's own. */
export function shortcutLabel(s: string, inDofight = false): string {
  if (!s) return t("key.none");
  const parts = s.split("+");
  if (getPlatform() === "macos") {
    const held = new Set(parts.slice(0, -1).map((p) => (inDofight && p === "Ctrl" ? "Super" : p)));
    return MAC_SIGNS.filter(([p]) => held.has(p)).map(([, sign]) => sign).join("") + KEY_NAME(parts[parts.length - 1]);
  }
  return windowsKeys(parts).join(" + ");
}

const windowsKeys = (parts: string[]) =>
  parts.map((p) => (p === "Super" ? "Win" : p === "Shift" ? t("key.shift") : p === "Ctrl" || p === "Alt" ? p : KEY_NAME(p)));

/** On Windows, a shortcut's keys one by one (« Ctrl », « Maj », « D »), each drawn as a key in the settings (owner,
 * 2026-11-28); null on a Mac, which writes its signs (shortcutLabel), and for no shortcut. */
export function shortcutCaps(s: string): string[] | null {
  return !s || getPlatform() === "macos" ? null : windowsKeys(s.split("+"));
}
