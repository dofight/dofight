/** The webview's own find never opens in a Dofight window (owner, 2026-12-22: « le raccourci de recherche (Ctrl+F)
 * devrait trigger notre recherche et pas celle native »). WebView2 opens its find bar on Ctrl+F, Ctrl+G and F3 unless
 * the page cancels the key; a sheet that did not have the keyboard for its own search, the panel while capturing a
 * shortcut or showing its settings, let it through. Every page cancels those keys at the start (capture phase) and
 * lets its own handlers act on them: the panel's search, a pinned sheet's « Chercher dans la fiche ». */
import { getPlatform } from "./i18n";

type KeyLike = Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">;

/** Whether the webview would open its own find on this key: Ctrl+F, Ctrl+G or Ctrl+Shift+G, F3 or Shift+F3 (Cmd for
 * Ctrl on a Mac). */
export function isNativeFind(e: KeyLike): boolean {
  if (e.altKey) return false;
  if (e.code === "F3") return !e.ctrlKey && !e.metaKey;
  const ctrl = e.ctrlKey || (e.metaKey && getPlatform() === "macos");
  if (!ctrl) return false;
  return (e.code === "KeyF" && !e.shiftKey) || e.code === "KeyG";
}

/** Cancels the webview's find keys in this document; the page's own handlers still get them. */
export function blockNativeFind(doc: Document): void {
  doc.addEventListener("keydown", (e) => {
    if (isNativeFind(e)) e.preventDefault();
  }, { capture: true });
}
