/** One tooltip drawn by the page, in place of the system's (owner, 2026-12-07, on Fable's design).
 *
 * The system tooltip of a `title` does not show on the Mac while Dofus has focus (owner, 2026-12-07), and Dofight's
 * windows never take focus: players almost never saw one. This draws its own, the « i » bubble's family, from the
 * same `title` texts: on hover the `title` moves to `data-tip` (so the system one cannot show as well), and a
 * re-render that writes `title` again is taken at the next hover. Nothing else in the app changes.
 *
 * 300 ms before the first, at once while moving between targets (500 ms after one closes) and on keyboard focus;
 * above the target, below when there is no room, always inside the window; closed by leaving, a press, a scroll,
 * Escape or the window losing focus. Positions go through stylePx: WebView2 counts the page zoom in a rectangle,
 * WebKit does not (theme.ts). */
import { stylePx } from "./theme";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Size {
  w: number;
  h: number;
}

/** What opens a hover preview while « Aperçu au survol » is on: no tooltip on it, its sheet says the same in full
 * beside the panel. Only that element: a badge or a mark inside a spell row keeps its own tooltip (owner, 2026-12-08:
 * the spell rows' badges, « +N » and range marks had lost theirs). */
const PREVIEW_OPENERS = '#room .mech, #room .access, #room .achv, #room .sp, #room .mob[data-open="false"]';
export const opensPreview = (el: Element): boolean => el.matches(PREVIEW_OPENERS);

export const FIRST_DELAY = 300;
export const WARM = 500;
const GAP = 7;
const MARGIN = 4;
/** A window shorter than this (a sheet folded to its bar) keeps the system tooltip: there is no room for ours. */
const MIN_VIEW_HEIGHT = 64;

/** Where the tooltip goes: centred above the target, below if there is no room above, the side with more room if
 * neither fits; kept MARGIN inside the view; its arrow on the target's centre, never nearer a corner than 10. */
export function placeTip(target: Box, tip: Size, view: Size, gap = GAP, margin = MARGIN):
  { x: number; y: number; side: "top" | "bottom"; arrowX: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const above = target.y - gap - tip.h >= margin;
  const below = target.y + target.h + gap + tip.h <= view.h - margin;
  const side = above ? "top" : below ? "bottom" : target.y > view.h - target.y - target.h ? "top" : "bottom";
  const x = clamp(target.x + target.w / 2 - tip.w / 2, margin, Math.max(margin, view.w - margin - tip.w));
  const y = clamp(side === "top" ? target.y - gap - tip.h : target.y + target.h + gap, margin, Math.max(margin, view.h - margin - tip.h));
  const arrowX = clamp(target.x + target.w / 2 - x, 10, Math.max(10, tip.w - 10));
  return { x, y, side, arrowX };
}

/** How long before showing: none while one shows or right after one closed, else the first delay. */
export function nextDelay(now: number, showing: boolean, warmUntil: number, first = FIRST_DELAY): number {
  return showing || now < warmUntil ? 0 : first;
}

export interface TooltipOptions {
  /** True when this element must get no tooltip now (it opens a hover preview, which says the same in full). */
  suppress?: (el: HTMLElement) => boolean;
  firstDelay?: number;
  warm?: number;
  now?: () => number;
}

