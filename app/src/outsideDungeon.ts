/** The card a room shows for a monster.
 *
 * A room with its own summary (a dungeon, a written zone) shows that summary's entry. Elsewhere (an open zone, a guild
 * expedition, a Songe, a dungeon with no summary) the monster's own card is shown, and that card is its entry in its
 * dungeon's summary: it speaks of the dungeon's other monsters (« À sa mort, le Kwakwa perd 40 % de résistance Air »,
 * « L'Arapex tue un personnage en état Cocon »). Where such a monster is not in the room, that is a fight the room
 * does not have (owner, 2026-12-09, the Kwaks of the Montagne des Craqueleurs): the card leaves out every badge and
 * sentence naming it (« le boss » too, for a boss), and only the clause when it is named in passing (« , Damadrya
 * comprise », « , sauf à la Poupée Affamée »). Where it is in the room (an expedition holds its boss), all is kept.
 *
 * Who is named is decided by id once (`dungeonMates`), the words in the language shown (the names, and the clauses
 * in French and English), so the English card loses the same things as the French one. */
import { sentences } from "./render/html";
import { inMode, type SourceMode } from "./sourceMode";
import type { DungeonMates, Monster, MonsterSummary, RoomSummary, Snapshot, SpellEffect } from "./types";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A whole name, not part of a longer one (« Crache-Misère » is a spell, not Misère). */
const alone = (names: string[]) => `(?<![\\p{L}\\-])(?:${names.map(escape).join("|")})s?(?![\\p{L}\\-])`;

const effects = (list: SpellEffect[]): SpellEffect[] => list.flatMap((e) => [e, ...effects(e.then ?? [])]);

/** What a monster summons, in words: its spells' « Invoque : X » and its card's « Invoque » badge. */
function summonsText(m: Monster, s: Snapshot): string {
  const ids = [...m.spellIds, ...(m.startSpellId ? [m.startSpellId] : [])];
  const fromSpells = ids.flatMap((id) => effects(s.spells.get(id)?.effects ?? [])).map((e) => e.text).filter((x) => x.startsWith("Invoque"));
  const fromCard = (s.monsterSummaries?.get(m.id)?.tags ?? []).filter((t) => t.id === "summons").map((t) => t.param ?? "");
  return [...fromSpells, ...fromCard].join(" | ");
}

/** Each monster's dungeon mates: the other monsters of its dungeons, its own summons left out (the Champ à Gnons's
 * Champa Explosif is met wherever it is). By id, from the French snapshot. A boss has none: its card is its fight.
 *
 * Worked out for one monster when its card asks, then kept: done for every monster of the game at each start, it was
 * the longest piece of the start-up after the data came in (262 ms on a phone's CPU, measured 2026-12-14). */
export function dungeonMates(s: Snapshot): DungeonMates {
  const known = new Map<number, number[] | undefined>();
  const of = (id: number): number[] | undefined => {
    if (known.has(id)) return known.get(id);
    const mates = matesOf(s, id);
    known.set(id, mates);
    return mates;
  };
  return { get: of, has: (id) => !!of(id) };
}

function matesOf(s: Snapshot, id: number): number[] | undefined {
  const m = s.monsters.get(id);
  if (!m || m.boss || !m.dungeonIds?.length) return undefined;
  const summons = summonsText(m, s);
  const mates = new Set<number>();
  for (const d of m.dungeonIds) {
    for (const other of s.dungeons.get(d)?.monsterIds ?? []) {
      const x = s.monsters.get(other);
      if (!x || other === m.id || x.name === m.name || (summons && new RegExp(alone([x.name]), "u").test(summons))) continue;
      mates.add(other);
    }
  }
  return mates.size ? [...mates] : undefined;
}

/** « , le Tengu Givrefoux compris », « , sauf à la Poupée Affamée », « , the Celestial Bearbarian included »,
 * « , except the Famished Doll »: the name in passing, a comma after it going with it. */
const inPassing = (names: string[]) => {
  const name = alone(names);
  const article = `(?:(?:le|la|les|the|au|aux)\\s+|l['’])?`;
  const end = `(?=[\\s.,:;)]|$)`;
  return new RegExp(
    `,\\s*${article}${name}\\s+(?:comprise?s?|included)${end}|,\\s*(?:sauf|except)\\s+(?:(?:à|for)\\s+)?${article}${name}${end}(?:,(?=\\s))?`,
    "giu",
  );
};

