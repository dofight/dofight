/** How a monster's spells reach you: their range and its shape under each spell, and their order, the furthest reaching
 * first (walking with all its PM, then casting at its longest range, its area reaching further still; owner,
 * 2026-11-09: to pick where to end a turn). Walls, obstacles and line of sight are not counted. */
import { t, type Key } from "./i18n";
import type { IconName } from "./render/icons";
import { parseZone } from "./render/zone";
import type { Spell, SpellEffect, SpellGate } from "./types";

/** An effect that can land on a player: aimed at the enemies (or everyone), and not the monster summoning. */
const onYou = (e: SpellEffect) => (e.target === undefined || e.target === "enemies" || e.target === "all") &&
  !e.text.startsWith("Invoque");

/** A spell that can touch you (a hit, a removal, a state…); buffs, self heals and summons cannot. */
export const touchesYou = (sp: Spell): boolean => sp.effects.some(onYou);

/** How many cells an effect's area adds beyond the cell aimed at (Infinity: the whole map). */
function areaReach(zone: string | null | undefined): number {
  if (zone === "toute la carte") return Infinity;
  const z = parseZone(zone);
  if (!z) return 0;
  if (z.shape.endsWith("-inversé") || z.size >= 60) return Infinity;
  return z.shape === "rectangle" ? Math.max(z.size, z.second || 1) : z.size;
}

/** The area that reaches furthest among the effects that land on you, else any; null when there is none. */
export function mainZone(sp: Spell): string | null {
  const own = sp.effects.filter(onYou);
  const list = (own.length ? own : sp.effects).filter((e) => e.zone);
  return list.reduce<string | null>((best, e) => (best === null || areaReach(e.zone) > areaReach(best) ? e.zone! : best), null);
}

/** Cells from the monster where this spell can still touch you this turn; null when it cannot touch you. */
export function spellReach(sp: Spell, mp: number): number | null {
  if (!touchesYou(sp)) return null;
  const area = Math.max(0, ...sp.effects.filter(onYou).map((e) => areaReach(e.zone)));
  return mp + sp.rangeMax + area;
}

/** A monster's spells in the order its card lists them (owner, 2026-11-26): the damage first, then the moves (push,
 * pull, teleport, swap — the monster's own as well: it changes where it can hit from next), then the rest that can
 * touch you; each group the furthest reaching first. `calm`: what cannot touch you nor move anyone (a buff, a summon),
 * in the game's own order. */
export function spellOrder(spells: Spell[], mp: number): { listed: Spell[]; calm: Spell[] } {
  const damage = (s: Spell) => s.categories.some((c) => c.startsWith("dmg_")) && touchesYou(s);
  const move = (s: Spell) => s.categories.includes("move");
  // a move on itself has no reach on you: how far it can go, its PM and its range
  const reach = (s: Spell) => spellReach(s, mp) ?? mp + s.rangeMax;
  const byReach = (list: Spell[]) => [...list].sort((a, b) => reach(b) - reach(a));
  const dmg = spells.filter(damage);
  const moves = spells.filter((s) => !damage(s) && move(s));
  const other = spells.filter((s) => !damage(s) && !move(s) && touchesYou(s));
  const calm = spells.filter((s) => !damage(s) && !move(s) && !touchesYou(s));
  return { listed: [...byReach(dmg), ...byReach(moves), ...byReach(other)], calm };
}

/** 63 in the game's data is the whole map (a historical value): shown « ∞ » (owner, 2026-11-26). */
const ENDLESS_RANGE = 60;

/** The range as numbers: « 1–8 », « 6–∞ », « 3 ». */
export function rangeSpan(sp: Spell): string {
  // the whole map: « ∞ » alone, its minimum only when it is more than melee (« 6–∞ »), on the row and the sheet alike
  if (sp.rangeMax >= ENDLESS_RANGE) return sp.rangeMin > 1 ? `${sp.rangeMin}–∞` : "∞";
  return sp.rangeMin === sp.rangeMax ? String(sp.rangeMax) : `${sp.rangeMin}–${sp.rangeMax}`;
}

/** A spell's range on its row: numbers only, « 1–8 », « 1 » for melee, « 0 » on itself (owner, 2026-11-26: not « CaC »
 * or « soi »), « ∞ » for the whole map. */
export function rangeCaption(sp: Spell): string {
  return rangeSpan(sp);
}

/** The same in words, on hover: the row's number has no unit (UX review, owner, 2026-12-24). */
export function rangeTip(sp: Spell): string {
  const { rangeMin: min, rangeMax: max } = sp;
  if (max >= ENDLESS_RANGE) return min > 1 ? t("spell.rangeTipFrom", { min }) : t("spell.rangeTipAll");
  if (max === 0) return t("spell.rangeTipSelf");
  return min === max ? t("spell.rangeTipOne", { max }) : t("spell.rangeTip", { min, max });
}

/** How the range is shaped, for spells beyond melee: in a line, in a diagonal, without line of sight. */
export function rangeMarks(sp: Spell): { icon: IconName; label: string }[] {
  if (sp.rangeMax <= 1) return [];
  const marks: { icon: IconName; label: string }[] = [];
  if (sp.inLine) marks.push({ icon: "inLine", label: t("reach.inLine") });
  if (sp.inDiagonal) marks.push({ icon: "inDiagonal", label: t("reach.inDiagonal") });
  if (!sp.lineOfSight) marks.push({ icon: "noSight", label: t("reach.noSight") });
  return marks;
}

