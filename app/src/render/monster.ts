import { frenchSpaces, getLang, kindName, t, type Key } from "../i18n";
import { levelRange } from "../search";
import { cardStats, defaultGrade, distinctGrades, gradeKey, SONGE_MAX, SONGE_MIN, type CardLevel } from "../levels";
import type { Aberration, Achievement, Display, Element, Mechanic, Monster, MonsterSummary, Spell, Tag, TagKind, TagSpec, Vocabulary } from "../types";
import { renderMechanicChips, renderSongesBlock, songesChip } from "./mechanic";
import { SHOW_DEDUCTIONS } from "../report";
import { achievementsButton } from "../travel";
import { CATEGORY_ICON, categoryName, esc, escText, guideLink, img, prose, type IconUrl } from "./html";
import { icon as navIcon } from "./icons";
import { dispellableBoost, gateText, isPhase, phaseChip, rangeCaption, rangeMarks, rangeTip, spellGate, spellOrder, type Gate } from "../reach";

// danger, then mechanics, then tips (owner, 2026-11-24)
const TAG_ORDER: TagKind[] = ["danger", "mechanic"];
const TAG_SHOWN: Record<TagKind, keyof Display> = { danger: "tagsDanger", mechanic: "tagsMechanic" };
const TAG_KIND_LABEL: Record<TagKind, Key> = { danger: "opt.tagsDanger", mechanic: "opt.tagsMechanic" };
/** The elements in the card's order, each with the game's icon of its % resistance: the one the stats sheet shows
 * (characteristics.json), so the card and the sheet draw the same (owner, 2026-12-17: « les mêmes icônes partout »). */
const ELEMENTS: [Element, string][] = [
  ["n", "characteristics/tx_neutralRes.webp"],
  ["e", "characteristics/tx_strengthRes.webp"],
  ["f", "characteristics/tx_intelligenceRes.webp"],
  ["w", "characteristics/tx_chanceRes.webp"],
  ["a", "characteristics/tx_agilityRes.webp"],
];

/** A small label after the name for monsters that are not the zone's own (« Avis de recherche », « Spécial »…), the
 * same as in the search results. */
const kindTag = (kind: NonNullable<Monster["kind"]>) => kindName(kind);

/** Red or yellow: the badge's own mark first (a loss of 6 MP is a danger, one of 2 is not), else its kind's. */
export const tagKind = (tag: Tag, vocab: Vocabulary): TagKind | undefined => vocab.tags[tag.id] && (tag.danger ? "danger" : vocab.tags[tag.id].category);

/** A badge's label in the interface language (the French one when an English label is missing). */
export const tagLabel = (spec: TagSpec): string => (getLang() === "en" && spec.labelEn ? spec.labelEn : spec.label);

const range = (a: number, b: number) => (a === b ? `${a}` : `${a} – ${b}`).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** Rows shown before « + N autres sorts », the furthest reaching first (owner, 2026-11-26). */
const SPELL_ROWS = 6;
/** Badges on a spell's row: past it, the last place says « +N ». */
const SPELL_BADGES = 3;

/** The gate's pieces (F2, owner 2026-12-15): the game's Invulnérable icon, struck through when the spell is cast only
 * without the state, plain when any gate asks for the state (Asservissement d'Erazal: in melee, not at range); a
 * boss's phases (step 2) as a text chip, « P1 », « P2–3 », « P1·3 », the Exécrabe's by name. The icon first, then the
 * chip. No tooltip of their own: the cell holding them has one, the whole sentence (Fable's §11). Exported for the
 * spell's sheet, which shows the same. */
export function gateMark(gates: Gate[], icon: IconUrl): string {
  if (!gates.length) return "";
  const states = gates.filter((g) => !isPhase(g));
  const not = states.length && states.every((g) => !isPhase(g) && !g.has) ? " not" : "";
  const mark = states.length ? `<span class="gate${not}">${img(icon, "states/stateInvulnerable.webp") || "⛨"}</span>` : "";
  return mark + gates.filter(isPhase).map((g) => `<span class="gate ph${g.named ? " named" : ""}">${esc(phaseChip(g))}</span>`).join("");
}

/** One size for every small icon of a row: the gate's, the effect badges, the range marks, the hourglass (§9). */
const ROW_ICON = 14;
/** The space between the gate's icon and its chip, and between the range marks. */
const GATE_GAP = 3;
const MARK_GAP = 1;
/** The gate column's most: a longer chip (« Coquillage ») ellipsises inside it, whole in the cell's tooltip (§10.4). */
const GATE_MAX = 56;

/** A chip's width in px, from its text (styles.css .gate.ph: 10.5 px, weight 800, 4 px each side, 18 px at least).
 * The page cannot be measured when the row is written, so the advances are Segoe UI's at that size, measured in the
 * panel's page, rounded up: a little wide rather than a chip cut that would fit. */
