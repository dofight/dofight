/** A monster's stats at one level: one of its grades, or in the Songes any level, scaled by the game data's
 * scaling (its reference grade and a ratio per characteristic). */
import type { Combat, Grade, Monster, Scale } from "./types";

/** The card's level: one of its grades, by its place (several grades often share a level: the Gelée Royale
 * Bleuet's five are all level 60), or a Songes level (null: none read for sure, the card keeps its ranges). */
export type CardLevel = { kind: "grade"; index: number } | { kind: "songe"; level: number | null };
/** What the card shows at a level. */
export type LevelStats = Grade;

/** The Songes levels the scaling holds for: below 50 it runs away (a Bouftou at level 1 would have 670,000 HP). */
export const SONGE_MIN = 50;
export const SONGE_MAX = 9999;

/** HP as the game shows it in the Songes: floored to ten (the game's bestiary at level 200: the Chafer Rōnin's
 * 13,671.8 shows 13,670, the Tofu Royal's 11,467.6 shows 11,460; owner's screenshots, 2026-12-17). It was rounded to
 * two significant figures (14,000 and 11,000), as the code the formula was read from did. Under ten, floored. */
export function songeHp(raw: number): number {
  return Math.max(1, raw < 10 ? Math.floor(raw) : Math.floor(raw / 10) * 10);
}

/** The level the scaling of the characteristics is computed at: the level itself, but past 200 (past the reference
 * level when it is higher) the same slower climb as the HP, 0.4 per level. Not checked on the game's screens: every
 * sample is at level 200, where the two agree. */
function statLevel(scale: Scale, level: number): number {
  const base = Math.max(200, scale.level);
  return level > base ? base + 0.4 * (level - base) : level;
}

/** The game's factor for a characteristic above the reference level (the client's luaformula 5, for Force,
 * Intelligence, Chance, Agilité, Sagesse and Puissance): a characteristic is 7 + q × the reference grade's value,
 * q = L^1.26 / (7 + ref^1.26). The game's bestiary in a Songe of level 200 (owner's screenshots, 2026-12-17) shows 17
 * monsters, references 30 to 190: their Initiative, 7 + q × (its bonus + the four characteristics), is exact for all
 * 17. The ratios of the game data (Scale.ratios) give the same shape but not the game's numbers: they stay only for a
 * scaling without the reference grade's characteristics. */
export function songeFactor(scale: Scale, level: number): number {
  return statLevel(scale, level) ** 1.26 / (7 + scale.level ** 1.26);
}

/** A monster scaled to a Songes level. At or below its reference grade's level, that grade as it is: the game's
 * bestiary in a Songe of level 200 shows the Terristocrate, Poulpée and Frimar (reference 212) with their grade's
 * 6,600 HP, 850 Agilité and 3,400 Initiative, where the ratios gave 744 and 1,576 (owner, 2026-12-17). Above it, HP
 * floored to ten, PA and PM as they were (they match every screenshot), Initiative by songeFactor. */
export function songeStats(scale: Scale, level: number): LevelStats {
  const stat = (ratio: number, at: number) => Math.round(ratio * at ** 1.26 + 7);
  const { str, int, cha, agi } = scale.ratios;
  const c = scale.combat;
  if (level <= scale.level) {
    const init = scale.initBonus + (c ? c.str + c.int + c.cha + c.agi
      : stat(str, scale.level) + stat(int, scale.level) + stat(cha, scale.level) + stat(agi, scale.level));
    return { level, hp: scale.hp, ap: scale.ap, mp: scale.mp, res: scale.res, init, ...(c ? { combat: c } : {}) };
  }
  const reference = scale.level;
  const base = Math.max(200, reference);
  const effective = base + 0.4 * (level - base);
  const hp = songeHp(scale.hp * (effective / reference) ** 1.625);
  const bonus = reference < 200 ? Math.round((200 - reference) / 50) : 0;
  const at = statLevel(scale, level);
  const init = c ? Math.round(7 + songeFactor(scale, level) * (scale.initBonus + c.str + c.int + c.cha + c.agi))
    : scale.initBonus + stat(str, at) + stat(int, at) + stat(cha, at) + stat(agi, at);
  return { level, hp, ap: scale.ap + bonus, mp: scale.mp + bonus, res: scale.res, init };
}

/** The grade a card shows by default: the lowest level, the first of equals (the game's grade 1 when grades share a
 * level), the one met most often (owner, 2026-12-15: « grade minimum, idem pour les lvl des mobs »). It was the top
 * grade; a grade the player clicks, or one read on screen, still wins (CardLevel). */
