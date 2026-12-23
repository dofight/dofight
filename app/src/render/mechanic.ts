import { frenchSpaces, t } from "../i18n";
import type { Aberration, Mechanic } from "../types";
import { withPositions } from "../travel";
import { esc, escText } from "./html";
import { icon as navIcon, songesIcon } from "./icons";

/** The chips of a room's mechanics (« ⓘ Cycle lunaire »), in the room header; ids with no sheet are skipped, and so
 * are, in La Source's Aventure (`aventure`), the sheets that exist only in Avancé. "" when there is none. Hovering a
 * chip previews its sheet beside the panel, a click pins it (main.ts). */
export function renderMechanicChips(ids: string[] | undefined, mechanics: Map<string, Mechanic> | undefined, extra = "", aventure = false): string {
  const chips = (ids ?? [])
    .filter((id) => mechanics?.has(id) && !(aventure && mechanics.get(id)!.adventure?.absent))
    .map((id) => `<button class="mech" aria-expanded="false" data-mechanic="${esc(id)}">${navIcon("info")}${esc(mechanics!.get(id)!.title)}</button>`);
  if (extra) chips.push(extra);
  return chips.length ? `<div class="mechs">${chips.join("")}</div>` : "";
}

/* ---------- « En Songes » (F15, owner 2026-12-15): what the Songes change for a boss, the game's own words ---------- */

/** The chip of a boss the Songes change, outside Songes mode: last in its mechanic chips' row, the spiral instead of
 * the « i ». It is a `.mech`: hovering it previews its sheet, a click pins it, as a mechanic chip (main.ts). */
export const songesChip = (a: Aberration): string =>
  `<button class="mech songes" aria-expanded="false" data-songes="${a.id}">${songesIcon()}${esc(t("songes.chip"))}</button>`;

/** One paragraph per line of the game's text: the block's and the chip's sheet's. */
const songesLines = (a: Aberration): string =>
  a.text.split("\n").map((l) => l.trim()).filter(Boolean)
    .map((l) => `<p${/^[•·-]\s/.test(l) ? ' class="pt"' : ""}>${escText(frenchSpaces(l))}</p>`).join("");

/** In Songes mode, on the boss's card, unfolded: between its summary (and mechanic chips) and its spells. Its header
 * « En Songes » with the spiral, the game's title, its lines. */
export const renderSongesBlock = (a: Aberration): string =>
  `<section class="songes-block" aria-label="${esc(t("songes.block"))}">`
  + `<div class="songes-head">${songesIcon()}<span>${esc(t("songes.block"))}</span></div>`
  + `<b class="songes-title">${esc(a.title)}</b>${songesLines(a)}</section>`;

/** The chip's sheet, beside the panel: the game's title first, as a mechanic sheet's (pinned, barHead moves it into
 * its bar), then its lines. No « En Songes » header: the Aberration says it already (owner, 2026-12-16). */
export const renderSongesSheet = (a: Aberration): string =>
  `<div class="mob peek mech-sheet songes-sheet"><b>${esc(a.title)}</b>${songesLines(a)}</div>`;

/** A point of a sheet: the term before its first colon (« Pleine lune : … ») in bold, to scan the list. */
function point(text: string): string {
  const p = frenchSpaces(text);
  const term = /^([^:]{1,32}?)[\s  ]:/.exec(p);
  if (term) return `<li><b>${escText(term[1])}</b>${withPositions(escText(p.slice(term[1].length)))}</li>`;
  return `<li>${withPositions(escText(p))}</li>`;
}

/** A mechanic's sheet, for the preview window: its title, the gist, one bullet per point. A hover preview has no link
 * (it closes when the pointer leaves the chip); a sheet pinned by a click can be reached, so it links to its guide
 * section (owner, 2026-11-18). */
export function renderMechanicSheet(m: Mechanic, opts: { link?: boolean } = {}): string {
  const points = m.points.map(point).join("");
  const guide =
    opts.link && m.guide && /^https:\/\//.test(m.guide)
      ? `<a class="guide" href="${esc(m.guide)}" target="_blank" rel="noopener">${t("room.guide")}${navIcon("external")}</a>`
      : "";
  return `<div class="mob peek mech-sheet"><b>${esc(m.title)}</b><div class="gist">${escText(frenchSpaces(m.gist))}</div><ul class="bullets">${points}</ul>${guide}</div>`;
}
