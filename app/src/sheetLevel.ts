/** A spell's sheet that follows the level of the card it was opened from (owner, 2026-12-12): the monster as the
 * panel shows it, the same spell found again when the grade changes its spell levels, and the sheet's effects
 * replaced in place (the side window keeps its size and place). */
import { inMode, type SourceMode } from "./sourceMode";
import { clampSonge, SONGE_MAX, SONGE_MIN, type CardLevel } from "./levels";
import { patchStats } from "./render/monster";
import type { Monster, Spell } from "./types";

/** The monster as its card shows it in `mode` (sourceMode.ts `modeAt`): a La Source monster is its Aventure self or its
 * Avancé one; any other monster is itself. */
export function shownMonster(m: Monster, mode: SourceMode): Monster {
  return m.adventure ? ({ ...inMode(m, mode), ...(mode === "aventure" ? { aventure: true } : {}) } as Monster) : m;
}

/** The game spell a spell key stands for (a level other than its last is grade × 1,000,000 + id). */
const gameSpell = (key: number, spells: Map<number, Spell>) => spells.get(key)?.spellId ?? key;

/** In a card's redrawn spells, the button of the same game spell as `oldKey` (at its new level); null when the new
 * grade has no such spell. */
export function retarget(box: ParentNode, oldKey: number, spells: Map<number, Spell>): HTMLElement | null {
  const want = gameSpell(oldKey, spells);
  for (const b of box.querySelectorAll<HTMLElement>(".sp[data-spell]")) {
    if (gameSpell(Number(b.dataset.spell), spells) === want) return b;
  }
  return null;
}

/** A shown sheet's effects replaced by those of `html` (the same sheet at another level); false when either has
 * none (then the whole sheet is drawn again). */
export function updateEffects(page: ParentNode, html: string): boolean {
  const old = page.querySelector(".effs");
  const holder = document.createElement("div");
  holder.innerHTML = html;
  const fresh = holder.querySelector(".effs");
  if (!old || !fresh) return false;
  old.replaceWith(fresh);
  return true;
}

/** The level a card's chip or Songes field asks for (`grade`: a chip, `value` its grade's place; else the field's
 * text), the same in the panel, a card's window and a stats sheet. null when nothing changes: a grade the monster
 * does not have, or a typed level outside the Songes ones before the field is left (« 6 » on the way to « 60 »);
 * once left (`commit`), the level is clamped. */
export function askedLevel(m: Monster, grade: boolean, value: string, commit: boolean): CardLevel | null {
  if (grade) {
    const index = Number(value);
    return m.grades?.[index] ? { kind: "grade", index } : null;
  }
  const typed = Number(value);
  if (!commit && !(typed >= SONGE_MIN && typed <= SONGE_MAX)) return null;
  return { kind: "songe", level: clampSonge(value) };
}

/** A shown stats sheet (F18) replaced by `html`, the same monster's at another level, in place: its values and its
 * note are the new drawing's, its level line is patched (patchStats: the chip clicked stays the same element, checked
 * as the new drawing says), the Songes field being typed in keeps what is typed, and its bar stays. false when no
 * stats sheet is shown (then the whole sheet is drawn again). */
export function updateStatSheet(page: ParentNode, html: string): boolean {
  const old = page.querySelector<HTMLElement>(".statsheet");
  const holder = document.createElement("div");
  holder.innerHTML = html;
  const fresh = holder.querySelector<HTMLElement>(".statsheet");
  if (!old || !fresh) return false;
  const oldLvl = old.querySelector<HTMLElement>(".lvl.stats");
  const newLvl = fresh.querySelector<HTMLElement>(".lvl.stats");
  if (oldLvl && newLvl) {
    const typing = oldLvl.querySelector<HTMLInputElement>('input[type="number"]');
    const focused = typing && typing.ownerDocument.activeElement === typing ? typing.value : null;
    patchStats(oldLvl, newLvl.outerHTML);
    if (focused !== null && typing!.isConnected) typing!.value = focused;
  }
  const groups = old.querySelector(".sgroups");
  const freshGroups = fresh.querySelector(".sgroups");
  if (groups && freshGroups) groups.replaceWith(freshGroups);
  old.querySelector(".srefnote")?.remove();
  const note = fresh.querySelector(".srefnote");
  if (note) old.append(note);
  return true;
}
