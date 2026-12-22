/** Deductions hidden from the panel (owner, 2026-12-07: « Hide all deductions for now »).
 *
 * A card's `deductions` are advice the generator deduced from the game data, written word for word in a badge
 * parameter, the detail, the room's strategy or a mechanic sheet's point. Shown, they read as facts (the Founoroshi's
 * « One-shot · resté au CaC entre ses tours », which never happens in game). They stay in the data; the panel leaves
 * out every badge, sentence and point that writes one, confirmed or not. HIDE_DEDUCTIONS false brings them back. */
import { sentences } from "./render/html";
import type { Mechanic, MonsterSummary, RoomSummary, Snapshot, Tag } from "./types";
import type { Translations } from "./english";

export const HIDE_DEDUCTIONS = true;

/** A French text the hiding shortened: its English is the original's with the same sentences left out. */
export interface TextEdit {
  from: string;
  to: string;
  kept: number[];
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim().replace(/[.!]$/, "").toLowerCase();

/** Whether `text` writes one of `deduced` (the same words, or one holding the other; short texts only when equal). */
export function writes(text: string, deduced: string[]): boolean {
  const s = norm(text);
  return deduced.some((d) => {
    const n = norm(d);
    return s === n || (s.length >= 8 && n.length >= 8 && (s.includes(n) || n.includes(s)));
  });
}

function stripText(text: string, deduced: string[], edits: TextEdit[]): string {
  const list = sentences(text);
  const kept = list.map((s, i) => (writes(s, deduced) ? -1 : i)).filter((i) => i >= 0);
  if (kept.length === list.length) return text;
  const to = kept.map((i) => list[i]).join(" ");
  edits.push({ from: text, to, kept });
  return to;
}

const stripTags = (tags: Tag[], deduced: string[]): Tag[] => tags.filter((t) => !(t.param && writes(t.param, deduced)));

/** What a place's cards deduced: `base` the Avancé texts' deductions, `both` those and the Aventure ones. An Aventure
 * text is the base's with changes, so it may write either; a base text never writes an Aventure-only deduction. */
interface Deduced {
  base: string[];
  both: string[];
}

const noneDeduced = (): Deduced => ({ base: [], both: [] });
const joined = (a: Deduced, b: Deduced): Deduced => ({ base: [...a.base, ...b.base], both: [...a.both, ...b.both] });

/** A card's deductions: its base's and, apart, its Aventure block's (La Source, F21). */
const ofCard = (s: MonsterSummary): Deduced => {
  const base = (s.deductions ?? []).map((d) => d.text);
  return { base, both: [...base, ...(s.adventure?.deductions ?? []).map((d) => d.text)] };
};

function stripMonster(s: MonsterSummary, d: Deduced, edits: TextEdit[]): MonsterSummary {
  if (!d.both.length) return s;
  const tags = stripTags(s.tags, d.base);
  const detail = s.detail ? stripText(s.detail, d.base, edits) : s.detail;
  // La Source: its Aventure badges and detail, with the base's deductions and its own (F21)
  const a = s.adventure;
  const adventure = a && { ...a, ...(a.tags ? { tags: stripTags(a.tags, d.both) } : {}), ...(a.detail ? { detail: stripText(a.detail, d.both, edits) } : {}) };
  return { ...s, tags, ...(s.detail !== undefined ? { detail } : {}), ...(adventure ? { adventure } : {}) };
}

function stripRoom(r: RoomSummary, edits: TextEdit[], sheets: Map<string, Deduced>): RoomSummary {
  const all = Object.values(r.monsters).map(ofCard).reduce(joined, noneDeduced());
  const monsters: Record<string, MonsterSummary> = {};
  for (const [id, s] of Object.entries(r.monsters)) {
    monsters[id] = stripMonster(s, ofCard(s), edits);
    for (const key of s.mechanics ?? []) sheets.set(key, joined(sheets.get(key) ?? noneDeduced(), ofCard(s)));
  }
  for (const key of r.mechanics ?? []) sheets.set(key, joined(sheets.get(key) ?? noneDeduced(), all));
  const strategy = r.strategy && all.base.length ? stripText(r.strategy, all.base, edits) : r.strategy;
  const a = r.adventure;
  const adventure = a && { ...a, ...(a.strategy && all.both.length ? { strategy: stripText(a.strategy, all.both, edits) } : {}) };
  return { ...r, monsters, ...(r.strategy !== undefined ? { strategy } : {}), ...(adventure ? { adventure } : {}) };
}

/** The snapshot with every deduction left out, and the French texts it shortened (for the English, `withEdits`). */
export function hideDeductions(snap: Snapshot): { snap: Snapshot; edits: TextEdit[] } {
  const edits: TextEdit[] = [];
  if (!HIDE_DEDUCTIONS) return { snap, edits };
  const sheets = new Map<string, Deduced>();
  const summaries = new Map([...snap.summaries].map(([id, r]) => [id, stripRoom(r, edits, sheets)]));
  const zoneSummaries = snap.zoneSummaries && new Map([...snap.zoneSummaries].map(([z, r]) => [z, stripRoom(r, edits, sheets)]));
  const monsterSummaries = snap.monsterSummaries && new Map([...snap.monsterSummaries].map(([id, s]) => {
    for (const key of s.mechanics ?? []) sheets.set(key, joined(sheets.get(key) ?? noneDeduced(), ofCard(s)));
    return [id, stripMonster(s, ofCard(s), edits)];
  }));
  const mechanics = snap.mechanics && new Map([...snap.mechanics].map(([key, m]): [string, Mechanic] => {
    const deduced = sheets.get(key);
    if (!deduced?.both.length) return [key, m];
    const adventure = m.adventure?.points ? { adventure: { ...m.adventure, points: m.adventure.points.filter((p) => !writes(p, deduced.both)) } } : {};
    return [key, { ...m, points: m.points.filter((p) => !writes(p, deduced.base)), ...adventure }];
  }));
  return { snap: { ...snap, summaries, ...(zoneSummaries ? { zoneSummaries } : {}), ...(monsterSummaries ? { monsterSummaries } : {}), ...(mechanics ? { mechanics } : {}) }, edits };
}

/** The English of each shortened text: the original's English with the same sentences kept, when both split alike;
 * otherwise none (the panel then shows the French, as for any text with no English). */
export function withEdits(t: Translations, edits: TextEdit[]): Translations {
  const text = { ...t.text };
  for (const e of edits) {
    const en = text[e.from];
    if (!en || text[e.to]) continue;
    const list = sentences(en);
    if (list.length === sentences(e.from).length) text[e.to] = e.kept.map((i) => list[i]).join(" ");
  }
  return { ...t, text };
}
