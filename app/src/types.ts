import type { Access } from "./access";
import type { Travel } from "./travel";
import type { SourceMode } from "./sourceMode";

export type Element = "n" | "e" | "f" | "w" | "a";

export interface DungeonMap {
  id: number;
  name: string;
  x: number | null;
  y: number | null;
  boss: boolean;
}

export interface Dungeon {
  id: number;
  name: string;
  level: number;
  monsterIds: number[];
  maps: DungeonMap[];
}

/** What a monster's damage and heals are computed with (damage.ts): its four characteristics, Puissance, fixed
 * damage, heals, critical fixed damage, and each element's fixed damage. */
export interface Combat {
  str: number;
  int: number;
  cha: number;
  agi: number;
  power: number;
  fixed: number;
  heal: number;
  crit: number;
  flat: Record<Element, number>;
}

/** One grade of a monster, as its card shows it (data/snapshot/grades.json). */
export interface Grade {
  level: number;
  hp: number;
  init: number;
  ap: number;
  mp: number;
  res: Record<Element, number>;
  /** Its spells (keys in the spells, like `Monster.spellIds`), when they are not the monster's own list. */
  spellIds?: number[];
  combat?: Combat;
  /** Its other characteristics (dodge, reduction, lock, escape, wisdom, fixed resistances…), by the client's
   * characteristic id (`Characteristics`), the non-zero ones only: a missing id is 0. None when all are 0. */
  more?: Record<number, number>;
}

/** The game data's scaling of a monster to any level (the Songes): its reference grade and a ratio per
 * characteristic (levels.ts songeStats). */
export interface Scale {
  level: number;
  hp: number;
  initBonus: number;
  ap: number;
  mp: number;
  res: Record<Element, number>;
  ratios: { hp: number; str: number; int: number; cha: number; agi: number; wis: number; power: number };
  /** The reference grade's combat characteristics, and its spells when they are not the monster's own. */
  combat?: Combat;
  spellIds?: number[];
  /** The reference grade's other characteristics, as `Grade.more`: the Songes do not scale them. */
  more?: Record<number, number>;
}

/** A characteristic of the stats sheet, or one of its groups: the client's id, its names and its icon (the game's
 * own, under data/icons). */
export interface CharacteristicRow {
  id: number;
  name: { fr: string; en: string };
  icon?: string;
}

/** The stats sheet's labels, icons and layout, from the game data (data/snapshot/characteristics.json,
 * private/tools/client_snapshot.py characteristics_table): the HP row, and the game's groups in its order, each with
 * the characteristics a grade has, in the game's order. */
export interface Characteristics {
  hp: CharacteristicRow;
  groups: { id: number; name: { fr: string; en: string }; rows: CharacteristicRow[] }[];
}

export interface Monster {
  id: number;
  name: string;
  boss: boolean;
  levelMin: number;
  levelMax: number;
  hpMin: number;
  hpMax: number;
  /** Its initiative, grade 1 to 5: Force + Intelligence + Chance + Agilité + its bonus, not scaled by its HP
   * (private/tools/client_snapshot.py `initiative`; owner, 2026-12-12). */
  initMin: number;
  initMax: number;
  ap: number;
  mp: number;
  res: Record<Element, number>;
  spellIds: number[];
  /** Every grade it is met at, in level order: the card's level slider. */
  grades?: Grade[];
  /** Its scaling to any level, when the game data has one. */
  scale?: Scale;
  /** The spell it casts as the fight begins (a key in the spells, like spellIds): its states and passive effects. */
  startSpellId?: number;
  /** The states it keeps the whole fight, from that spell (Indéplaçable, Lourd…): drawn before the badges.
   * private/tools/client_snapshot.py lasting_states says which are kept. */
  states?: GameState[];
  /** La Source (3.8): the monster in Aventure mode, met in the open sub-areas always and in the story's dungeons
   * (its level follows the strongest character; the game keeps it as a grade of its own, with its own copies of the
   * spells). The fields above are the Avancé monster, the dungeon at level 200. */
  adventure?: Pick<Monster, "levelMin" | "levelMax" | "hpMin" | "hpMax" | "initMin" | "initMax" | "ap" | "mp" | "res" | "spellIds" | "grades">;
  /** Set by sheetLevel.ts `shownMonster` on a La Source monster shown as its Aventure self (never in the snapshot): its
   * level is the strongest character's, so the card shows no level, grade, life nor initiative. */
  aventure?: true;
  dungeonIds: number[];
  subareas: string[];
  /** Why a creature has several entries: normal (lives somewhere), expedition, wanted (avis de recherche), summon
   * (by a monster), player_summon (class or Dopeul), special (not met by chance: quest creatures, raid or mini-dungeon bosses, chests), nowhere. Non-normal ones are labelled and listed after. */
  kind?: "normal" | "archmonster" | "expedition" | "wanted" | "summon" | "player_summon" | "special" | "event" | "nowhere";
}

