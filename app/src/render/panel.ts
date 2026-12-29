import { achievementsButton } from "../travel";
import type { Display, Dungeon, Monster, RoomSummary, Snapshot, Tag } from "../types";
import { frenchSpaces, t } from "../i18n";
import { esc, escText, img, guideLink, prose, type IconUrl } from "./html";
import type { CardLevel } from "../levels";
import { icon as navIcon } from "./icons";
import { renderMechanicChips } from "./mechanic";
import { renderMonster, renderTags, tagKind, tagLabel } from "./monster";
import { cardIn } from "../outsideDungeon";
import { shownMonster } from "../sheetLevel";
import { inMode, isSourceRoom, modeAt, type SourceMode } from "../sourceMode";

const KIND_RANK: Record<NonNullable<Monster["kind"]>, number> = {
  normal: 0, archmonster: 1, wanted: 2, special: 3, event: 4, expedition: 5, summon: 6, player_summon: 7, nowhere: 8,
};

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** A sub-area has no written summary: say what its own monsters do that is dangerous (danger badges), usually nothing. */
export function zoneSummary(monsters: Monster[], s: Snapshot): string {
  const lines = zoneLines(monsters, s);
  if (!lines.length) return t("room.nothing");
  return t("room.watch", { list: lines.join(" ; ") });
}

/** The same, as the panel shows it: « Dangers : » then one bullet per monster, all of them. */
function zoneSummaryHtml(monsters: Monster[], s: Snapshot, group = false): string {
  const lines = zoneLines(monsters, s);
  if (!lines.length) return `<div class="strat">${esc(t(group ? "room.nothingGroup" : "room.nothing"))}</div>`;
  return `<div class="strat">${esc(t("room.watchHead"))}<ul class="bullets">${lines.map((x) => `<li>${escText(frenchSpaces(x))}</li>`).join("")}</ul></div>`;
}

/** The zone's own monsters with danger badges: « Bouftou (ressuscite ses alliés) ». Monsters with the same badges share
 * a line (« Piou Jaune, Piou Rose (retire PO) »), « Tous les monstres (retire PO) » when every one of them has them. */
function zoneLines(monsters: Monster[], s: Snapshot): string[] {
  const byWhat = new Map<string, string[]>();
  let listed = 0;
  for (const m of monsters) {
    if ((m.kind ?? "normal") !== "normal") continue; // wanted, special, event monsters are not met by chance
    const tags = (cardIn(s, undefined, monsters, m.id, "aventure")?.tags ?? []).filter((tag) => tagKind(tag, s.vocabulary) === "danger");
    if (!tags.length) continue;
    // « poison PA », not « poison pa »: only the first letter is lowered
    // a state or a move says itself: « Pacifiste au CaC », « attire de 4 cases », not « met en état … », « déplace … »
    const alone = (tag: Tag) => !!tag.danger && !!tag.param && (tag.id === "inflicts" || tag.id === "moves");
    const what = tags.map((tag) => (alone(tag) ? tag.param : `${lowerFirst(tagLabel(s.vocabulary.tags[tag.id]))}${tag.param ? ` ${tag.param}` : ""}`)).join(", ");
    byWhat.set(what, [...(byWhat.get(what) ?? []), m.name]);
    listed++;
  }
  if (byWhat.size === 1 && listed > 1) return [t("room.watchAll", { what: [...byWhat.keys()][0] })];
  return [...byWhat].map(([what, names]) => `${names.join(", ")} (${what})`);
}

/** La Source's « Aventure | Avancé » switch under a dungeon's name; the click is handled in main.ts. */
const modeSwitch = (mode: SourceMode): string =>
  `<div class="srcmode" role="group" title="${esc(t("room.modeHint"))}" aria-label="${esc(t("room.modeHint"))}">${(["aventure", "avance"] as const)
    .map((m) => `<button type="button" data-source-mode="${m}" aria-pressed="${m === mode}">${esc(t(m === "aventure" ? "room.modeAventure" : "room.modeAvance"))}</button>`).join("")}</div>`;

