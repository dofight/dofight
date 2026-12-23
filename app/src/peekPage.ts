import { invoke } from "@tauri-apps/api/core";
import { updateEffects, updateStatSheet } from "./sheetLevel";
import { emit, listen } from "@tauri-apps/api/event";
import { cursorPosition, getCurrentWindow, primaryMonitor } from "@tauri-apps/api/window";
import { setLang, t, type Lang } from "./i18n";
import { takeSelection } from "./selection";
import { barHead, followScrollbar, foldedHeight, measureBarWidth, sheetBar, sheetHeight, startsSheetDrag } from "./render/sheetBar";
import { showToast } from "./render/toast";
import { sheetCopied, sheetCopy } from "./render/accessSheet";
import { KEY, loadSettings } from "./settings";
import { blockNativeFind } from "./nativeFind";
import { host, WEB } from "./host";
import { pageLang } from "./site";
import { applyTextSize, applyTheme, applyViewHeight, drawnScale, pagePx, stylePx } from "./theme";
import { onMac, watchPointer } from "./pointerWatch";
import { resizedByPlayer, type CardOfWindow, type StatsOfWindow } from "./sides";
import { scrollbarsWhileScrolling } from "./scrollbars";
import { installTooltip } from "./tooltip";
import { cardSheetTarget, drawCard } from "./render/cardWindow";
import { SheetFind } from "./render/sheetFind";
import { matchesShortcut } from "./shortcut";

installTooltip(document); // the page's own tooltips (tooltip.ts)

// The side window beside the panel: a folded monster's whole card (see renderPeek), or a sheet the player
// pinned. It only shows what the panel sends, then tells the panel its height so the panel can size and place it. A
// pinned sheet dragged away is detached (owner, 2026-11-20): this window stays where it is dropped, until its ✕, and
// the panel makes another side window for the next sheet. There are several of these windows (« peek », « peek-1 »…):
// every event says which one it is from or for.

const label = getCurrentWindow().label;
scrollbarsWhileScrolling(); // a pinned sheet that scrolls: the panel's thin bar, shown while scrolling (owner, 2026-11-26)
const padForScrollbar = followScrollbar(); // the sheet's right padding, as its scrollbar takes room or not (sheetBar.ts)
let detached = false;
/** A monster's card opened in this window from its header's button (F7): what the panel needs to draw it again after a
 * reload of its own. null for a sheet. */
let card: CardOfWindow | null = null;
/** A monster's stats sheet shown here (F18): which, at which level, for the panel after a reload of its own. */
let stats: StatsOfWindow | null = null;

// the same theme and text size as the panel
const syncTheme = () => {
  const settings = loadSettings(localStorage);
  applyTheme(document.documentElement, settings.theme);
  applyTextSize(document.documentElement, settings.textSize);
  applyViewHeight(document.documentElement, innerHeight);
  // a page of the site: the panel's language, which the saved settings may not hold yet (site.ts)
  setLang(host.bundled ? settings.lang : pageLang(localStorage, location.search, navigator)); // the « copied » line of a sheet, in the interface language
};
syncTheme();
window.addEventListener("storage", (e) => e.key === KEY && syncTheme());
// the most a sheet may take, in the zoomed page's pixels, follows the window (theme.ts pagePx)
window.addEventListener("resize", () => applyViewHeight(document.documentElement, innerHeight));

// a pinned mechanic's sheet links to its guide: the panel opens it (this window only sends events)
document.addEventListener("click", (e) => {
  if ((e.target as Element).closest(".peek-close")) return void emit("peek:close", { label });
  if ((e.target as Element).closest(".peek-fold")) return void toggleFold();
  if ((e.target as Element).closest(".peek-find")) return void (find.isOpen ? closeFind() : openFind());
  if ((e.target as Element).closest(".sheet-find-next")) return void find.step(1);
  if ((e.target as Element).closest(".sheet-find-prev")) return void find.step(-1);
  if ((e.target as Element).closest(".sheet-find-close")) return void closeFind();
  // « Comment y aller »: a command to copy goes to the panel, which owns the clipboard
  if (sheetCopy(e.target as Element, (command) => void emit("peek:copy", { command, label }))) return;
  const link = (e.target as HTMLElement).closest<HTMLAnchorElement>("a.guide, a.quest");
  if (!link) return;
  e.preventDefault();
  void emit("peek:open", link.href);
});