/** A state of the game as the client names and explains it. */
export interface GameState {
  name: string;
  /** The game's description, else its rules one per line. */
  text: string;
  /** Its picture: data/icons/states/<icon>.webp. */
  icon: string;
}

export interface SpellEffect {
  text: string;
  icon: number;
  dispellable: boolean;
  /** Who it hits: enemies, allies (and the caster), self (the caster only), all. */
  target?: "enemies" | "allies" | "self" | "all" | "enemy_summons" | "ally_summons" | "summons" | "self_and_summons";
  /** Its area ("cercle 2", "ligne 8"…), null for a single cell. */
  zone?: string | null;
  /** When it fires, if not at once: « Si dommages subis en mêlée », « En début de tour »… (the game's trigger,
   * private/tools/client_triggers.py; absent when the trigger is not known for sure). */
  trigger?: string;
  /** The effects of the spell this one casts or places (« Braise » → « Brûlis » → « 26 à 35 vol Feu »). */
  then?: SpellEffect[];
  /** Its area only reaches the targets the caster sees (the Ravalame's Frappe Cardinale, over the whole map). */
  inSight?: boolean;
  /** A line the app computes at the monster's level (damage.ts): its base numbers [min, max], its kind (« d »
   * damage, « s » life steal, « h » heal, « r » damage reduction), its element (« best » / « worst »: the monster's
   * highest / lowest characteristic), and its critical numbers. */
  n?: [number, number];
  k?: "d" | "s" | "h" | "r";
  el?: Element | "best" | "worst";
  /** Its critical version: its numbers (a computed line), or its words when only the numbers change (« -4 PA »). */
  crit?: { n?: [number, number]; text?: string };
  /** The same line as an `inSight` one beside it, but needing no line of sight (Frappe Cardinale's second branch). */
  outOfSight?: boolean;
}

export interface Spell {
  /** The spell's key in the snapshot: its game id, or grade × 1 000 000 + id when a monster casts a grade other than
   * the last one (tools/snapshot.py spell_key). */
  id: number;
  /** Set with a grade key: the game id (its icon) and the grade. */
  spellId?: number;
  grade?: number;
  name: string;
  ap: number;
  rangeMin: number;
  rangeMax: number;
  editableRange: boolean;
  lineOfSight: boolean;
  inLine: boolean;
  /** Cast in a diagonal only (older snapshots lack it). */
  inDiagonal?: boolean;
  perTurn: number;
  perTarget: number;
  cooldown: number;
  initialCooldown: number;
  critical: number;
  categories: string[];
  effects: SpellEffect[];
  /** The lines only a critical hit has (another element, an extra or stronger effect): shown under the effects. */
  critEffects?: SpellEffect[];
  /** The casting conditions, without what `gate` says. */
  conditions: string[];
  /** What decides whether the monster can cast it this turn (F2, owner 2026-12-15), written by the snapshot's
   * builder: a state of the Invulnérable family it must have or not have, or the phases of the fight it casts it in
   * (« 1 », « 3 », or the client's names for a boss whose phases are named; none named: before the first). */
  gate?: SpellGate[];
  /** The game's tooltip text (bold and italic only, F3), from the snapshot; absent when it has none. */
  description?: string;
}

