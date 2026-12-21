import { patchStats } from "./monster";
import { sheetBar } from "./sheetBar";
import { findWords } from "./sheetFind";
import { esc } from "./html";
import { t } from "../i18n";
import type { CardSheetAsk } from "../sides";

// A monster's card in a window of its own (F7, owner 2026-12-16): the panel sends it drawn again whenever what it shows
// changes; the window lays it out in place.

/** The card's title, in its bar as every sheet's is (owner, 2026-12-16): its picture, its name, its kind
 * (« Invocation », « Avis de recherche »…) and an anomaly boss's « Succès »; the card's own header is not shown there
 * (styles.css .card-own). */
export function cardHead(card: Element): string {
  const mh = card.querySelector(":scope > .mh");
  if (!mh) return "";
  const thumb = mh.querySelector(".thumb")?.outerHTML ?? "";
  const kind = mh.querySelector(".mkind")?.outerHTML ?? "";
  const achv = mh.querySelector(".achv")?.outerHTML ?? "";
  return `${thumb}<b>${esc(mh.querySelector(".mname")?.textContent ?? "")}</b>${kind}${achv}`;
}

/** Its bar's buttons, their words in the language now shown (the language changed while the window was open: Fable,
 * 2026-12-16). The card's window is always detached: closed by its ✕ or Escape; folded or not. */
function barWords(bar: Element): void {
  const say = (el: Element | null, word: string) => {
    el?.setAttribute("title", word);
    el?.setAttribute("aria-label", word);
  };
  say(bar.querySelector(".peek-close"), t("peek.closeDetached"));
  const fold = bar.querySelector(".peek-fold");
  say(fold, t(fold?.getAttribute("aria-expanded") === "false" ? "peek.unfold" : "peek.fold"));
  findWords(bar);
}

/** Lays the card out: the first time with its bar, then in place, keeping what the player is doing in it (the level
 * field being typed in, « + N autres sorts » opened, the scroll). */
export function drawCard(box: HTMLElement, html: string): void {
  const holder = box.ownerDocument.createElement("div");
  holder.innerHTML = html;
  const fresh = holder.firstElementChild as HTMLElement | null;
  if (!fresh) return;
  const old = box.firstElementChild instanceof HTMLElement && box.firstElementChild.classList.contains("mob") ? box.firstElementChild : null;
  if (!old) {
    box.replaceChildren(fresh);
    fresh.insertAdjacentHTML("afterbegin", sheetBar(true, cardHead(fresh)));
    return;
  }
  const stats = old.querySelector<HTMLElement>(".lvlstats");
  const next = fresh.querySelector<HTMLElement>(".lvlstats");
  if (stats && next) {
    patchStats(stats, next.outerHTML);
    // the same node when only values changed (a chip keeps the focus, the field the typing); patchStats replaces what
    // changed shape (the resistances hidden), so the node taken is the one now in the card
    next.replaceWith(old.querySelector<HTMLElement>(".lvlstats") ?? next);
  }
  if (old.querySelector<HTMLDetailsElement>("details.spmore")?.open) fresh.querySelector<HTMLDetailsElement>("details.spmore")?.setAttribute("open", "");
  const bar = old.querySelector(":scope > .peek-bar");
  const head = bar?.querySelector(".bar-head");
  if (head) head.innerHTML = cardHead(fresh); // its name in the language shown
  if (bar) barWords(bar);
  if (bar) fresh.prepend(bar);
  fresh.classList.toggle("sb-overlay", old.classList.contains("sb-overlay"));
  const scroll = old.scrollTop;
  old.replaceWith(fresh);
  fresh.scrollTop = scroll;
}

/** What a pointer or a click is on in a card's window: a spell, a mechanic's or the « Songes » chip, « Succès », or the
 * stats sheet's chevron (F18), and the sheet to ask the panel for; null elsewhere. */
export function cardSheetTarget(target: Element): { el: HTMLElement; ask: NonNullable<CardSheetAsk> } | null {
  const el = target.closest<HTMLElement>(".mech, .sp, .achv, .allstats");
  if (!el) return null;
  const d = el.dataset;
  const ask: CardSheetAsk = d.songes ? { songes: Number(d.songes) } : d.mechanic ? { mechanic: d.mechanic } : d.spell ? { spell: Number(d.spell) } : el.classList.contains("achv") ? { achievements: true } : el.classList.contains("allstats") ? { stats: true } : null;
  return ask ? { el, ask } : null;
}