// text selected in the sheet (its title too): the panel copies it, this window cannot take the focus
document.addEventListener("mouseup", (e) => {
  if (e.button !== 0 || (e.target as Element).closest?.(".sheet-find")) return; // the search's own field
  const text = takeSelection(window.getSelection(), document.getElementById("peek")!);
  if (text) void emit("peek:copytext", { text, label });
});
void listen<{ ok: boolean; to: string }>("peek:textcopied", ({ payload }) => {
  if (payload.to === label) showToast(document, payload.ok, document.getElementById("peek")!);
});

// a pinned sheet pressed on its bar then moved: it comes off the panel and follows the pointer (the rest of the sheet
// selects its text)
const DRAG_MIN = 4; // px moved before a press is a drag (a plain click stays a click)
let press: { x: number; y: number } | null = null;
document.addEventListener("pointerdown", (e) => {
  const box = document.getElementById("peek")!;
  press = e.button === 0 && box.classList.contains("pinned") && startsSheetDrag(e.target as Element) ? { x: e.screenX, y: e.screenY } : null;
});
document.addEventListener("pointerup", () => (press = null));
document.addEventListener("pointermove", (e) => {
  if (!press || !(e.buttons & 1) || Math.hypot(e.screenX - press.x, e.screenY - press.y) < DRAG_MIN) return;
  press = null;
  detach();
  void getCurrentWindow().startDragging();
});

// a pinned sheet beside the panel, resized by an edge: it comes off the panel as a drag takes it off, and the resize
// goes on in the same gesture (owner, 2026-11-24). Its size once the panel placed it is the reference: until then the
// panel is still sizing it.
let placedSize: { width: number; height: number } | null = null;
void listen<{ token: number; to: string }>("peek:placed", async ({ payload }) => {
  if (payload.to !== label || detached || !document.getElementById("peek")!.classList.contains("pinned")) return;
  placedSize = await logicalSize();
});
// in logical pixels: a sheet moved to a screen of another scale changes its size in pixels, and on a Mac with a
// Retina screen beside a 1x one that read as the player pulling an edge (owner's Mac, 2026-11-28)
async function logicalSize(): Promise<{ width: number; height: number }> {
  const win = getCurrentWindow();
  const [size, scale] = await Promise.all([win.innerSize(), win.scaleFactor()]);
  return { width: size.width / scale, height: size.height / scale };
}
void getCurrentWindow().onResized(async () => {
  if (!placedSize || detached) return;
  const size = await logicalSize();
  if (!placedSize || detached || !resizedByPlayer(placedSize, size)) return;
  placedSize = null;
  detach();
});

/** The sheet is the player's own window from now on (dragged or resized away from the panel). */
function detach(tell = true): void {
  if (detached) return;
  detached = true;
  keyboard = false; // its own window now: it keeps the keyboard whatever its search does
  if (tell) void emit("peek:detach", { label });
  // the player's own window now: a click on it gives it the focus (owner, 2026-11-20), so Escape closes it. On
  // macOS the panel conversion also has to be told, or it keeps refusing the keyboard (platform::detached_side).
  void getCurrentWindow().setFocusable(true);
  void invoke("side_detached", { label }); // resizable from here on (and at least big enough to read)
  // the sheet fills the window the player sizes, by its edges, and scrolls inside
  document.getElementById("peek")!.classList.add("detached");
  document.getElementById("peek")!.style.width = ""; // a sheet with its own width fills the window the player sizes
  const close = document.querySelector<HTMLElement>(".peek-close");
  close?.setAttribute("title", t("peek.closeDetached"));
  close?.setAttribute("aria-label", t("peek.closeDetached"));
  document.querySelector(".peek-bar")?.removeAttribute("title"); // detached: nothing left to detach
}