export function chipWidth(text: string): number {
  const advance = (c: string): number =>
    /\d/.test(c) ? 6.4 : c === "·" ? 3.2 : c === "–" ? 6.4 : /[iljtfr]/.test(c) ? 4.2 : /[mw]/.test(c) ? 9.6
      : /[A-Z]/.test(c) ? (/[MW]/.test(c) ? 10.4 : 7.4) : 6.6;
  return Math.max(18, Math.ceil([...text].reduce((w, c) => w + advance(c), 0) + 8));
}

/** The least a chip by name keeps when the row runs out of room (« Co… »), its words in the cell's tooltip. */
const NAMED_MIN = 32;

/** The gate cell's width for one spell: the icon, the chips, 3 px apart, at most GATE_MAX; `least`, what it keeps when
 * the row runs out of room, a chip by name cut to NAMED_MIN (an icon or a number chip is never cut). 0 when ungated. */
function gateWidth(gates: Gate[]): { most: number; least: number } {
  const icon = gates.some((g) => !isPhase(g)) ? [ROW_ICON] : [];
  const chips = gates.filter(isPhase);
  const sum = (pieces: number[]) => (pieces.length ? pieces.reduce((a, b) => a + b, 0) + GATE_GAP * (pieces.length - 1) : 0);
  const most = Math.min(GATE_MAX, sum([...icon, ...chips.map((g) => chipWidth(phaseChip(g)))]));
  return { most, least: Math.min(most, sum([...icon, ...chips.map((g) => (g.named ? NAMED_MIN : chipWidth(phaseChip(g))))])) };
}

/** What a row needs besides its name, the gate and the marks (styles.css .spells .sp): its padding (2 + 6), the face
 * (24), three effect badges (3 × 14 + 2 × 2), the range (3.3em, 41) and the gaps between them (3 × 7). */
const ROW_FIXED = 140;
/** The least a name keeps before the effect badges go altogether (measured in the panel's page, see the commit). */
const NAME_MIN = 36;

/** The glyphs after a row's range: its range marks, then the hourglass of a dispellable bonus. */
const markCount = (s: Spell) => rangeMarks(s).length + (dispellableBoost(s) ? 1 : 0);