export function defaultGrade(grades: Grade[]): number {
  let best = 0;
  grades.forEach((g, i) => {
    if (g.level < grades[best].level) best = i;
  });
  return best;
}

/** What makes a grade: the whole of it, its other characteristics (`more`) and its spells included, the same
 * whatever order its fields were written in; no `more` is the same as an empty one (all 0). */
export function gradeKey(g: Grade): string {
  const res = (r: Record<string, number>) => Object.keys(r).sort().map((k) => [k, r[k]]);
  const c = g.combat;
  return JSON.stringify([g.level, g.hp, g.init, g.ap, g.mp, res(g.res),
    c ? [c.str, c.int, c.cha, c.agi, c.power, c.fixed, c.heal, c.crit, res(c.flat)] : null,
    Object.entries(g.more ?? {}).filter(([, v]) => v !== 0).sort(([a], [b]) => Number(a) - Number(b)), g.spellIds ?? null]);
}

/** The grades worth a choice: one of each set of identical grades (the first), in order. 2,175 monsters have only
 * identical grades: nothing changes from one to the other, so their card offers no choice (Fable's review,
 * 2026-12-12). The whole grade is compared, its other characteristics included (owner, 2026-12-17: « il faut
 * conserver les grades différents puisque ça modifie les stats »): 36 monsters have grades that differ only there. */
export function distinctGrades(grades: Grade[]): number[] {
  const seen = new Set<string>();
  return grades.flatMap((g, i) => {
    const key = gradeKey(g);
    if (seen.has(key)) return [];
    seen.add(key);
    return [i];
  });
}

/** The grade a level read on screen stands for: only when exactly one grade has it. */
export function gradeOfLevel(grades: Grade[], level: number): number | null {
  const at = grades.flatMap((g, i) => (g.level === level ? [i] : []));
  return at.length === 1 ? at[0] : null;
}

/** The grade a stored index stands for. In La Source a card's level is kept by place, and the Aventure and Avancé
 * monsters do not have the same number of grades: an index past the shown ones is the last grade, not nothing. */
const gradeAt = (grades: Grade[], index: number): Grade | undefined => grades[Math.min(index, grades.length - 1)];

/** The level a card shows, for « Partager » (main.ts): its Songes level as set, or its grade's, read from the monster
 * as the card shows it (sheetLevel.ts `shownMonster`) and clamped to its grades as `cardStats` is; undefined when no
 * level is known. */
export function shownLevel(m: Pick<Monster, "grades"> | undefined, at: CardLevel): number | null | undefined {
  if (at.kind === "songe") return at.level;
  return m?.grades?.length ? gradeAt(m.grades, at.index)?.level : undefined;
}

/** The stats a card shows at its level; null when there is no sure one (the card keeps its ranges). By default,
 * the lowest grade (defaultGrade). */
export function cardStats(m: Pick<Monster, "grades" | "scale">, at: CardLevel | undefined): LevelStats | null {
  const grades = m.grades ?? [];
  if (!grades.length && at?.kind !== "songe") return null;
  if (!at) return grades[defaultGrade(grades)];
  if (at.kind === "grade") return gradeAt(grades, at.index) ?? null;
  if (at.level === null || !m.scale) return null;
  const stats = songeStats(m.scale, Math.min(SONGE_MAX, Math.max(SONGE_MIN, at.level)));
  // the Songes start from the reference grade: its spell levels
  return m.scale.spellIds ? { ...stats, spellIds: m.scale.spellIds } : stats;
}

/** What a card's damage is computed with at its level (damage.ts): a grade's characteristics, multipliers 1; at a
 * Songes level, the reference grade's at or below its level, the game's scaling above it: the four characteristics
 * 7 + q × the reference grade's (songeFactor), Puissance 2 per level past the reference, fixed damage 1 per 5 levels
 * in every element, and two multipliers (fixed damage, then the total). Null when no level is sure or the monster
 * has no characteristics. */
export interface CardCombat {
  combat: Combat;
  level: number;
  flatMult: number;
  finalMult: number;
}