// a detached sheet folded to its bar, its title still read, and unfolded to the height it had (owner, 2026-11-27);
// its button, or a double click on the bar
let unfoldedHeight = 0;
async function toggleFold(): Promise<void> {
  const box = document.getElementById("peek")!;
  if (!detached) return;
  const win = getCurrentWindow();
  const folding = !box.classList.contains("folded");
  let height: number;
  if (folding) {
    unfoldedHeight = (await win.innerSize()).height / (await win.scaleFactor());
    box.classList.add("folded");
    // the bar, and the sheet's padding and border under it, in this window's logical pixels
    const card = box.firstElementChild as HTMLElement;
    const s = getComputedStyle(card);
    const zoom = Number(document.documentElement.style.getPropertyValue("--zoom")) || 1;
    const bar = document.querySelector(".peek-bar")!.getBoundingClientRect().bottom;
    height = foldedHeight(bar, drawnScale(document), parseFloat(s.paddingBottom) + parseFloat(s.borderBottomWidth), zoom);
  } else {
    box.classList.remove("folded");
    height = unfoldedHeight || 240;
  }
  const button = document.querySelector(".peek-fold");
  const word = t(folding ? "peek.unfold" : "peek.fold");
  button?.setAttribute("title", word);
  button?.setAttribute("aria-label", word);
  button?.setAttribute("aria-expanded", String(!folding));
  await invoke("side_fold", { label, folded: folding, height });
}
document.addEventListener("dblclick", (e) => {
  if (detached && startsSheetDrag(e.target as Element)) void toggleFold();
});

// a detached sheet with the focus: Escape closes it, as its ✕ does
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && detached) void emit("peek:close", { label });
});

if (!WEB) blockNativeFind(document); // Ctrl+F is the sheet's own search, never the webview's (nativeFind.ts)

/* ---------- « Chercher dans la fiche » (owner, 2026-12-21; render/sheetFind.ts) ---------- */

// The webview's own find (Ctrl+F) is not there on every system: the sheet has its own, from its bar's 🔍 or the
// panel's search and filter shortcuts once the sheet has the keyboard. A sheet beside the panel stays there (owner,
// 2026-12-21: not detached by the 🔍): the 🔍's click gives its window the keyboard (side_keyboard) for as long as the
// search is open, at once, not at a second click; it grows by the search's row, as the panel sizes it.
const find = new SheetFind(() => document.getElementById("peek")!.firstElementChild as HTMLElement | null);
/** An attached sheet's window was given the keyboard for its search (given back when the search closes). */
let keyboard = false;
function openFind(): void {
  if (document.getElementById("peek")!.classList.contains("folded")) void toggleFold();
  if (!detached) {
    keyboard = true;
    void invoke("side_keyboard", { label, on: true });
  } else if (!document.hasFocus()) void invoke("side_keyboard", { label, on: true }); // a click on its 🔍: the field takes the keys now
  find.open();
  if (!detached) resizeAttached();
}
function closeFind(): void {
  find.close();
  if (keyboard) releaseKeyboard();
  if (!detached) resizeAttached();
}
function releaseKeyboard(): void {
  keyboard = false;
  if (!detached) void invoke("side_keyboard", { label, on: false });
}
/** The size of the last sheet the panel placed here: asked again with the search's row shown or gone. */
let lastRender: { token: number; width?: number; minWidth?: number } | null = null;
function resizeAttached(): void {
  const card = document.getElementById("peek")!.firstElementChild as HTMLElement | null;
  if (!card || !lastRender) return;
  placedSize = null; // the panel sizes it again: not the player
  const height = Math.ceil(sheetHeight(card) * drawnScale(document));
  void emit("peek:size", { ...lastRender, height, label });
}
// a spell's game description opened or folded (F3): the sheet beside the panel grows or shrinks with it (`toggle`
// does not bubble, hence the capture)
document.addEventListener("toggle", (e) => {
  if (!detached && (e.target as Element).matches?.("details.pdesc")) resizeAttached();
}, { capture: true });
document.addEventListener("keydown", (e) => {
  // any pinned sheet that has the keys: one beside the panel clicked anywhere, not only through its 🔍 (owner,
  // 2026-12-22: Ctrl+F opened the webview's find there)
  if (!document.getElementById("peek")!.classList.contains("pinned")) return;
  const settings = loadSettings(localStorage);
  if (!matchesShortcut(e, settings.searchShortcut) && !matchesShortcut(e, settings.filterShortcut)) return;
  e.preventDefault();
  openFind();
});
document.addEventListener("keydown", (e) => {
  if (!(e.target as Element).closest?.(".sheet-find")) return;
  if (e.key === "Escape") {
    e.stopPropagation(); // the search closes, not the sheet
    closeFind();
  } else if (e.key === "Enter") {
    e.preventDefault();
    find.step(e.shiftKey ? -1 : 1);
  }
}, { capture: true });
document.addEventListener("input", (e) => {
  if ((e.target as Element).closest?.(".sheet-find-q")) find.run();
});

