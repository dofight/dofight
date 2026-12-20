/** The preview pages of shared links (F20, stage 2; owner, 2026-12-17: « A »): a page per dungeon and per boss, in
 * each language, written at build time into the presentation (vite.web.config.ts, dist-site/). Discord reads a link's
 * HTML and runs none of its script, so every « /app/?d=… » showed the web version's one preview; these pages carry the
 * place's own name and description, then send a visitor on to the web version (site.ts `stubPath`, `shareLink`).
 * A sub-area or a Songe group has none: its link keeps the web version's preview. Not indexed (« noindex »): the web
 * version is the page. Run in Node by the build: nothing from the panel's modules. */
import type { Lang } from "../i18n";
import { SITE_ADDRESS, addressOf, stubPath, type Place } from "../site";
import { esc } from "./esc";

/** What a preview needs from the snapshot (data/snapshot/dungeons.json and monsters.json, French or English). */
export interface PreviewData {
  dungeons: { id: number; name: string; level: number; monsterIds: number[] }[];
  monsters: { id: number; name: string; boss?: boolean; levelMin: number; levelMax: number; dungeonIds: number[] }[];
}

const WORDS = {
  fr: {
    dungeon: (level: number, boss: string[], count: number) =>
      `Donjon niveau ${level}${boss.length ? ` · Boss : ${boss.join(", ")}` : ""} · ${count} monstre${count > 1 ? "s" : ""}. Résistances, sorts et dangers de chaque monstre dans la version web de Dofight.`,
    boss: (min: number, max: number, dungeon?: string) =>
      `Boss ${min === max ? `niveau ${min}` : `niveaux ${min} à ${max}`}${dungeon ? ` · ${dungeon}` : ""}. Résistances, sorts et dangers dans la version web de Dofight.`,
    open: "Ouvrir dans la version web de Dofight",
    locale: "fr_FR",
  },
  en: {
    dungeon: (level: number, boss: string[], count: number) =>
      `Dungeon level ${level}${boss.length ? ` · Boss: ${boss.join(", ")}` : ""} · ${count} monster${count > 1 ? "s" : ""}. Resistances, spells and dangers of each monster in Dofight's web version.`,
    boss: (min: number, max: number, dungeon?: string) =>
      `Boss ${min === max ? `level ${min}` : `level ${min} to ${max}`}${dungeon ? ` · ${dungeon}` : ""}. Resistances, spells and dangers in Dofight's web version.`,
    open: "Open in Dofight's web version",
    locale: "en_GB",
  },
} as const;

function page(lang: Lang, place: Place, title: string, description: string): string {
  const to = addressOf({ pathname: "/app/", search: "", hash: "" }, place, lang);
  const self = `${SITE_ADDRESS}${stubPath(place, lang)}`;
  return [
    "<!DOCTYPE html>",
    `<html lang="${lang}">`,
    "<head>",
    '<meta charset="utf-8">',
    `<title>${esc(title)} · Dofight</title>`,
    '<meta name="robots" content="noindex">',
    `<meta name="description" content="${esc(description)}">`,
    `<link rel="canonical" href="${esc(SITE_ADDRESS + to)}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Dofight">',
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(self)}">`,
    `<meta property="og:locale" content="${WORDS[lang].locale}">`,
    // the logo as a small picture beside the text, not the presentation's wide screenshot (owner, 2026-12-20)
    `<meta property="og:image" content="${SITE_ADDRESS}/images/share.png">`,
    '<meta property="og:image:width" content="256">',
    '<meta property="og:image:height" content="256">',
    '<meta name="twitter:card" content="summary">',
    '<meta name="theme-color" content="#30343a">',
    `<meta http-equiv="refresh" content="0; url=${esc(to)}">`,
    `<script>location.replace(${JSON.stringify(to).replace(/</g, "\\u003c")} + location.hash);</script>`,
    '<link rel="icon" href="/images/favicon.png">',
    "</head>",
    `<body><p><a href="${esc(to)}">${esc(WORDS[lang].open)}</a></p></body>`,
    "</html>",
    "",
  ].join("\n");
}

/** Every preview page, by its path in dist-site/ (« d/1/index.html », « en/m/147/index.html »). */
export function sharePages(fr: PreviewData, en: PreviewData): Map<string, string> {
  const out = new Map<string, string>();
  for (const [lang, data] of [["fr", fr], ["en", en]] as const) {
    const monsters = new Map(data.monsters.map((m) => [m.id, m]));
    const dungeons = new Map(data.dungeons.map((d) => [d.id, d]));
    const words = WORDS[lang];
    const at = (place: Place) => `${stubPath(place, lang)!.slice(1)}index.html`;
    for (const d of data.dungeons) {
      const bosses = d.monsterIds.map((id) => monsters.get(id)).filter((m) => m?.boss).map((m) => m!.name);
      out.set(at({ d: d.id }), page(lang, { d: d.id }, d.name, words.dungeon(d.level, bosses, d.monsterIds.length)));
    }
    for (const m of data.monsters) {
      if (!m.boss) continue;
      const dungeon = m.dungeonIds.map((id) => dungeons.get(id)).find(Boolean);
      out.set(at({ m: m.id }), page(lang, { m: m.id }, m.name, words.boss(m.levelMin, m.levelMax, dungeon?.name)));
    }
  }
  return out;
}