export function renderMonster(
  m: Monster,
  spells: Map<number, Spell>,
  summary: MonsterSummary | undefined,
  show: Display,
  icon: IconUrl,
  open = true,
  vocab: Vocabulary = { tags: {} },
  count?: number,
  /** A summon that drives the boss fight (« bossSummons »): shown right under its boss, like a boss. */
  summon?: { of: string },
  /** A boss's own summons (their ids): they fold and unfold with it. */
  summons?: number[],
  /** The mechanic sheets, for the chips of the monster's own sheets. */
  mechanics?: Map<string, Mechanic>,
  /** Its own challenge achievements (an anomaly boss: no dungeon to hold them): the « Succès » button on its card. */
  achievements?: Achievement[],
  /** The level its stats are shown at (levels.ts); by default its lowest grade (defaultGrade). */
  at?: CardLevel,
  /** In a Songe: the Songes level field. */
  songe = false,
  /** The slider and the field: not in the hover preview, which the pointer never reaches. */
  controls = true,
  /** What the Songes change for it (data/snapshot/songes.json): a block in Songes mode, else a chip. */
  aberration?: Aberration,
): string {
  const parts: string[] = [];
  const kind = summon ? t("monster.summonOf") : kindTag(m.kind ?? "normal");
  // with the hover preview on, the card shows beside the panel: a native tooltip would cover it
  const kindTitle = summon && !show.hoverPeek ? ` title="${esc(summon.of)}"` : "";
  const cls = `mob${m.boss || summon ? " boss" : ""}${summon ? " summon" : ""}`;
  const more = summons?.length ? ` data-summons="${summons.join(",")}"` : "";
  const thumb = show.thumbnails ? img(icon, `monsters/${m.id}.webp`, 'class="thumb"') : "";
  // folded: its danger badges as icons on the line (at most 3, then « +N »), so the list warns without opening
  const cue = open ? "" : dangerCue(summary, vocab, show, icon);
  // an anomaly boss's own achievements: « Succès » next to its name (owner, 2026-11-25), folded or open
  const achv = achievements?.length ? achievementsButton(m.id) : "";
  // F7 (owner, 2026-12-16): the card into a window of its own, from a button shown when the header is hovered, folded
  // or open; never in the hover preview (`controls` off), which the pointer never reaches. After the chevron: it is
  // placed over the header (styles.css), and between the danger icons and the chevron it broke `.mdanger+.chev`, the
  // icons drifting to the middle of a folded card (owner, 2026-12-16). With danger icons it goes inside their group,
  // placed on its left: over them, it hid the danger of the very row pointed at (UX review, owner, 2026-12-25)
  const detach = controls ? `<button type="button" class="mdetach" data-monster="${m.id}" title="${esc(t("monster.detach"))}" aria-label="${esc(t("monster.detach"))}">${navIcon("popout")}</button>` : "";
  parts.push(`<div class="mh" role="button" tabindex="0" aria-expanded="${open}">${thumb}<span class="mtitle"><span class="mline"><span class="mname">${esc(m.name)}</span>${count && count > 1 ? `<small class="mcount">×${count}</small>` : ""}${achv}</span>${kind ? `<small class="mkind"${kindTitle}>${esc(kind)}</small>` : ""}</span>${cue && detach ? cue.replace(/<\/span>$/, `${detach}</span>`) : cue}<span class="chev" aria-hidden="true">${navIcon("chevron")}</span>${cue ? "" : detach}</div>`);
  if (!open) return `<div class="${cls}" data-monster="${m.id}"${more} data-open="false">${parts.join("")}</div>`;
  const stats = renderStats(m, at, songe, icon, show, summary, controls);
  if (stats) parts.push(stats);
  // the states it keeps the whole fight (Indéplaçable, Lourd…), from the game data: a line of their own before the
  // badges, the game's icon and name, its description on hover (owner, 2026-11-27); none when the name already is the
  // text, as for what the game forbids doing to it, « Ne peut pas être porté » (owner, 2026-12-14)
  if (m.states?.length) {
    const hover = (s: { name: string; text: string }) => (s.text && s.text !== s.name ? ` title="${esc(frenchSpaces(s.text))}"` : "");
    parts.push(`<div class="states">${m.states.map((s) => `<span class="st"${hover(s)}>${img(icon, `states/${s.icon}.webp`)}${esc(s.name)}</span>`).join("")}</div>`);
  }
  // (the « Change de phase » badge stays as well: owner, 2026-11-19)
  const tags =renderTags(summary?.tags ?? [], vocab, show, icon);
  if (tags) {
    parts.push(tags);
  } else if (summary && summary.tags.length === 0) {
    parts.push(`<div class="empty">${t("monster.harmless")}</div>`);
  }
  if (summary?.detail) {
    // the « ? » on an unconfirmed deduction is off for now (report.ts SHOW_DEDUCTIONS); the text itself stays
    const unsure = SHOW_DEDUCTIONS ? (summary.deductions ?? []).filter((d) => d.status !== "validé").map((d) => frenchSpaces(d.text)) : [];
    parts.push(prose(frenchSpaces(summary.detail), "detail", unsure));
  }
  // what the Songes change (F15, owner 2026-12-15): in Songes mode a block, unfolded, before the spells; elsewhere one
  // chip « Songes » after its mechanic chips; always, no setting (owner, 2026-12-16)
  const songes = aberration;
  const chips = renderMechanicChips(summary?.mechanics, mechanics, songes && !show.songe ? songesChip(songes) : "", m.aventure === true);
  if (chips) parts.push(chips);
  // a monster with its own guide (a wanted poster's « On recherche » guide page)
  if (summary?.guide && /^https:\/\//.test(summary.guide)) {
    parts.push(guideLink(summary.guide, t("room.guide")));
  }
  if (songes && show.songe) parts.push(renderSongesBlock(songes));
  const spellBox = renderSpells(m, at, spells, show, icon);
  if (spellBox) parts.push(spellBox);
  return `<div class="${cls}" data-monster="${m.id}"${more} data-open="true">${parts.join("")}</div>`;
}

/** The spell a monster casts as the fight begins (Monster.startSpellId), when it says more than the states already on
 * their line: Boostache's only puts Enraciné and Lourd, the Ravalame's Fanatisme reacts to every enemy hit. */
export function passiveSpell(m: Monster, spells: Map<number, Spell>): Spell | null {
  const sp = m.startSpellId === undefined ? undefined : spells.get(m.startSpellId);
  if (!sp?.effects.length) return null;
  const onLine = new Set((m.states ?? []).map((st) => st.name));
  // « État Lourd », « Rooted state »: a state put on for good, already on the states line
  const said = (text: string) => [...onLine].some((n) => text === `État ${n}` || text === `${n} state`);
  return sp.effects.some((e) => e.trigger || e.then?.length || !said(e.text)) ? sp : null;
}

/** The preview shown beside the panel when a folded monster is hovered: its whole card, as it reads unfolded (its
 * numbers, resistances, badges, summary and spells; owner, 2026-11-26: the badges alone left the spells out). The
 * chevron is hidden there (styles.css `.mob.peek`). */
