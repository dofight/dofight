/** Is the player inside a Songe (the Infinite Dreams), from the map header in the top-left corner?
 *
 * Outside, the header is the zone name and the map coordinates (« Astrub (Tainela) », « 1, -34 »). Inside a Songe it
 * has no coordinates but the dream's lines: « Pensées oniriques », « Palier I · Profondeur 1 », « Songe 1 » on a French
 * client, « Dream Thoughts », « Bracket I · Depth 1 », « Nightmare 1 » on an English one (seen in the game, 2026-11-19). The first line changes with the
 * floor; « Palier » (I to V) and « Profondeur » (up to 26) are always there with their number, so those words decide, read loosely (the
 * OCR may say « Profondeur l », « Pa1ier », glue the words…). */
import { editDistance } from "../search";
import type { OcrLine } from "./ocr";

const CORNER = { maxX: 600, maxY: 240 }; // the header's corner (a little taller than for the zone: three lines)

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// « Palier »/« Bracket » and « Profondeur »/« Depth »: one of each pair is enough (a word may be cut or misread)
const WORDS = ["palier", "profondeur", "bracket", "depth"];

function isDreamWord(word: string): boolean {
  return word.length >= 4 && WORDS.some((w) => editDistance(word, w) <= (w.length >= 8 ? 2 : 1));
}

// the number after the word: digits, or the floor's Roman numeral (the OCR reads « I » as « l » at times)
const NUMBER = /^([0-9]+|[ivxl]{1,4})$/;

/** A dream word followed by its number, glued (« Profondeur26 », « PalierI ») or as the next word (« Palier I »).
 * The number is what tells the header from a zone named after the depths: « La Source (Profondeurs Turquoise) »,
 * « Profondeurs Marines » are one letter from « Profondeur » but never followed by a number (owner, 2026-12-21). */
function hasDreamWord(text: string): boolean {
  const words = fold(text).split(/[^a-z0-9]+/).filter(Boolean);
  return words.some((word, i) => {
    for (let cut = word.length; cut >= 4; cut--) {
      const rest = word.slice(cut);
      if (rest && !NUMBER.test(rest)) continue;
      if (isDreamWord(word.slice(0, cut)) && (rest !== "" || NUMBER.test(words[i + 1] ?? ""))) return true;
    }
    return false;
  });
}

export function inDream(lines: OcrLine[]): boolean {
  return lines.some((l) => l.x < CORNER.maxX && l.y < CORNER.maxY && hasDreamWord(l.text));
}