export function cardCombat(m: Pick<Monster, "grades" | "scale" | "aventure">, at: CardLevel | undefined): CardCombat | null {
  // La Source's Aventure card has no level to show (its grade is a fixed stand-in): no computed numbers, the base ones
  if (m.aventure) return null;
  if (at?.kind !== "songe") {
    const grades = m.grades ?? [];
    const g = at ? gradeAt(grades, at.index) : grades[defaultGrade(grades)];
    return g?.combat ? { combat: g.combat, level: g.level, flatMult: 1, finalMult: 1 } : null;
  }
  const scale = m.scale;
  if (at.level === null || !scale?.combat) return null;
  const level = Math.min(SONGE_MAX, Math.max(SONGE_MIN, at.level));
  // at or below the reference grade's level, that grade as it is (songeStats)
  if (level <= scale.level) return { combat: scale.combat, level, flatMult: 1, finalMult: 1 };
  const reference = scale.level;
  const delta = level - reference;
  const q = songeFactor(scale, level);
  const stat = (v: number) => Math.round(7 + q * v);
  const flat = Math.round(delta / 5);
  const c = scale.combat;
  return {
    combat: {
      ...c, str: stat(c.str), int: stat(c.int), cha: stat(c.cha), agi: stat(c.agi),
      power: 2 * delta, fixed: 0, flat: { n: flat, e: flat, f: flat, w: flat, a: flat },
    },
    level,
    flatMult: 1 + Math.round(delta / 20) / 100,
    finalMult: 1 + Math.max(0, Math.round((200 - reference) / 4)) / 100,
  };
}

/** The ids of the characteristics only the stats sheet shows (`Grade.more`, private/tools/client_snapshot.py
 * MORE_STATS). */
export const MORE_IDS = [19, 26, 11, 12, 18, 79, 78, 82, 27, 83, 28, 84, 50, 70, 69, 58, 54, 55, 56, 57, 87, 85];
/** Those the Songes level is not known to change: no screenshot shows them above the reference level, so the sheet
 * gives the reference grade's value, marked « * » (Portée, Invocations, Vitalité, Coups critiques, Renvoi, Pièges).
 * The fixed resistances (54 to 58) are not scaled either, and that is checked (the Chafer Rōnin's 9/15/12/9/7 at
 * level 200): not marked. */
export const UNSCALED_IDS = [19, 26, 11, 18, 50, 70, 69];
/** Those the game scales like a bonus characteristic, sign kept: ±(7 + q × |value|), 0 staying 0 (Dommages and
 * Résistance Poussée, Résistance critiques). One sample: the Chafer Rōnin's Résistance Poussée -40 shows -292 at
 * level 200. Marked « ≈ » with the derived ones. */
const BONUS_IDS = [84, 85, 87];

/** A grade's own characteristics by the game's id (data/snapshot/characteristics.json); combat ones apart. */
const GRADE_IDS: Record<number, (g: Grade) => number> = {
  0: (g) => g.hp, 1: (g) => g.ap, 23: (g) => g.mp, 44: (g) => g.init,
  37: (g) => g.res.n, 33: (g) => g.res.e, 34: (g) => g.res.f, 35: (g) => g.res.w, 36: (g) => g.res.a,
};
const COMBAT_IDS: Record<number, (c: Combat) => number> = {
  10: (c) => c.str, 15: (c) => c.int, 13: (c) => c.cha, 14: (c) => c.agi, 25: (c) => c.power, 16: (c) => c.fixed,
  49: (c) => c.heal, 86: (c) => c.crit, 92: (c) => c.flat.n, 88: (c) => c.flat.e, 89: (c) => c.flat.f,
  90: (c) => c.flat.w, 91: (c) => c.flat.a,
};

/** The characteristics the game shows derived, not as the data holds them (owner, 2026-12-17: « peut-être qu'il faut
 * les calculer »): the grade's bonus plus a tenth of Agilité (Tacle, Fuite) or of Sagesse (Retrait and Esquive PA/PM),
 * floored. Checked on the game's bestiary: the Tofu Royal's grade 1 (Agilité 700, Sagesse 600, Esquive PA bonus -18)
 * shows Tacle 70, Esquive PA 42; the Terristocrate's, Poulpée's and Frimar's grade 5 agree too. */
export const DERIVED_IDS: Record<number, "agi" | "wis"> = { 79: "agi", 78: "agi", 82: "wis", 83: "wis", 27: "wis", 28: "wis" };
const WISDOM = 12;

/** A characteristic of the stats sheet above the reference level, by songeFactor's q, from the reference grade's
 * values; undefined for one the scaling does not reach (the reference grade's value). Sagesse 7 + q × the reference
 * grade's. The derived ones, the bonus and the characteristic each scaled (7 + q × the bonus, plus a tenth of
 * 7 + q × Agilité or Sagesse), floored: within 1 of the game for all 17 monsters of the screenshots (28 of 65 exact;
 * the game rounds each part first, and the order it does so in is not found). */