export function renderPeek(m: Monster, spells: Map<number, Spell>, summary: MonsterSummary | undefined, show: Display, icon: IconUrl, vocab: Vocabulary, at?: CardLevel, songe = false, aberration?: Aberration): string {
  const card = renderMonster(m, spells, summary, show, icon, true, vocab, undefined, undefined, undefined, undefined, undefined, at, songe, false, aberration);
  // a preview cannot be clicked (the pointer never reaches it): « + N autres sorts » comes unfolded
  return card.replace(/^<div class="mob\b/, '<div class="mob peek').replace(/<details class="spmore"/g, '<details class="spmore" open');
}

/** The level line of a card and of its stats sheet: a chip per grade worth a choice, or in a Songe the level field
 * first; the level written when there is nothing to choose, and in the hover preview (`controls` off), which the
 * pointer never reaches. */
export function levelRow(m: Monster, at: CardLevel | undefined, songe: boolean, controls = true): string {
  const grades = m.grades ?? [];
  const now = cardStats(m, at);
  // the grade shown (by its place: several grades often share a level), else the default one; among identical
  // grades, the first of them (distinctGrades)
  const stops = distinctGrades(grades);
  const sameAs = (i: number) => stops.find((j) => gradeKey(grades[j]) === gradeKey(grades[i])) ?? i;
  // a stored index past this monster's grades (the other La Source mode has more) is its last grade
  const index = sameAs(at?.kind === "grade" ? Math.min(at.index, grades.length - 1) : defaultGrade(grades));
  const boss = m.boss ? `${t("monster.boss")} · ` : "";
  // grades that share a level: the chips are numbered, the level written beside them (« Niv. 60 grade [1][2]… »)
  const shared = new Set(stops.map((i) => grades[i].level)).size < stops.length;
  const songeLevel = at?.kind === "songe" ? at.level : null;
  const gradeShown = !!now && at?.kind !== "songe";
  // a chip per grade worth a choice, the one shown lit (Fable's design, owner 2026-12-12: the player reads the level
  // in the game and clicks it); none when the grades are all alike
  const chips = controls && stops.length > 1
    ? `<span class="lvlchips" role="radiogroup" aria-label="${esc(t("monster.levelSlider"))}">${stops.map((i, k) =>
        `<label><input type="radio" name="lvl-${m.id}" value="${i}" data-monster="${m.id}"${gradeShown && i === index ? " checked" : ""} aria-label="${esc(shared ? t("monster.chipGrade", { n: k + 1 }) : t("monster.chipLevel", { n: grades[i].level }))}"><span>${shared ? k + 1 : grades[i].level}</span></label>`).join("")}</span>`
    : "";
  const levelText = now && at?.kind === "songe" ? t("monster.level", { level: now.level }) : now ? t("monster.level", { level: now.level }) : levelRange(m);
  let row = "";
  let level = "";
  if (!controls) level = `<span>${boss}${levelText}</span>`; // the preview: the level written
  else if (songe) {
    // in a Songe the field comes first, lit when it is the level shown, marked when nothing was read; the grades
    // after it, dimmed until hovered (the two never both lit)
    const state = songeLevel !== null ? " on" : at?.kind === "songe" ? " unread" : "";
    const field = `<label class="songelvl${state}">${boss}${esc(t("monster.songeLevel"))} <input type="number" min="${SONGE_MIN}" max="${SONGE_MAX}" step="1" placeholder="?" value="${songeLevel ?? ""}" data-monster="${m.id}"${m.scale ? "" : " disabled"}></label>`;
    const now_ = gradeShown && (shared || !chips) ? t("monster.level", { level: now!.level }) : "";
    row = `<span class="lvlrow in-songe">${field}${chips ? `<span class="lvlsep">·</span>${chips}` : ""}<span class="lvlnow">${now_}</span></span>`;
  } else if (chips) {
    row = shared
      ? `<span class="lvlrow"><span>${boss}${levelText}</span><span class="lvlsep">${esc(t("monster.gradeWord"))}</span>${chips}</span>`
      : `<span class="lvlrow"><span>${boss}${esc(t("monster.songeLevel"))}</span>${chips}</span>`;
  } else level = `<span>${boss}${levelText}</span>`;
  return row + level;
}

/** The card's stats at its level (the level line, HP, AP, MP, initiative) and its resistances, in one node that is
 * redrawn in place when the level changes. A monster with two grades or more has a slider over them; in a Songe a
 * field takes any level from 50 to 9,999 (levels.ts). With no sure level, today's ranges (owner, 2026-12-12). */
export function renderStats(m: Monster, at: CardLevel | undefined, songe: boolean, icon: IconUrl, show: Display, summary?: MonsterSummary, controls = true): string {
  // its phases: HP thresholds only (a « Change de phase » badge with percentages), beside its HP with the yellow heart,
  // « P1 75 % - P2 50 % - P3 25 % » on hover (owner, 2026-11-19: a phase is an HP threshold; a change on an event
  // stays a badge)
  const isPhase = (tag: Tag) => tag.id === "phase" && phaseThresholds([tag.param ?? ""]).length > 0;
  const thresholds = phaseThresholds((summary?.tags ?? []).filter(isPhase).map((tag) => tag.param ?? ""));
  const phaseSpan = thresholds.length
    ? `<span class="phase">${img(icon, "badges/phase.webp")}${esc(t("monster.phases"))}</span>`
    : "";
  const now = cardStats(m, at);
  const parts: string[] = [];
  // La Source's Aventure card (sheetLevel.ts `shownMonster`): its level is the strongest character's, so no level, grade,
  // life nor initiative (owner, 2026-12-21); its AP, MP and resistances stay
  const adv = m.aventure === true;
  // F18 (owner, 2026-12-17): a document icon opens the stats sheet beside the card, as a spell row does (hover shows it,
  // a click pins it). Not in the hover preview, which the pointer never reaches. Its tooltip always, the hover preview on
  // or not (owner, 2026-12-17: the bubble did not show; it says what the small icon opens)
  const say = esc(t("monster.allStats"));
  const allStats = controls
    ? `<button type="button" class="allstats" data-stats="${m.id}" aria-expanded="false" aria-label="${say}" title="${say}">${navIcon("sheet")}</button>`
    : "";
  let afterRes = "";
  if (show.details) {
    const hp = now ? range(now.hp, now.hp) : range(m.hpMin, m.hpMax);
    const init = now ? range(now.init, now.init) : range(m.initMin, m.initMax);
    const initSpan = adv ? "" : `<span aria-label="${esc(t("monster.initiative"))} ${init}">${img(icon, "characteristics/tx_initiative.webp") || `${t("monster.initiative")} `}${init}</span>`;
    // the sheet's icon right after the initiative, in one item that does not wrap, so it never starts a line alone
    parts.push(
      `<div class="lvl stats">${adv ? "" : levelRow(m, at, songe, controls)}` +
        `${adv ? "" : `<span>${img(icon, "characteristics/tx_lifePoints.webp") || `${t("monster.hp")} `}${hp}</span>`}${phaseSpan}` +
        `<span>${img(icon, "characteristics/tx_actionPoints.webp") || `${t("monster.ap")} `}${now?.ap ?? m.ap}</span><span>${img(icon, "characteristics/tx_movementPoints.webp") || `${t("monster.mp")} `}${now?.mp ?? m.mp}</span>` +
        // its initiative, after the MP (owner, 2026-12-12); its name for screen readers, no tooltip. HP, AP, MP and
        // initiative take the game's characteristic icons, the stats sheet's own (owner, 2026-12-17)
        (allStats ? `<span class="initmore">${initSpan}${allStats}</span>` : initSpan) + `</div>`,
    );
  } else {
    // the numbers hidden (the default; owner, 2026-12-29): the level choice, which sets the spells' damage, the phases and
    // the sheet's icon stay, on one line. An Aventure card has no level: its icon ends the resistances
    const line = `${adv ? "" : levelRow(m, at, songe, controls)}${phaseSpan}`;
    if (!line && show.resistances) afterRes = allStats;
    // with nothing beside it, the icon says its name: alone on its line, it looked lost
    else if (line || allStats) parts.push(`<div class="lvl stats bare">${line || allStats.replace('class="allstats"', 'class="allstats named"').replace("</button>", `${esc(t("stats.title"))}</button>`)}${line ? allStats : ""}</div>`);
  }
  if (show.resistances) {
    const res = now?.res ?? m.res;
    parts.push(
      // no tooltip: the element's icon says it (owner, 2026-12-08); its name stays for screen readers
      `<div class="resrow">${ELEMENTS.map(([k, path]) => {
        const v = res[k] ?? 0;
        const label = t(`element.${k}` as Key);
        const ic = img(icon, path) || `${label} `;
        return `<span class="r${v < 0 ? " neg" : v === 0 ? " zero" : ""}" aria-label="${esc(t("monster.resistance", { element: label }))} ${v} %">${ic}${v} %</span>`;
      }).join("")}${afterRes}</div>`,
    );
  }
  return parts.length ? `<div class="lvlstats" data-monster="${m.id}">${parts.join("")}</div>` : "";
}

/** The card's spells at its level: those of the grade shown (a grade may cast a spell at another level, with
 * other numbers: the Bwork Mage's first spell is level 1 on its grade 1), else its own list. One node, redrawn in
 * place when the slider changes the grade. "" when none is shown. */
export function renderSpells(m: Monster, at: CardLevel | undefined, spells: Map<number, Spell>, show: Display, icon: IconUrl): string {
  const passive = passiveSpell(m, spells);
  // the passive spell once: some monsters also list it among their spells (the Comte Harebourg's « Tic, Tac »,
  // review of 1.19.0, 2026-11-29)
  const own = (cardStats(m, at)?.spellIds ?? m.spellIds).map((id) => spells.get(id)).filter((s): s is Spell => !!s && s !== passive);
  if (show.spells && (own.length || passive)) {
    // one row per spell, in reach.ts spellOrder's order (the damage, then the moves, then the rest, each the furthest
    // reaching first): its icon, its name, its badges (the damage elements first, SPELL_BADGES at most), its range in
    // a column of its own (owner, 2026-11-26). The ones that cannot touch you nor move anyone (a buff, a summon) come
    // last, greyed; past SPELL_ROWS, the rest folds under « + N autres sorts ». Each is still a `.sp` with its `data-spell`: hovering shows its sheet, a click pins it
    // the gate and the hourglass in words too, lower case, in the row's order after the name: the gate, the range,
    // its shape, the hourglass (owner, 2026-12-15; Fable's §9)
    const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
    const label = (s: Spell) => {
      const gates = spellGate(s);
      return [s.name, ...(gates.length ? [lower(gateText(gates))] : []), rangeCaption(s), ...rangeMarks(s).map((k) => k.label),
        ...(dispellableBoost(s) ? [t("spell.dispellableBoostLabel")] : [])].join(" · ");
    };
    // with the hover preview on, its sheet shows beside the panel: a native tooltip would cover it
    const title = (s: Spell) => (show.hoverPeek ? "" : ` title="${esc(label(s))}"`);
    const face = (s: Spell) => img(icon, `spells/${s.spellId ?? s.id}.webp`) || `<span class="abbr">${esc(s.name.slice(0, 4))}</span>`;
    const badges = (s: Spell) => {
      if (!show.spellBadges) return `<span class="cats"></span>`;
      const cats = [...s.categories].sort((a, b) => Number(!a.startsWith("dmg")) - Number(!b.startsWith("dmg")));
      // a gated row keeps its three: the gate has its own column (Fable's §9)
      const fits = cats.length > SPELL_BADGES ? SPELL_BADGES - 1 : SPELL_BADGES;
      const shown = cats.slice(0, fits).map((c) => img(icon, `spell/effect/${CATEGORY_ICON[c]}.webp`, `class="c-${c.split("_")[0]}" title="${esc(categoryName(c))}"`));
      const rest = cats.slice(fits);
      const more = rest.length ? `<span class="more" title="${esc(rest.map(categoryName).join(", "))}">+${rest.length}</span>` : "";
      return `<span class="cats">${shown.join("")}${more}</span>`;
    };
    const { listed, calm } = spellOrder(own, m.mp);
    const hits = [...listed, ...calm]; // the ones that cannot touch you last (owner, 2026-11-26: no line apart)
    const all = passive ? [passive, ...hits] : hits;
    // the card's columns (Fable's §9, owner 2026-12-15), shared by all its rows, the folded ones included, so its gates,
    // names and ranges line up: the gate's before the name, as wide as its widest gate, only on a card with a gated
    // spell (an empty cell then says « cast in both »); the range marks' and the hourglass's after the range, as wide as
    // its widest row, none when no row has one
    const widths = all.map((s) => gateWidth(spellGate(s)));
    const gateW = Math.max(0, ...widths.map((w) => w.most));
    // a chip by name may give way, down to NAMED_MIN, once the names keep their first letters (the Exécrabe at
    // 240 px and 110 %: its 56 px column left its spells no name)
    const gateMin = Math.max(0, ...widths.map((w) => w.least));
    const glyphs = Math.min(4, Math.max(0, ...hits.map(markCount))); // the passive row shows none
    const gateCell = (s: Spell) => {
      if (!gateW) return "";
      const gates = spellGate(s);
      return gates.length ? `<span class="gates" title="${esc(gateText(gates))}">${gateMark(gates, icon)}</span>` : `<span class="gates"></span>`;
    };
    const row = (s: Spell) => {
      // its range and how it is shaped (in a line, a diagonal, without line of sight), read at a glance
      const shape = rangeMarks(s).map((k) => `<span class="mk" title="${esc(k.label)}">${navIcon(k.icon)}</span>`).join("") +
        // a bonus the players can dispel: the game's hourglass, last, never dropped (owner, 2026-12-15)
        (dispellableBoost(s) ? `<span class="mk disp" title="${esc(t("spell.dispellableBoost"))}">${img(icon, "spell/dispell/1.webp") || "⧗"}</span>` : "");
      // the range and its marks in two columns of their own, so every range lines up (owner, 2026-11-26)
      const rng = `<span class="rng" title="${esc(rangeTip(s))}">${esc(rangeCaption(s))}</span>${glyphs ? `<span class="mks">${shape}</span>` : ""}`;
      // one that cannot touch you (a buff, a summon) is greyed, but kept: a summon or a state can be the fight
      const off = calm.includes(s) ? " off" : "";
      return `<button class="sp${off}" aria-pressed="false"${title(s)} aria-label="${esc(label(s))}" data-spell="${s.id}">${face(s)}${gateCell(s)}<span class="spn"><span class="spt">${esc(s.name)}</span></span>${badges(s)}${rng}</button>`;
    };
    // what it does from the start of the fight, first (owner, 2026-11-27: the Ravalame's Fanatisme, hit by an enemy
    // it takes 1 turn off Frappe Cardinale): « Passif » in the range's column, its sheet on hover like the others
    const passiveRow = passive
      ? `<button class="sp passive" aria-pressed="false"${show.hoverPeek ? "" : ` title="${esc(`${t("spells.passive")} · ${passive.name}`)}"`} aria-label="${esc(`${t("spells.passive")} · ${passive.name}`)}" data-spell="${passive.id}">${face(passive)}${gateCell(passive)}<span class="spn"><span class="spt">${esc(passive.name)}</span></span>${badges(passive)}<span class="rng">${esc(t("spells.passive"))}</span>${glyphs ? `<span class="mks"></span>` : ""}</button>`
      : "";
    const rest = hits.slice(SPELL_ROWS);
    const folded = rest.length
      ? `<details class="spmore" data-monster="${m.id}"><summary>${esc(t(rest.length > 1 ? "spells.more" : "spells.moreOne", { count: rest.length }))}</summary><div class="spells">${rest.map(row).join("")}</div></details>`
      : "";
    // under the card's own width the effect badges go altogether, so the name keeps NAME_MIN (styles.css, one
    // container rule per step of 10 px)
    const markW = glyphs ? glyphs * ROW_ICON + (glyphs - 1) * MARK_GAP : 0;
    const cut = Math.ceil((ROW_FIXED + NAME_MIN + (gateW ? gateW + 7 : 0) + (markW ? markW + 7 : 0)) / 10) * 10;
    const gateStyle = gateMin < gateW ? `--gate-w:${gateW}px;--gate-min:${gateMin}px` : `--gate-w:${gateW}px`;
    const cols = (gateW ? ` data-gate${gateMin < gateW ? " data-gate-cut" : ""} style="${gateStyle}"` : "") + (glyphs ? ` data-mks="${glyphs}"` : "") + ` data-cut="${cut}"`;
    return `<div class="spellbox" data-monster="${m.id}"${cols}><div class="spells">${passiveRow}${hits.slice(0, SPELL_ROWS).map(row).join("")}</div>${folded}</div>`;
  }
  return "";
}

/** Redraws a card's stats (`node`, a « .lvlstats ») from renderStats' new HTML, in place: every part is replaced but
 * the one holding a control (the slider, the Songes field), which stays the same element, so a drag or the typing
 * goes on. The two renderings of one monster have the same parts. */
export function patchStats(node: HTMLElement, html: string): void {
  const holder = node.ownerDocument.createElement("div");
  holder.innerHTML = html;
  const fresh = holder.firstElementChild as HTMLElement | null;
  if (!fresh) return;
  // a part holding a control is gone through, its other parts replaced; a control keeps itself and takes the new
  // rendering's value, checked and disabled state; a part's classes follow (the Songes field lit or not). The stats
  // sheet's button keeps itself too, its words updated and its aria-expanded kept: a sheet pinned from it is closed
  // by a second click on that very node
  const kept = "input, .allstats";
  const sync = (old: HTMLElement, next: HTMLElement): void => {
    const a = [...old.children] as HTMLElement[];
    const b = [...next.children] as HTMLElement[];
    if (a.length !== b.length || old.tagName !== next.tagName) return old.replaceWith(next);
    if (old.className !== next.className) old.className = next.className;
    a.forEach((child, k) => {
      const twin = b[k];
      if (child instanceof HTMLInputElement && twin instanceof HTMLInputElement) {
        if (child.value !== twin.value && child.type !== "radio") child.value = twin.value;
        child.checked = twin.checked;
        child.disabled = twin.disabled;
        return;
      }
      if (child.classList.contains("allstats") && twin.classList.contains("allstats")) {
        for (const name of ["data-stats", "aria-label", "title"]) {
          const value = twin.getAttribute(name);
          if (value === null) child.removeAttribute(name);
          else if (child.getAttribute(name) !== value) child.setAttribute(name, value);
        }
        return;
      }
      if (!child.querySelector(kept)) return child.replaceWith(twin);
      sync(child, twin);
    });
  };
  sync(node, fresh);
}

/** Tags from the vocabulary as badges: danger, then tip, then mechanic; unknown ids skipped; "" when none shown. */
/** A badge's icon: a state badge (« Met en état · Pesanteur ») shows its first state's own icon when known, other
 * badges their tag's icon. */
function tagIcon(tag: Tag, spec: TagSpec, vocab: Vocabulary): string | null {
  if ((tag.id === "inflicts" || tag.id === "state") && tag.param && vocab.stateIcons) {
    const first = tag.param.trim().split(/,\s*/)[0];
    const name = Object.keys(vocab.stateIcons)
      .filter((k) => k !== "_note" && (first === k || first.startsWith(`${k} `)))
      .sort((a, b) => b.length - a.length)[0];
    if (name) return vocab.stateIcons[name];
  }
  return spec.icon;
}

/** A folded monster's danger badges as small icons (at most 3, then « +N »), the labels in its accessible name and,
 * without the hover preview, in its tooltip (the preview shows the badges, a tooltip would cover it). "" when it has
 * none or the danger badges are hidden. */
function dangerCue(summary: MonsterSummary | undefined, vocab: Vocabulary, show: Display, icon: IconUrl): string {
  if (!show.tagsDanger) return "";
  const danger = (summary?.tags ?? []).filter((tag) => tagKind(tag, vocab) === "danger");
  if (!danger.length) return "";
  const labels = danger.map((tag) => frenchSpaces(tagLabel(vocab.tags[tag.id])) + (tag.param?.trim() ? ` · ${frenchSpaces(tag.param.trim())}` : ""));
  const icons = danger.slice(0, 3).map((tag) => {
    const path = tagIcon(tag, vocab.tags[tag.id], vocab);
    return `<span class="ic-d">${(path ? img(icon, path) : "") || '<i class="dot" aria-hidden="true"></i>'}</span>`;
  });
  const more = danger.length > 3 ? `<small>+${danger.length - 3}</small>` : "";
  const all = esc(labels.join(", "));
  const title = show.hoverPeek ? "" : ` title="${all}"`;
  return `<span class="mdanger"${title} aria-label="${all}">${icons.join("")}${more}</span>`;
}

export function renderTags(list: Tag[], vocab: Vocabulary, show: Display, icon: IconUrl, cls = "tags"): string {
  const known = list.filter((tag) => vocab.tags[tag.id]);
  const tags = TAG_ORDER.flatMap((k) => (show[TAG_SHOWN[k]] ? known.filter((tag) => tagKind(tag, vocab) === k) : []));
  if (!tags.length) return "";
  // every badge is shown, however many (owner, 2026-11-24): danger, then mechanic, then tip
  const badge = (tag: Tag) => {
    const spec = vocab.tags[tag.id];
    const colour = tagKind(tag, vocab)!;
    // no icon (or a missing file): a small dot in the badge's colour keeps the labels aligned
    const path = tagIcon(tag, spec, vocab);
    const ic = (path ? img(icon, path) : "") || '<i class="dot" aria-hidden="true"></i>';
    const param = tag.param?.trim() ? ` · ${escText(frenchSpaces(tag.param.trim()))}` : "";
    // the category is told by colour on screen, and in words to screen readers
    const kind = `<span class="sr-only">${esc(t(TAG_KIND_LABEL[colour]))}, </span>`;
    // a phase badge with HP thresholds says just them: « Change de phase · 70 % | 30 % » (owner, 2026-11-19)
    const steps = tag.id === "phase" ? phaseThresholds([tag.param ?? ""]) : [];
    const shown = steps.length ? ` · ${escText(frenchSpaces(steps.map((p) => `${p} %`).join(" | ")))}` : param;
    // the text in one span: the badge is a flexbox, and a raised ordinal (« 4<sup>e</sup> ») split loose text into
    // three columns (« Se rend invisible · … dès son 4 », « e », « tour »; owner, 2026-12-08)
    return `<span class="tag ${colour}">${kind}${ic}<span class="tl">${escText(frenchSpaces(tagLabel(spec)))}${shown}</span></span>`;
  };
  return `<div class="${cls}">${tags.map(badge).join("")}</div>`;
}

/** The HP percentages at which a monster changes phase, read off its « Change de phase » badges: only those after
 * « à » / « at » (« à 75, 50 et 25 % PV », « à 70 % et 40 % PV »), not a heal or another percentage (« soin 25 % »). */
export function phaseThresholds(phases: string[]): number[] {
  const out: number[] = [];
  for (const text of phases) {
    for (const m of text.matchAll(/(?<![\p{L}])(?:à|at)\s+((?:\d+\s*%?\s*(?:,|et|and)\s*)*\d+)\s*%/giu)) {
      for (const n of m[1].match(/\d+/g) ?? []) out.push(Number(n));
    }
  }
  return [...new Set(out)].sort((a, b) => b - a);
}