/** What decides whether the monster can cast a spell this turn (F2, owner 2026-12-15): a state of the Invulnérable
 * family it must have or not have, the monster's own mode (`state` the client's own name in the snapshot's language;
 * `condition` the casting condition it was read from, on an older snapshot), or the phases of the fight it casts it
 * in (step 2). */
export type Gate = { state: string; has: boolean; condition?: string } | Extract<SpellGate, { phases: string[] }>;
export type StateGate = Extract<Gate, { state: string }>;
export type PhaseGate = Extract<Gate, { phases: string[] }>;
export const isPhase = (g: Gate): g is PhaseGate => "phases" in g;

// the casting conditions as the snapshot writes them, French and English (data/snapshot spells.json `conditions`):
// Invulnérable, Invulnérable en Mêlée, Invulnérable à Distance, and never Vulnérable, a state of its own
const GATES: [RegExp, boolean][] = [
  [/^Posséder l'état (Invulnérable(?: en Mêlée| à Distance)?)$/, true],
  [/^Ne pas posséder l'état (Invulnérable(?: en Mêlée| à Distance)?)$/, false],
  [/^Have the state (Invulnerable(?: in Close Combat| at Range)?)$/, true],
  [/^Do not have the state (Invulnerable(?: in Close Combat| at Range)?)$/, false],
];

/** The spell's gates, in the order of its conditions; [] when it has none. The snapshot's `gate` when it has one (step
 * 2); else, on an older snapshot, the Invulnérable family read off the condition strings. */
export function spellGate(sp: Spell): Gate[] {
  if (sp.gate) return sp.gate;
  const out: Gate[] = [];
  for (const condition of sp.conditions) {
    for (const [re, has] of GATES) {
      const m = re.exec(condition.trim());
      if (m) {
        out.push({ state: m[1], has, condition });
        break;
      }
    }
  }
  return out;
}

/** « 1, 2 et 4 », "1, 2 and 4". */
const listed = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")}${t("gate.and")}${items[items.length - 1]}` : (items[0] ?? "");

/** One gate in words, as the first (« Seulement en phase 1 ») or after another (« , en phase 1 »). */
function oneGate(g: Gate, first: boolean): string {
  const key = (k: string) => (first ? `gate.${k}` : `gate.and${k.charAt(0).toUpperCase()}${k.slice(1)}`) as Key;
  if (!isPhase(g)) return t(key(g.has ? "has" : "hasNot"), { state: g.state });
  if (g.named) return g.phases.length ? t(key("phaseNamed"), { phase: listed(g.phases) }) : t(key("beforePhases"));
  return t(key(g.phases.length > 1 ? "phases" : "phase"), { phase: listed(g.phases) });
}

/** The gates in words: « Seulement en état Invulnérable », « Seulement en état X, sans l'état Y », « Seulement en
 * phases 1 et 3 ». */
export function gateText(gates: Gate[]): string {
  return gates.map((g, k) => oneGate(g, k === 0)).join("");
}

/** The chip of a phase gate, in the slot of the Invulnérable mark: « P1 », « P2–3 » (a run), « P1·3 » (apart), the
 * phase's name for a boss whose phases are named, « Début » before its first. */
export function phaseChip(g: PhaseGate): string {
  if (g.named) return g.phases.length ? g.phases.join("·") : t("gate.beforeChip");
  const runs: number[][] = [];
  for (const n of g.phases.map(Number)) {
    const last = runs[runs.length - 1];
    if (last && n === last[last.length - 1] + 1) last.push(n);
    else runs.push([n]);
  }
  return `P${runs.map((r) => (r.length > 1 ? `${r[0]}–${r[r.length - 1]}` : `${r[0]}`)).join("·")}`;
}

/** The casting conditions left once the gate has said its own (the sheet's « Condition de lancer »): the snapshot's
 * builder took them out already when it wrote `gate`. */
export function castConditions(sp: Spell): string[] {
  if (sp.gate) return sp.conditions;
  const said = new Set(spellGate(sp).map((g) => (isPhase(g) ? undefined : g.condition)));
  return sp.conditions.filter((c) => !said.has(c));
}

/** The monster's side: itself, its allies, their summons. */
const OWN_SIDE = new Set<SpellEffect["target"]>(["self", "allies", "ally_summons", "summons", "self_and_summons"]);
/** A loss on itself (« -2 PM », the price of a spell), but not a cut in the damage it takes, which is a bonus. */
const loss = (text: string) => /^\s*-/.test(text) && !/dommages reçus|damage received/i.test(text);

/** A spell that gives the monster's side a bonus the players can dispel (owner, 2026-12-15): an effect, the ones it
 * casts included, marked dispellable by the game, aimed at the monster's side, and not a loss. */
export function dispellableBoost(sp: Spell): boolean {
  const any = (list: SpellEffect[]): boolean =>
    list.some((e) => (e.dispellable && OWN_SIDE.has(e.target) && !loss(e.text)) || any(e.then ?? []));
  return any(sp.effects);
}