/** `spells`: the monster's own spells' names, in the language shown, which may hold a name (the Krèvladal's
 * Crache-Misère, Sheer Misery in English: not the boss Misère). */
function trim(card: MonsterSummary, names: string[], boss: boolean, spells: string[]): MonsterSummary {
  const clause = inPassing(names);
  const pattern = new RegExp([alone(names), ...(boss ? ["\\b(?:le|du|au|the) boss\\b"] : [])].join("|"), "iu");
  const named = (x: string) => pattern.test(spells.reduce((text, spell) => text.split(spell).join(" "), x));
  const tags = card.tags
    .map((t) => (t.param ? { ...t, param: t.param.replace(clause, "") } : t))
    .filter((t) => !(t.param && named(t.param)));
  const detail = card.detail && sentences(card.detail.replace(clause, "")).filter((x) => !named(x)).join(" ");
  const out: MonsterSummary = { ...card, tags };
  if (detail) out.detail = detail;
  else delete out.detail;
  return out;
}

/** The card in `mode`; a card with no Aventure block is returned as it is (the same object, so its trimming is kept). */
const shown = (card: MonsterSummary, mode: SourceMode): MonsterSummary => (card.adventure ? inMode(card, mode) : card);

const trimmed = new WeakMap<MonsterSummary, Map<string, MonsterSummary>>();

/** The card `room` shows for monster `id` in `mode`: the room summary's entry, else the monster's own card without
 * the mates that are not among `here` (the room's monsters). La Source's `adventure` block is laid over (Aventure) or
 * dropped (Avancé) first, so the trimming works on the text the player reads. */
export function cardIn(s: Snapshot, summary: RoomSummary | undefined, here: readonly Monster[], id: number, mode: SourceMode): MonsterSummary | undefined {
  const card = baseCardIn(s, summary, here, id, mode);
  const family = (summary?.zone && summary.mechanics?.includes("la-source-modes") && !summary.monsters[String(id)] && summary.mechanics.filter((x) => x !== "la-source-modes")) || [];
  return card && family.length ? withFamily(card, family) : card;
}

const familied = new WeakMap<MonsterSummary, Map<string, MonsterSummary>>();

/** La Source sub-area: the card of a monster that comes from the family's dungeon carries the family's mechanic chip(s)
 * (owner, 2026-12-21), once; the result is kept per card so the same object comes back. */
function withFamily(card: MonsterSummary, family: string[]): MonsterSummary {
  const add = family.filter((x) => !card.mechanics?.includes(x));
  if (!add.length) return card;
  const key = add.join("|");
  const cached = familied.get(card) ?? new Map<string, MonsterSummary>();
  familied.set(card, cached);
  if (!cached.has(key)) cached.set(key, { ...card, mechanics: [...(card.mechanics ?? []), ...add] });
  return cached.get(key)!;
}

function baseCardIn(s: Snapshot, summary: RoomSummary | undefined, here: readonly Monster[], id: number, mode: SourceMode): MonsterSummary | undefined {
  const own = summary?.monsters[String(id)];
  if (own) return shown(own, mode);
  const raw = s.monsterSummaries?.get(id);
  const card = raw && shown(raw, mode);
  const mates = s.dungeonMates?.get(id);
  if (!card || !mates) return card;
  // by name too: a monster can have a twin of another id (an expedition's Domoizelle)
  const present = new Set(here.map((m) => s.monsters.get(m.id)?.name ?? m.name));
  const absent = mates.map((x) => s.monsters.get(x)).filter((x): x is Monster => !!x && !present.has(x.name));
  if (!absent.length) return card;
  const names = [...new Set(absent.map((x) => x.name))];
  // the cache is on the stored card, one entry per mode and per set of absent mates: a card with an Aventure block is a new object each time
  const key = `${mode}|${names.join("|")}`;
  const cached = trimmed.get(raw) ?? new Map<string, MonsterSummary>();
  trimmed.set(raw, cached);
  if (!cached.has(key)) {
    const m = s.monsters.get(id);
    const spells = [...(m?.spellIds ?? [])].map((x) => s.spells.get(x)?.name ?? "").filter(Boolean).sort((a, b) => b.length - a.length);
    const out = trim(card, names, absent.some((x) => x.boss), spells);
    const same = out.detail === card.detail && out.tags.length === card.tags.length && out.tags.every((t, i) => t.param === card.tags[i].param);
    cached.set(key, same ? card : out);
  }
  return cached.get(key);
}