// the panel copied it (or could not): the sheet says so
void listen<{ command: string; ok: boolean; to: string }>("peek:copied", ({ payload }) => {
  if (payload.to === label) sheetCopied(document, payload.command, payload.ok);
});

void listen<{ token: number; html: string; pinned?: boolean; width?: number; fit?: number; stats?: StatsOfWindow; to: string }>("peek:render", ({ payload }) => {
  if (payload.to !== label || detached) return;
  placedSize = null; // the panel sizes it again: not the player
  stats = payload.stats ?? null;
  if (keyboard) releaseKeyboard(); // another sheet: its search is gone with the old one
  const box = document.getElementById("peek")!;
  // a pinned sheet (clicked, or « Comment y aller ») has its bar: moved and closed from there; a hover preview goes
  // with the pointer
  box.innerHTML = payload.html;
  // a sheet with its own width (« Succès » narrower than the panel, a spell's wider): laid out at that width now, so the height measured below is
  // the one it will have once the panel narrows this window
  // any other sheet at the width the panel will give its window (`fit`, logical pixels, over the zoom like --view-h):
  // laid out at the width the last sheet left, it was measured too short (owner, 2026-11-28)
  const fit = payload.fit ? pagePx(payload.fit, Number(document.documentElement.style.getPropertyValue("--zoom")) || 1) : 0;
  box.style.width = payload.width ? `${payload.width}px` : fit ? `${fit}px` : "";
  // inside the sheet's own box (its border), above its title; a spell's name and range go in the bar itself
  const head = payload.pinned && box.firstElementChild ? barHead(box.firstElementChild) : "";
  (box.firstElementChild ?? box).insertAdjacentHTML("afterbegin", sheetBar(!!payload.pinned, head));
  box.classList.toggle("pinned", !!payload.pinned);
  // the gutter the right padding counts on: none with the Mac's overlay scrollbars, so the sheet pads itself
  if (box.firstElementChild instanceof HTMLElement) padForScrollbar(box.firstElementChild);
  // measured here and not in a requestAnimationFrame: this window is still hidden, and a hidden window runs no
  // frames on macOS, so the panel never got the height and never showed the sheet. getBoundingClientRect forces
  // the layout on its own, and the badge icons have a fixed size, so nothing is left to wait for.
  // the sheet's whole height, not what shows: it is capped to this window (styles.css) and this window may still be
  // the size of a shorter sheet
  const card = box.firstElementChild as HTMLElement | null;
  // in this window's own pixels, whichever way the engine counts the text size's zoom
  const k = drawnScale(document);
  // a pinned sheet is at least wide enough for its bar's title beside the grip and the ✕ (owner, 2026-11-27): laid
  // out at that width before its height is measured, and the panel widens the window to it, never narrows it
  const need = payload.pinned && card ? measureBarWidth(card) : 0;
  if (card && need > card.getBoundingClientRect().width) box.style.width = `${stylePx(document, need)}px`;
  const minWidth = need ? Math.ceil(need * k) : undefined;
  const height = (card ? sheetHeight(card) : box.getBoundingClientRect().height) * k;
  const width = payload.width ? Math.ceil(box.getBoundingClientRect().width * k) : undefined;
  lastRender = { token: payload.token, width, minWidth };
  void emit("peek:size", { token: payload.token, height: Math.ceil(height), width, minWidth, label });
});

