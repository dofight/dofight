import { kindName, t } from "./i18n";
import type { Monster, Snapshot } from "./types";

export type ResultKind = "dungeon" | "subarea" | "monster";

export interface Result {
  kind: ResultKind;
  label: string;
  info: string;
  dungeonId?: number;
  subarea?: string;
  monsterId?: number;
}

export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** 0 = no match; a substring match scores 100 minus its position, letters in order score at most 50. */
export function score(text: string, query: string): number {
  const t = normalize(text);
  const q = normalize(query).trim();
  if (!q) return 0;
  const at = t.indexOf(q);
  if (at >= 0) return 100 - Math.min(at, 49);
  let j = 0;
  let gaps = 0;
  for (const c of t) {
    if (c === q[j]) j++;
    else if (j > 0) gaps++;
    if (j === q.length) return Math.max(1, 50 - gaps);
  }
  // typos: closest stretch of the text within a small edit distance
  const allowed = Math.max(1, Math.floor(q.length / 5));
  let best = Infinity;
  for (let len = q.length - 1; len <= q.length + 1; len++) {
    for (let i = 0; i + len <= t.length; i++) best = Math.min(best, editDistance(t.slice(i, i + len), q));
  }
  return best <= allowed ? 40 - 10 * best : 0;
}

export function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export function levelRange(m: Monster): string {
  return m.levelMin === m.levelMax ? t("monster.level", { level: m.levelMax }) : t("monster.levels", { min: m.levelMin, max: m.levelMax });
}

const MIN_FUZZY = 20;
/** The whole name typed: above every name that only holds it, and their dungeons (« Hin » came 13th behind
 * « Shin Larve » and its dungeon, owner, 2026-11-22). */
const EXACT = 60;

/** The order (UX review, owner, 2026-12-24: « bouf » gave the Bouftou 8th, behind five dungeons that hold a monster so
 * named): the dungeons with a word of their name starting as typed, the sub-areas, the monsters whose name starts so,
 * then the dungeons that hold one. A dungeon's name with the letters only inside a word ranks as any other name. */
const startsWord = (name: string, typed: string): boolean => ` ${normalize(name).replace(/[^a-z0-9]+/g, " ")}`.includes(` ${typed.replace(/[^a-z0-9]+/g, " ")}`);
const PREFIX = 5;
/** Above a monster whose whole name was typed (« comte harebourg »: the dungeon, then the Comte). */
const DUNGEON_WORD = 170;

/** « Archimonstre · », « Avis de recherche · »… before the level of a monster that is not the zone's own; "" for a normal one. */
const kindLabel = (kind: NonNullable<Monster["kind"]>): string => (kindName(kind) ? `${kindName(kind)} · ` : "");

/** How many results the search box lists: about 8 show, the rest scroll inside the list (owner, 2026-11-22: a short
 * name matched more than 8 and the one wanted was cut off). */
export const SEARCH_LIMIT = 30;

export function search(s: Snapshot, query: string, limit = SEARCH_LIMIT): (Result & { score?: number })[] {
  if (!query.trim()) return [];
  const scored: (Result & { score: number })[] = [];
  const typed = normalize(query).trim();
  const exact = (name: string) => (normalize(name) === typed ? EXACT : 0);
  const subareas = new Set<string>();

  for (const d of s.dungeons.values()) {
    const sc = score(d.name, query);
    if (sc >= MIN_FUZZY) scored.push({ kind: "dungeon", label: d.name, info: t("monster.level", { level: d.level }), dungeonId: d.id, score: (startsWord(d.name, typed) ? DUNGEON_WORD + sc / 100 : sc <= 50 ? sc + 20 : sc) + exact(d.name) });
  }
  for (const m of s.monsters.values()) {
    m.subareas.forEach((a) => subareas.add(a));
    const sc = score(m.name, query);
    if (sc < MIN_FUZZY) continue;
    // a monster met in several dungeons (Servitude: its own, Fers de la Tyrannie, and the Tempête de l'Eliocalypse):
    // the one it heads (first of its monsters) first
    const dungeons = m.dungeonIds
      .map((id) => s.dungeons.get(id))
      .filter((d): d is NonNullable<typeof d> => !!d)
      .sort((a, b) => Number(b.monsterIds[0] === m.id) - Number(a.monsterIds[0] === m.id));
    const where = dungeons[0]?.name ?? m.subareas[0];
    const tag = kindLabel(m.kind ?? "normal");
    const info = tag + (where ? `${levelRange(m)} · ${where}` : levelRange(m));
    // normal monsters first, then expedition and wanted-poster versions of the same name
    const own = sc + (sc === 100 ? PREFIX : 0) - (m.kind && m.kind !== "normal" ? 5 : 0);
    scored.push({ kind: "monster", label: m.name, info, monsterId: m.id, score: own + exact(m.name) });
    // its dungeons right after the monsters named as typed
    dungeons.forEach((dungeon, i) => {
      if (sc < 50) return;
      const score = sc - 0.5 + exact(m.name) - i * 0.01;
      // already found by its own name (« Autel de la Déchireuse »): the better of the two
      const found = scored.find((r) => r.kind === "dungeon" && r.dungeonId === dungeon.id);
      if (found) found.score = Math.max(found.score, score);
      else scored.push({ kind: "dungeon", label: dungeon.name, info: t("search.contains", { name: m.name }), dungeonId: dungeon.id, score });
    });
  }
  const dungeonNames = new Set([...s.dungeons.values()].map((d) => normalize(d.name)));
  for (const a of subareas) {
    if (dungeonNames.has(normalize(a))) continue; // a dungeon's sub-area has the dungeon's name
    if (s.travel?.dungeonZones?.[a] !== undefined) continue; // made of a dungeon's rooms: the dungeon is the result
    const sc = score(a, query);
    // its area (« Amakna », « Île de Frigost »), which tells two zones apart better than « sous-zone »
    if (sc >= MIN_FUZZY) scored.push({ kind: "subarea", label: a, info: s.areas?.get(a) ?? "", subarea: a, score: sc + 10 + exact(a) });
  }
  return scored
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map(({ score: _s, ...r }) => r);
}
