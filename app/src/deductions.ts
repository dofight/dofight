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

function stripMonster(s: MonsterSummary, deduced: string[], edits: TextEdit[]): MonsterSummary {
  if (!deduced.length) return s;
  const tags = stripTags(s.tags, deduced);
  const detail = s.detail ? stripText(s.detail, deduced, edits) : s.detail;
  // La Source: its Aventure badges and detail, the same way (F21)
  const a = s.adventure;
  const adventure = a && { ...a, ...(a.tags ? { tags: stripTags(a.tags, deduced) } : {}), ...(a.detail ? { detail: stripText(a.detail, deduced, edits) } : {}) };
  return { ...s, tags, ...(s.detail !== undefined ? { detail } : {}), ...(adventure ? { adventure } : {}) };
}

/** A card's deductions: its base's and its Aventure block's (La Source, F21), each hidden wherever it is written. */
const ofCard = (s: MonsterSummary) => [...(s.deductions ?? []), ...(s.adventure?.deductions ?? [])].map((d) => d.text);

function stripRoom(r: RoomSummary, edits: TextEdit[], sheets: Map<string, string[]>): RoomSummary {
  const all = Object.values(r.monsters).flatMap(ofCard);
  const monsters: Record<string, MonsterSummary> = {};
  for (const [id, s] of Object.entries(r.monsters)) {
    monsters[id] = stripMonster(s, ofCard(s), edits);
    for (const key of s.mechanics ?? []) sheets.set(key, [...(sheets.get(key) ?? []), ...ofCard(s)]);
  }
  for (const key of r.mechanics ?? []) sheets.set(key, [...(sheets.get(key) ?? []), ...all]);
  const strategy = r.strategy && all.length ? stripText(r.strategy, all, edits) : r.strategy;
  const a = r.adventure;
  const adventure = a && { ...a, ...(a.strategy && all.length ? { strategy: stripText(a.strategy, all, edits) } : {}) };
  return { ...r, monsters, ...(r.strategy !== undefined ? { strategy } : {}), ...(adventure ? { adventure } : {}) };
}

/** The snapshot with every deduction left out, and the French texts it shortened (for the English, `withEdits`). */
export function hideDeductions(snap: Snapshot): { snap: Snapshot; edits: TextEdit[] } {
  const edits: TextEdit[] = [];
  if (!HIDE_DEDUCTIONS) return { snap, edits };
  const sheets = new Map<string, string[]>();
  const summaries = new Map([...snap.summaries].map(([id, r]) => [id, stripRoom(r, edits, sheets)]));
  const zoneSummaries = snap.zoneSummaries && new Map([...snap.zoneSummaries].map(([z, r]) => [z, stripRoom(r, edits, sheets)]));
  const monsterSummaries = snap.monsterSummaries && new Map([...snap.monsterSummaries].map(([id, s]) => {
    for (const key of s.mechanics ?? []) sheets.set(key, [...(sheets.get(key) ?? []), ...ofCard(s)]);
    return [id, stripMonster(s, ofCard(s), edits)];
  }));
  const mechanics = snap.mechanics && new Map([...snap.mechanics].map(([key, m]): [string, Mechanic] => {
    const deduced = sheets.get(key) ?? [];
    if (!deduced.length) return [key, m];
    const adventure = m.adventure?.points ? { adventure: { ...m.adventure, points: m.adventure.points.filter((p) => !writes(p, deduced)) } } : {};
    return [key, { ...m, points: m.points.filter((p) => !writes(p, deduced)), ...adventure }];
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