// the same sheet at another level (its card's slider moved, owner 2026-12-12): only its effects change, the window
// keeps the size and the place it has (a pinned sheet the player resized stays so)
void listen<{ html: string; to: string }>("peek:update", ({ payload }) => {
  if (payload.to !== label || detached) return;
  updateEffects(document.getElementById("peek")!, payload.html);
  if (find.isOpen) find.run(true);
});

// a stats sheet at another level (F18): pinned beside the panel or a card's window it follows that card, detached its
// own chips and field; its values replaced in place, the chip clicked and the field being typed in kept
void listen<{ html: string; stats?: StatsOfWindow; to: string }>("stats:update", ({ payload }) => {
  if (payload.to !== label) return;
  if (payload.stats) stats = payload.stats;
  updateStatSheet(document.getElementById("peek")!, payload.html);
  if (find.isOpen) find.run(true);
});
// an attached side window cannot take the keyboard: a press in the stats sheet's Songes field detaches the sheet
// where it is, so the level can be typed (owner, 2026-12-17)
document.addEventListener("pointerdown", (e) => {
  if (detached || e.button !== 0 || !document.getElementById("peek")!.classList.contains("pinned")) return;
  if ((e.target as Element).closest(".statsheet .songelvl")) detach();
});
document.addEventListener("click", (e) => {
  const field = (e.target as Element).closest?.(".statsheet .songelvl")?.querySelector<HTMLInputElement>("input");
  if (field && detached && document.activeElement !== field) field.focus();
});

/* ---------- a monster's card in a window of its own (F7, owner 2026-12-16) ---------- */

// The panel draws it and sends it again whenever what it shows changes (the Songes mode, the display settings, the
// language, the data in English): it is never frozen. Its level is its own: the chips and the Songes field ask the
// panel, which draws the card at that level. Its spells, chips and « Succès » show their sheets as in the panel, beside
// this window; a click pins them.

void listen<{ html: string; card: CardOfWindow; fit?: number; to: string }>("card:render", ({ payload }) => {
  if (payload.to !== label) return;
  card = payload.card;
  const box = document.getElementById("peek")!;
  box.classList.add("pinned");
  const fit = payload.fit ? pagePx(payload.fit, Number(document.documentElement.style.getPropertyValue("--zoom")) || 1) : 0;
  box.style.width = fit ? `${fit}px` : "";
  drawCard(document.getElementById("peek")!, payload.html);
  const el = box.firstElementChild as HTMLElement;
  padForScrollbar(el);
  // measured at once, as a sheet is (peek:render): this window is still hidden
  const height = Math.ceil(sheetHeight(el) * drawnScale(document));
  detach(false); // the player's own window from the start: resizable, closed by its ✕ or Escape
  void emit("card:size", { label, height });
});
void listen<{ html: string; card: CardOfWindow; lang?: Lang; to: string }>("card:update", ({ payload }) => {
  if (payload.to !== label || !card) return;
  card = payload.card; // its level too, for a reload of the panel
  if (payload.lang && host.bundled) setLang(payload.lang); // the panel's language, for its bar's words
  drawCard(document.getElementById("peek")!, payload.html);
  padForScrollbar(document.getElementById("peek")!.firstElementChild as HTMLElement); // a new element (drawCard)
  if (find.isOpen) find.run(true); // what was searched, found again in the card drawn again
});