export type SpellGate = { state: string; has: boolean } | { phases: string[]; named?: boolean };

export type TagKind = "danger" | "mechanic";

/** One tag of a summary: an id from the vocabulary and an optional short parameter. */
export interface Tag {
  id: string;
  param?: string;
  /** A danger though its kind is not one: a big AP loss, a long pull… Set by `index` (tools/danger.py). */
  danger?: true;
}

/** A dungeon's challenge achievement (data/snapshot/achievements.json), its texts as the game writes them. */
export interface Achievement {
  id: number;
  /** The part in brackets of its name: « Premier », « Spécial ». */
  kind: string;
  /** Whose it is (the name before the brackets): a dungeon with several bosses groups its rows by boss. */
  boss: string;
  /** The challenge's own name (« La vie est une chausse-trappe »), shown after the kind when it differs. */
  challenge: string;
  rule: string;
  /** data/icons/challenges/<icon>.png */
  icon: number;
}

/** A mechanic too big for a badge (data/summaries/mechanics.json): its sheet, shown on hovering its chip. */
/** What a boss does differently in the Songes: the game's own « Aberration de … » text (data/snapshot/songes.json, from
 * the client's spellpairs; private/tools/client_snapshot.py songes_rows), its « ennemis » and « alliés » said from the
 * player's seat. One per monster, by its id. */
export interface Aberration {
  id: number;
  /** The game's pair id, the same for every monster it is about (the Krobes). */
  pair: number;
  /** As the game writes it: « Aberration de Kabahal », "Kabaal Aberration". */
  title: string;
  /** Its lines, « \n » between them. */
  text: string;
}

export interface Mechanic {
  title: string;
  gist: string;
  points: string[];
  guide?: string;
  status?: "draft" | "reviewed";
  /** La Source: what differs in Aventure, laid over the base (Avancé) fields (sourceMode.ts `inMode`). */
  adventure?: { gist?: string; points?: string[]; /** the sheet exists only in Avancé: no chip in Aventure (owner, 2026-12-22) */ absent?: true };
}

export interface MonsterSummary {
  tags: Tag[];
  detail?: string;
  /** Ids of its own mechanic sheets (data/summaries/mechanics.json), shown as chips on its card. */
  mechanics?: string[];
  /** Its own guide (a wanted poster's guide page); a dungeon monster's guide is its dungeon's. */
  guide?: string;
  /** Advice deduced from the game data, word for word as its card writes it; « à vérifier » until the guide or the
   *  owner confirms it, shown with a « ? » that opens a prefilled suggestion (owner, 2026-11-30). */
  deductions?: { text: string; status: "validé" | "à vérifier" }[];
  /** La Source: what differs in Aventure, laid over the base (Avancé) fields (sourceMode.ts `inMode`). */
  adventure?: { tags?: Tag[]; detail?: string; deductions?: MonsterSummary["deductions"] };
}

/** One dungeon's summary (data/summaries/dungeons/<id>.json), monsters keyed by monster id. */
export interface RoomSummary {
  /** Set for a zone summary (guild expeditions: « Expédition - Cour du Bouftou Royal »). */
  zone?: string;
  dungeonId: number;
  dungeon: string;
  status: "draft" | "reviewed";
  /** Absent for a zone whose file only adds mechanics: the panel then writes its « Dangers » list. */
  strategy?: string;
  guide?: string;
  guideUpdated?: string;
  guideWarning?: string;
  /** What applies to the whole room (waves, a rule for every monster). */
  roomTags?: Tag[];
  /** Ids of mechanics.json sheets: a chip each in the room header. */
  mechanics?: string[];
  /** The summons that drive a boss fight, by boss id: shown as cards right under the boss. */
  bossSummons?: Record<string, number[]>;
  monsters: Record<string, MonsterSummary>;
  /** La Source: what differs in Aventure, laid over the base (Avancé) fields (sourceMode.ts `inMode`). */
  adventure?: { strategy?: string; roomTags?: Tag[] };
}