function scaledMore(id: number, q: number, scale: Scale): number | undefined {
  const more = scale.more ?? {};
  const bonus = more[id] ?? 0;
  if (id === WISDOM) return Math.round(7 + q * bonus);
  const from = DERIVED_IDS[id];
  if (from) {
    const base = from === "agi" ? scale.combat?.agi ?? 0 : more[WISDOM] ?? 0;
    return Math.floor(7.7 + q * (bonus + base / 10));
  }
  if (BONUS_IDS.includes(id)) return bonus === 0 ? 0 : Math.sign(bonus) * Math.round(7 + q * Math.abs(bonus));
  return undefined;
}

function valueOf(id: number, g: Grade, combat: Combat | undefined, more: Record<number, number> | undefined): number {
  if (id in GRADE_IDS) return GRADE_IDS[id](g);
  if (id in COMBAT_IDS) return combat ? COMBAT_IDS[id](combat) : 0;
  const bonus = more?.[id] ?? 0;
  const from = DERIVED_IDS[id];
  if (!from) return bonus;
  const base = from === "agi" ? combat?.agi ?? 0 : more?.[WISDOM] ?? 0;
  return Math.floor(bonus + base / 10);
}

/** What the stats sheet shows at the card's level: `value(id)`, a characteristic by the game's id (0 for one the
 * grade lacks; DERIVED_IDS as the game computes them), one number, or [min, max] over the grades when no level is sure (the card's ranges); `reference`,
 * the ids whose value is the reference grade's (at a Songes level: UNSCALED_IDS, marked « * »); `approx`, the ids
 * computed within 1 of the game (above the reference level: DERIVED_IDS and BONUS_IDS, marked « ≈ »); `level`, null
 * when none is sure. Built on cardStats and cardCombat, so the sheet and the card always agree. Null when there is
 * nothing to show (no grade; a Songes level without a scaling). */
export interface SheetStats {
  level: number | null;
  value: (id: number) => number | [number, number];
  reference: Set<number>;
  approx: Set<number>;
}

export function sheetStats(m: Pick<Monster, "grades" | "scale">, at: CardLevel | undefined): SheetStats | null {
  const stats = cardStats(m, at);
  if (stats) {
    const songe = at?.kind === "songe";
    const combat = cardCombat(m, at)?.combat ?? stats.combat;
    const more = songe ? m.scale?.more : stats.more;
    // at or below the reference level the reference grade is shown as it is, so the derived values are the game's;
    // above it the game scales the other characteristics too (scaledMore)
    const scale = songe ? m.scale : undefined;
    const q = scale && stats.level > scale.level ? songeFactor(scale, stats.level) : null;
    const value = (id: number) => (q !== null && scale ? scaledMore(id, q, scale) : undefined) ?? valueOf(id, stats, combat, more);
    const approx = q !== null ? [...Object.keys(DERIVED_IDS).map(Number), ...BONUS_IDS] : [];
    return { level: stats.level, value, reference: new Set(songe ? UNSCALED_IDS : []), approx: new Set(approx) };
  }
  const grades = m.grades ?? [];
  if (!grades.length || at?.kind !== "songe" || at.level !== null) return null;
  return {
    level: null,
    value: (id) => {
      const all = grades.map((g) => valueOf(id, g, g.combat, g.more));
      const [lo, hi] = [Math.min(...all), Math.max(...all)];
      return lo === hi ? lo : [lo, hi];
    },
    reference: new Set(),
    approx: new Set(),
  };
}

/** What the player typed in the Songes field: a level within the Songes ones, null when it is no number. */
export function clampSonge(text: string): number | null {
  const n = Number(text.trim());
  if (!text.trim() || !Number.isFinite(n)) return null;
  return Math.min(SONGE_MAX, Math.max(SONGE_MIN, Math.round(n)));
}

/** The level a card takes from a group tooltip: in a Songe a Songes level (under the Songes ones it is a
 * misreading, « (6) » for « (68) »: none); outside one (Songe mode on in the world) a grade, when exactly one has
 * that level; undefined: the card keeps its default. */
export function readLevel(level: number | null, dreaming: boolean, grades: Grade[]): CardLevel | undefined {
  if (dreaming) return { kind: "songe", level: level !== null && level >= SONGE_MIN ? level : null };
  const index = level === null ? null : gradeOfLevel(grades, level);
  return index === null ? undefined : { kind: "grade", index };
}