// its level: a grade's chip or the Songes field, drawn again by the panel at that level
const levelAsked = (e: Event, commit: boolean) => {
  const input = e.target as HTMLInputElement;
  const grade = input.type === "radio" && !!input.closest(".lvlchips");
  if (!grade && !input.closest(".songelvl")) return;
  // a stats sheet's (F18): the panel knows whose level it is (its card's, or its own once detached)
  if (input.closest(".statsheet")) return void emit("stats:level", { label, grade, value: input.value, commit });
  if (!card) return;
  void emit("card:level", { label, grade, value: input.value, commit });
};
document.addEventListener("input", (e) => levelAsked(e, false));
document.addEventListener("change", (e) => levelAsked(e, true));

/** What a pointer or a click is on in the card: a spell, a chip, « Succès » or the stats sheet's chevron
 * (cardSheetTarget); nothing while no card is shown. */
const sheetTarget = (target: Element) => (card ? cardSheetTarget(target) : null);
let hovered: HTMLElement | null = null;
let hoverTimer: number | undefined;
const HOVER_DELAY = 250; // as in the panel (main.ts PEEK_DELAY)
/** The pointer is over `target` in the card (null: it left the window): the sheet of what is under it, after the
 * delay; nothing new while it stays on the same spell or chip. */
function hoverAt(target: Element | null): void {
  if (!card) return;
  const found = target ? sheetTarget(target) : null;
  if ((found?.el ?? null) === hovered) return;
  window.clearTimeout(hoverTimer);
  if (hovered) void emit("card:peek", { label, leave: true });
  hovered = found?.el ?? null;
  if (!found) return;
  hoverTimer = window.setTimeout(() => void emit("card:peek", { label, ...found.ask, top: found.el.getBoundingClientRect().top }), HOVER_DELAY);
}
document.addEventListener("pointerover", (e) => hoverAt(e.target as Element));
document.addEventListener("pointerleave", () => hoverAt(null));
// Where the pointer is, asked rather than waited for, as the panel does (pointerWatch.ts): macOS only sends what
// the pointer does to the key window, so while the player is in Dofus a card window was told nothing and its spells
// showed no sheet on hover (owner's Mac, 2026-12-16). Asked only while its card is shown, the window does not have
// the focus (then the real events come) and the hover preview is on; one call a look (pointerWatch.ts).
// Only on a Mac: elsewhere the real events come, and a watch would answer for a card another window covers (Fable,
// 2026-12-16). The hover preview's setting is kept, not read again at every look.
let hoverPeek = loadSettings(localStorage).hoverPeek;
window.addEventListener("storage", (e) => e.key === KEY && (hoverPeek = loadSettings(localStorage).hoverPeek));
if (host.windows && onMac()) {
  watchPointer(getCurrentWindow(), { cursorPosition, primaryMonitor }, () => !!card && !document.hasFocus() && hoverPeek, (at) =>
    hoverAt(at ? document.elementFromPoint(at.x, at.y) : null),
  );
}
document.addEventListener("click", (e) => {
  const found = card && sheetTarget(e.target as Element);
  if (!found) return;
  e.preventDefault();
  window.clearTimeout(hoverTimer);
  void emit("card:peek", { label, ...found.ask, top: found.el.getBoundingClientRect().top, pin: true });
});

// the panel (re)started: it learns which side windows the player has dragged away
void listen("peek:hello", () => void emit("peek:state", { label, detached, ...(card ? { card } : {}), ...(stats ? { stats } : {}) }));

// a side window made after a detach: the panel waits for this before sending it a sheet
void emit("peek:ready", { label });
