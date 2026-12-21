import { t } from "../i18n";
import { highlight } from "../findInList";
import { normalize } from "../search";
import { icon } from "./icons";

// « Chercher dans la fiche » (owner, 2026-12-21): a pinned sheet or a card's window searched from inside Dofight, as
// the webview's own find (Ctrl+F) is not there on every system. The text is highlighted where the sheet shows it, the
// match being looked at outlined; Enter goes to the next one, Shift+Enter back. Accents and case are ignored, as in
// « Filtrer les résultats ».

/** The search's button, in a pinned sheet's bar beside « Réduire » and the ✕. */
export const findButton = (): string =>
  `<button type="button" class="peek-find" title="${t("sheetFind.open")}" aria-label="${t("sheetFind.open")}" aria-expanded="false">${icon("search")}</button>`;

/** Its row, under the bar's title; shown once opened (styles.css). */
export const findRow = (): string =>
  `<div class="sheet-find" role="search" hidden><span class="find-ic" aria-hidden="true">${icon("search")}</span><input class="sheet-find-q" type="text" autocomplete="off" spellcheck="false" placeholder="${t("sheetFind.placeholder")}" aria-label="${t("sheetFind.placeholder")}"><span class="sheet-find-count" aria-live="polite"></span><button type="button" class="sheet-find-prev" title="${t("sheetFind.prev")}" aria-label="${t("sheetFind.prev")}">${icon("chevron")}</button><button type="button" class="sheet-find-next" title="${t("sheetFind.next")}" aria-label="${t("sheetFind.next")}">${icon("chevron")}</button><button type="button" class="sheet-find-close" title="${t("sheetFind.close")}" aria-label="${t("sheetFind.close")}">${icon("close")}</button></div>`;

/** The words of its button and row in the language now shown (the panel's language changed while it was open). */
export function findWords(bar: Element): void {
  const say = (sel: string, key: Parameters<typeof t>[0]) => {
    const el = bar.querySelector(sel);
    el?.setAttribute("title", t(key));
    el?.setAttribute("aria-label", t(key));
  };
  say(".peek-find", "sheetFind.open");
  say(".sheet-find-prev", "sheetFind.prev");
  say(".sheet-find-next", "sheetFind.next");
  say(".sheet-find-close", "sheetFind.close");
  const q = bar.querySelector<HTMLInputElement>(".sheet-find-q");
  q?.setAttribute("placeholder", t("sheetFind.placeholder"));
  q?.setAttribute("aria-label", t("sheetFind.placeholder"));
}

/** Takes the highlights out of `sheet`, its text as it was. */
export function clearMarks(sheet: HTMLElement): void {
  const marks = [...sheet.querySelectorAll("mark.hit")];
  for (const m of marks) m.replaceWith(sheet.ownerDocument.createTextNode(m.textContent ?? ""));
  if (marks.length) sheet.normalize();
  for (const d of sheet.querySelectorAll<HTMLDetailsElement>("details[data-found]")) {
    d.open = false;
    delete d.dataset.found;
  }
}

/** Highlights `query` in `sheet` (not in its bar) and returns the matches in reading order. A match folded under
 * « + N autres sorts » is shown, and folded back when the search no longer needs it. */
export function markSheet(sheet: HTMLElement, query: string): HTMLElement[] {
  clearMarks(sheet);
  if (!normalize(query).trim()) return [];
  highlight(sheet, query, ".peek-bar");
  for (const more of sheet.querySelectorAll<HTMLDetailsElement>("details")) {
    if (more.open || !more.querySelector("mark.hit")) continue;
    more.dataset.found = "1";
    more.open = true;
  }
  return [...sheet.querySelectorAll<HTMLElement>("mark.hit")];
}

/** The search of one sheet: what is typed, the matches, the one looked at. `sheet()` is the sheet now drawn (a card's
 * window draws a new element whenever the panel sends it again). */
export class SheetFind {
  private marks: HTMLElement[] = [];
  private at = 0;
  constructor(private readonly sheet: () => HTMLElement | null) {}

  private row = () => this.sheet()?.querySelector<HTMLElement>(":scope > .peek-bar .sheet-find") ?? null;
  private input = () => this.row()?.querySelector<HTMLInputElement>(".sheet-find-q") ?? null;

  get isOpen(): boolean {
    const row = this.row();
    return !!row && !row.hidden;
  }

  /** Shows its row, the cursor in it, what was typed selected. */
  open(): void {
    const row = this.row();
    if (!row) return;
    row.hidden = false;
    row.closest(".peek-bar")?.querySelector(".peek-find")?.setAttribute("aria-expanded", "true");
    const input = this.input()!;
    input.focus();
    input.select();
  }

  /** Hides its row and its highlights. */
  close(): void {
    const row = this.row();
    if (row) {
      row.hidden = true;
      row.closest(".peek-bar")?.querySelector(".peek-find")?.setAttribute("aria-expanded", "false");
      this.input()!.value = "";
    }
    this.run();
  }

  /** Looks for what is typed again: typed, or the sheet drawn again under it. The match looked at stays the same one
   * as far as it can (the same rank). */
  run(keep = false): void {
    const sheet = this.sheet();
    if (!sheet) return;
    const q = this.isOpen ? (this.input()?.value ?? "") : "";
    this.marks = markSheet(sheet, q);
    if (!keep) this.at = 0;
    this.at = Math.min(this.at, Math.max(0, this.marks.length - 1));
    this.show();
  }

  /** The next match (1) or the previous one (-1), going round. */
  step(by: 1 | -1): void {
    if (!this.marks.length) return;
    this.at = (this.at + by + this.marks.length) % this.marks.length;
    this.show();
  }

  private show(): void {
    this.marks.forEach((m, i) => m.classList.toggle("cur", i === this.at));
    const count = this.row()?.querySelector(".sheet-find-count");
    const q = this.input()?.value.trim();
    if (count) count.textContent = !q ? "" : this.marks.length ? t("sheetFind.count", { i: this.at + 1, n: this.marks.length }) : t("sheetFind.none");
    this.marks[this.at]?.scrollIntoView?.({ block: "nearest" });
  }
}