/** Draws the page's tooltips; returns the uninstaller. One per page (each window is its own page). */
export function installTooltip(doc: Document, options: TooltipOptions = {}): () => void {
  const win = doc.defaultView!;
  const first = options.firstDelay ?? FIRST_DELAY;
  const warm = options.warm ?? WARM;
  const now = options.now ?? (() => win.performance.now());
  const tip = doc.createElement("div");
  tip.className = "tip";
  tip.id = "tip";
  tip.setAttribute("role", "tooltip");
  tip.setAttribute("aria-hidden", "true");
  doc.body.append(tip);
  let current: HTMLElement | null = null;
  let timer = 0;
  let warmUntil = 0;
  let showing = false;

  // the text of an element's tooltip, its `title` taken away so the system's cannot show too
  const take = (el: HTMLElement): string => {
    const title = el.getAttribute("title");
    if (title !== null) {
      el.dataset.tip = title;
      el.removeAttribute("title");
      // an icon-only control keeps a name for screen readers
      if (!el.getAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", title);
    }
    return el.dataset.tip ?? "";
  };

  const close = () => {
    win.clearTimeout(timer);
    if (showing) warmUntil = now() + warm;
    showing = false;
    tip.classList.remove("on");
    tip.setAttribute("aria-hidden", "true");
    if (current?.getAttribute("aria-describedby") === "tip") current.removeAttribute("aria-describedby");
    current = null;
  };

  const show = (el: HTMLElement, text: string, keyboard: boolean) => {
    if (!el.isConnected || current !== el) return;
    tip.textContent = text;
    tip.style.left = "0px";
    tip.style.top = "0px";
    const px = (n: number) => stylePx(doc, n);
    const t = el.getBoundingClientRect();
    const own = tip.getBoundingClientRect();
    const view = { w: px(win.innerWidth), h: px(win.innerHeight) };
    const at = placeTip({ x: px(t.left), y: px(t.top), w: px(t.width), h: px(t.height) }, { w: px(own.width), h: px(own.height) }, view);
    tip.style.left = `${at.x}px`;
    tip.style.top = `${at.y}px`;
    tip.style.setProperty("--ax", `${at.arrowX}px`);
    tip.dataset.side = at.side;
    tip.classList.add("on");
    tip.setAttribute("aria-hidden", "false");
    if (keyboard) el.setAttribute("aria-describedby", "tip");
    showing = true;
  };

  const arm = (el: HTMLElement | null, keyboard: boolean) => {
    if (el === current) return;
    const wasShowing = showing;
    close();
    if (!el || stylePx(doc, win.innerHeight) < MIN_VIEW_HEIGHT) return;
    // suppressed: no tooltip at all, the system's neither (its `title` taken too; owner, 2026-12-08: native
    // tooltips showed on the badges of a spell row with « Aperçu au survol » on)
    if (options.suppress?.(el)) {
      take(el);
      return;
    }
    const text = take(el);
    if (!text) return;
    current = el;
    const wait = keyboard ? 0 : nextDelay(now(), wasShowing, warmUntil, first);
    timer = win.setTimeout(() => show(el, text, keyboard), wait);
  };

  const target = (e: Event) => (e.target instanceof win.Element ? (e.target as Element).closest<HTMLElement>("[title],[data-tip]") : null);
  const over = (e: PointerEvent) => arm(target(e), false);
  const out = (e: PointerEvent) => {
    if (!current) return;
    const to = e.relatedTarget instanceof win.Element ? (e.relatedTarget as Element) : null;
    if (!to || !current.contains(to)) {
      if (!to || !to.closest("[title],[data-tip]")) close();
    }
  };
  const focusIn = (e: FocusEvent) => {
    const el = target(e);
    if (el && el.matches(":focus-visible")) arm(el, true);
  };
  const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  doc.addEventListener("pointerover", over);
  doc.addEventListener("pointerout", out);
  doc.addEventListener("pointerdown", close);
  doc.addEventListener("focusin", focusIn);
  doc.addEventListener("focusout", close);
  doc.addEventListener("keydown", key);
  doc.addEventListener("scroll", close, true);
  doc.addEventListener("wheel", close, { passive: true });
  win.addEventListener("blur", close);
  return () => {
    close();
    tip.remove();
    doc.removeEventListener("pointerover", over);
    doc.removeEventListener("pointerout", out);
    doc.removeEventListener("pointerdown", close);
    doc.removeEventListener("focusin", focusIn);
    doc.removeEventListener("focusout", close);
    doc.removeEventListener("keydown", key);
    doc.removeEventListener("scroll", close, true);
    doc.removeEventListener("wheel", close);
    win.removeEventListener("blur", close);
  };
}