/** A dungeon room (or a sub-area when `d` is null and `title` is given), boss first. */
export function renderRoom(
  d: Dungeon | null,
  monsters: Monster[],
  summary: RoomSummary | undefined,
  s: Snapshot,
  show: Display,
  icon: IconUrl,
  title?: string,
  isOpen: (monsterId: number) => boolean = () => true,
  pinned?: number,
  counts?: Map<number, number>,
  trip = "",
  /** A sub-area the game has no monsters in (a village): says so, with no list. */
  empty = false,
  /** The dungeon has challenge achievements: the « Succès » button, on the actions line under the name. */
  achievements = false,
  /** A monster with no sub-zone and no dungeon, alone (room.ts `placeless`): its card, no header card. */
  placeless = false,
  /** The level each card shows (levels.ts), by monster id. */
  levelOf: (monsterId: number) => CardLevel | undefined = () => undefined,
  /** In a Songe: the Songes level field on the cards. */
  songe = false,
  /** What the list shows has a link (site.ts `placeOfRoom`): « Partager » copies it (F20). */
  share = false,
  /** A hovered or shared group's level, beside its title as a dungeon's. */
  level: number | null = null,
): string {
  const achv = achievements ? achievementsButton() : "";
  // « Partager »: an icon at the end of the title line, adding no line above the way there and the summary; its word
  // shows as a bubble once copied (« Copié ») and stays for screen readers (Fable's UX review, owner OK, 2026-12-17)
  const shareBtn = share ? `<button type="button" class="share" data-share title="${esc(t("room.shareHint"))}">${navIcon("link")}<span class="lbl">${esc(t("room.share"))}</span></button>` : "";
  // the name and its level on one line; « Succès » (left) and the way there (right) on the next, the way there on
  // the left when there is no « Succès » (owner, 2026-11-26: the level beside the name, as on a monster's card)
  // La Source: a monster is its Aventure or its Avancé self; an open sub-area is always Aventure (modeAt)
  const mode = modeAt(!!d, show.sourceMode ?? "aventure");
  const source = isSourceRoom(monsters);
  const head = d
    ? `<div class="dj"><b>${esc(d.name)}</b>${mode === "avance" || !source ? `<small>${t("monster.level", { level: d.level })}</small>` : ""}${shareBtn}</div>${source ? modeSwitch(mode) : ""}`
    : `<div class="dj"><b>${esc(title ?? "")}</b>${level !== null ? `<small>${t("monster.level", { level })}</small>` : ""}${shareBtn}</div>${source ? `<span class="srcmode-label">${esc(t("room.modeAventure"))}</span>` : ""}`;
  const acts = achv || trip ? `<div class="dj-acts">${achv}${trip}</div>` : "";
  const text = summary && inMode(summary, mode);
  const written = text?.strategy ?? "";
  const strategy = empty ? `<div class="strat">${esc(t("room.noMonsters"))}</div>` : !show.roomSummary ? "" : text?.strategy !== undefined || d ? (written ? prose(frenchSpaces(written), "strat") : "") : zoneSummaryHtml(monsters, s, !!counts);
  const roomTags = show.roomSummary ? renderTags(text?.roomTags ?? [], s.vocabulary, show, icon, "tags roomtags") : "";
  const mechanics = show.roomSummary ? renderMechanicChips(summary?.mechanics, s.mechanics, "", source && mode === "aventure") : "";
  const guide = summary?.guide && /^https:\/\//.test(summary.guide)
    ? guideLink(summary.guide, t("room.guide"))
    : "";
  // boss first, then the zone's own monsters, archmonsters, wanted, special and event monsters (stable within a group)
  // special creatures (Œuf de Pwâk, Krtek, chests…) are listed in zones but not met by chance: hidden unless the player asks for them
  // special creatures, archmonsters and wanted-poster monsters are hidden unless asked for (the monster the player
  // searched for always shows)
  const hidden = (m: Monster) =>
    (show.showSpecial === false && m.kind === "special") || (show.showArch === false && m.kind === "archmonster") || (show.showWanted === false && m.kind === "wanted") || (show.showEvent === false && m.kind === "event");
  const shown = monsters.filter((m) => !hidden(m) || m.id === pinned).map((m) => shownMonster(m, mode));
  const ordered = [...shown].sort((a, b) => Number(b.boss) - Number(a.boss) || KIND_RANK[a.kind ?? "normal"] - KIND_RANK[b.kind ?? "normal"]);
  const card = (m: Monster, summon?: { of: string }, summons?: number[]) =>
    renderMonster(m, s.spells, cardIn(s, summary, monsters, m.id, mode), show, icon, isOpen(m.id), s.vocabulary, counts?.get(m.id), summon, summons, s.mechanics, s.bossAchievements?.get(m.id), levelOf(m.id), songe, true, s.songes?.get(m.id));
  // a boss's key summons (« bossSummons ») come right under it, as part of its fight
  const listed = new Set(ordered.map((m) => m.id));
  const summonsOf = (m: Monster) =>
    (summary?.bossSummons?.[String(m.id)] ?? []).map((id) => s.monsters.get(id)).filter((x): x is Monster => !!x && !listed.has(x.id)).map((x) => shownMonster(x, mode));
  // the monster the player searched for (owner, 2026-11-22: « ogivol »): its card first, then « Donjon associé »
  // and the rest of the zone, the searched one not repeated. A boss's summon is searched for too: it is not in the
  // zone's own list, it comes under its boss, and then it comes first instead.
  const bossOf = pinned === undefined || listed.has(pinned) ? undefined : ordered.find((m) => summonsOf(m).some((x) => x.id === pinned));
  const first = pinned === undefined ? undefined : listed.has(pinned) ? ordered.find((m) => m.id === pinned) : bossOf && summonsOf(bossOf).find((x) => x.id === pinned);
  const withSummons = (m: Monster) => {
    const summons = summonsOf(m).filter((x) => x.id !== first?.id);
    return card(m, undefined, summons.map((x) => x.id)) + summons.map((x) => card(x, { of: m.name })).join("");
  };
  const rest = ordered.filter((m) => m.id !== first?.id);
  const top = !first ? "" : bossOf ? card(first, { of: bossOf.name }) : withSummons(first);
  // the answer first, then its zone: « Donjon associé » over the zone's own card (how to get there, its summary),
  // then the other monsters (Fable's review, owner, 2026-11-22). Nothing searched for: the zone's card on top.
  const sep = top ? `<div class="room-sep">${esc(t(d ? "room.inDungeon" : "room.inZone"))}</div>` : "";
  const cards = rest.map(withSummons).join("");
  // the room's name, how to get there (`trip`, see travel.ts), summary, badges and guide link in one header card
  // (readable over any map)
  // one « Suggestion » button, at the very bottom of the results (the settings' example has none)
  // one word, the whole sentence on hover: « Une erreur, un oubli ? Envoyer une suggestion » took two lines in a narrow
  // panel (owner, 2026-11-28)
  // where no report is sent (the web version), the same button sends to the Discord
  const [long, short] = show.suggestDiscord ? (["room.suggestDiscord", "room.suggestDiscordShort"] as const) : (["room.suggest", "room.suggestShort"] as const);
  const suggest = show.suggest !== false ? `<button class="suggest" data-suggest-room title="${esc(t(long))}">${navIcon("edit")}${esc(t(short))}</button>` : "";
  // a dungeon's monsters as a row of pictures, to go straight to one: under the boss and its summons, the ordinary ones
  // of every room but the last start below the first screen (957 px down in the Miausolée du Pounicheur). The boss alone
  // is outlined (UX review, owner, 2026-12-25). Not in a sub-area: its folded list already fits
  const faces = d && show.thumbnails ? ordered.map((m) => [m, img(icon, `monsters/${m.id}.webp`)] as const).filter(([, face]) => face) : [];
  const goto = faces.length > 2 ? `<div class="goto">${faces.map(([m, face]) => `<button type="button"${m.boss ? ' class="boss"' : ""} data-goto="${m.id}" title="${esc(m.name)}" aria-label="${esc(m.name)}">${face}</button>`).join("")}</div>` : "";
  const roomhead = placeless ? "" : `<div class="roomhead">${head}${acts}${goto}${strategy}${roomTags}${mechanics}${guide}</div>`;
  return `<div class="room">${top}${sep}${roomhead}${cards}${suggest}</div>`;
}