export interface TagSpec {
  category: TagKind;
  label: string;
  /** The English label (the app's English interface); `label` is the French one. */
  labelEn?: string;
  param: string;
  icon: string | null;
}

export interface Vocabulary {
  tags: Record<string, TagSpec>;
  /** A state's own icon by its French or official English name (data/summaries/vocabulary.json « stateIcons »). */
  stateIcons?: Record<string, string>;
}

export interface Snapshot {
  dungeons: Map<number, Dungeon>;
  monsters: Map<number, Monster>;
  spells: Map<number, Spell>;
  summaries: Map<number, RoomSummary>;
  vocabulary: Vocabulary;
  icons: Set<string>;
  /** Badges of every monster wherever it is met: its dungeon summary entry, else derived from its spells. */
  monsterSummaries?: Map<number, MonsterSummary>;
  /** Each monster's dungeon mates, its own summons left out (outsideDungeon.ts): what its own card may name. */
  dungeonMates?: DungeonMates;
  /** Each dungeon's challenge achievements, by dungeon id (data/snapshot/achievements.json). */
  achievements?: Map<number, Achievement[]>;
  /** The anomaly bosses' own challenge achievements, by monster id (data/snapshot/boss-achievements.json). */
  bossAchievements?: Map<number, Achievement[]>;
  /** What the Songes change for a boss, by monster id (data/snapshot/songes.json). */
  songes?: Map<number, Aberration>;
  /** The stats sheet's characteristics (data/snapshot/characteristics.json). */
  characteristics?: Characteristics;
  /** Mechanic sheets by id (data/summaries/mechanics.json). */
  mechanics?: Map<string, Mechanic>;
  /** Written summaries of zones (guild expeditions), keyed by the zone name. */
  zoneSummaries?: Map<string, RoomSummary>;
  /** Where dungeons, zones and zaaps are (data/travel.json). */
  travel?: Travel;
  /** Map coordinates (« x,y ») → the zones with monsters there, named as the snapshot names them: finds the zone when
   * the OCR garbles its name but reads the coordinates. */
  places?: Map<string, string[]>;
  /** Zone → its area (« Lac gelé » → « Île de Frigost »), named as the snapshot names them: a header read with only
   * its area still points to the one zone of that area at its coordinates. */
  areas?: Map<string, string>;
  /** What each dungeon and area needs before going there (data/access.json). */
  access?: Access;
  /** Map coordinates (« x,y ») → the sub-areas without monsters there (data/travel.json emptyPlaces). */
  emptyAt?: Map<string, string[]>;
}

/** What the panel shows; Settings extends it. */
export interface Display {
  roomSummary: boolean;
  thumbnails: boolean;
  tagsDanger: boolean;
  tagsMechanic: boolean;
  resistances: boolean;
  spells: boolean;
  spellBadges: boolean;
  details: boolean;
  hoverPeek?: boolean; // hovering a spell shows its sheet beside the panel: no native tooltip over it then
  suggest?: boolean; // the « Suggestion » button at the bottom of the results (the settings' example has none)
  suggestDiscord?: boolean; // that button sends to the Discord (a build that sends no reports, host.ts)
  showSpecial?: boolean; // special creatures (quest creatures, mini-dungeon and raid bosses, chests…) in zone lists; false hides them
  showArch?: boolean; // archmonsters in zone lists; false hides them
  showWanted?: boolean; // wanted-poster monsters (avis de recherche) in zone lists; false hides them
  showEvent?: boolean; // event creatures (Halouine, Nowel, Leprechauns…) in zone lists; false hides them
  sourceMode?: SourceMode; // La Source dungeons: the mode shown (Settings.sourceMode); a sub-area is always Aventure
  songe?: boolean; // « Songes » mode on (Settings.songe): a boss's « En Songes » block unfolded, not its chip
}

/** A monster's dungeon mates by id (outsideDungeon.ts dungeonMates), worked out when a card asks. */
export interface DungeonMates {
  get(id: number): number[] | undefined;
  has(id: number): boolean;
}
