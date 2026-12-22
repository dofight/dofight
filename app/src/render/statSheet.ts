import { getLang, t } from "../i18n";
import { sheetStats, type CardLevel } from "../levels";
import type { CharacteristicRow, Characteristics, Monster } from "../types";
import { esc, img, type IconUrl } from "./html";
import { levelRow } from "./monster";

/** The stats sheet's width beside the panel: two columns of characteristics (styles.css .statsheet). */
export const STATS_WIDTH = 320;

/** The game's id of the Initiative characteristic. */
const INITIATIVE_ID = 44;

/** A number as the card writes it: thousands apart, « min – max » when no level is sure. */
const shown = (v: number | [number, number]): string =>
  (Array.isArray(v) ? `${v[0]} – ${v[1]}` : `${v}`).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** A monster's stats sheet (F18, owner 2026-12-17): beside the card like a spell's sheet, every characteristic the
 * data holds for the grade shown, zeros included and dimmed, as the data holds them but for Tacle, Fuite, Retrait and Esquive PA/PM, derived as the game
 * shows them (levels.ts DERIVED_IDS, owner 2026-12-17), in the game's groups and
 * order, with the game's labels and icons (data/snapshot/characteristics.json). The level line is the card's own
 * (levelRow): the grade chips, or in a Songe the level field; at a Songes level the values the Songes are not
 * known to scale are the reference grade's, marked « * », and above the reference level the values computed within 1
 * of the game are marked « ≈ », each with its note. Without `controls` (the hover preview) the level is written. */
export function renderStatSheet(
  m: Monster,
  table: Characteristics,
  at: CardLevel | undefined,
  songe: boolean,
  icon: IconUrl,
  controls = true,
): string {
  // a Songes level the game does not scale (no `scale`): the ranges, as the card shows them
  const stats = sheetStats(m, at) ?? sheetStats(m, { kind: "songe", level: null });
  if (!stats) return "";
  const lang = getLang();
  const row = (r: CharacteristicRow): string => {
    const v = stats.value(r.id);
    const ref = stats.reference.has(r.id);
    const approx = stats.approx.has(r.id);
    const cls = `srow${v === 0 ? " zero" : ""}${ref ? " ref" : ""}${approx ? " approx" : ""}`;
    return `<div class="${cls}" data-id="${r.id}">${r.icon ? img(icon, r.icon) : ""}<span class="sn">${esc(r.name[lang] || r.name.fr)}</span><span class="sv">${approx ? "≈\u00a0" : ""}${shown(v)}</span></div>`;
  };
  // La Source's Aventure card shows no life nor initiative (as the card): its level is the strongest character's
  const adv = m.aventure === true;
  const groups = table.groups
    .map((g) => `<section class="sgroup"><h4>${esc(g.name[lang] || g.name.fr)}</h4><div class="srows">${g.rows.filter((r) => !(adv && r.id === INITIATIVE_ID)).map(row).join("")}</div></section>`)
    .join("");
  const has = (set: Set<number>) => table.groups.some((g) => g.rows.some((r) => set.has(r.id)));
  const notes = m.scale
    ? [has(stats.approx) ? t("stats.approxNote") : ""].filter(Boolean)
    : [];
  const note = notes.length ? `<p class="srefnote">${notes.map(esc).join("<br>")}</p>` : "";
  return `<div class="pop statsheet" data-monster="${m.id}"><b class="pname">${esc(m.name)}</b><div class="prange"><span class="k">${esc(t("stats.title"))}</span></div>` +
    (adv ? "" : `<div class="lvl stats">${levelRow(m, at, songe, controls)}</div>`) +
    `<div class="sgroups">${adv ? "" : `<div class="srows hp">${row(table.hp)}</div>`}${groups}</div>${note}</div>`;
}
