/** The web build's size budget, checked at the end of each build (vite.web.config.ts): a page that grows past it
 * fails to build rather than reaching players slower. In bytes; the code and the data as the network carries them
 * (gzipped: GitHub Pages gzips at about level 5, measured 2026-12-14), the whole folder as it sits on the site. */
export const BUDGET = {
  js: 120 * 1024,
  css: 13 * 1024, // 10.3 KB at 1.25.0; 12 KB until 1.34.2 (12,282 bytes), raised by the owner, 2026-12-25
  frenchData: 2 * 1024 * 1024,
  total: 120 * 1024 * 1024,
};

/** What the app fetches at start, in French (load.ts loadSnapshot). */
export const FRENCH_DATA = [
  "snapshot/dungeons.json",
  "snapshot/monsters.json",
  "snapshot/spells.json",
  "snapshot/grades.json",
  "snapshot/achievements.json",
  "snapshot/boss-achievements.json",
  "snapshot/songes.json",
  "snapshot/characteristics.json",
  "summaries/index.json",
  "summaries/vocabulary.json",
  "summaries/monsters.json",
  "summaries/zones.json",
  "summaries/mechanics.json",
  "icons/index.json",
  "travel.json",
  "access.json",
];

export interface Sizes {
  js: number;
  css: number;
  frenchData: number;
  total: number;
}

/** What is over the budget, in words (empty when all is within). */
export function overBudget(sizes: Sizes, budget: Sizes = BUDGET): string[] {
  const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
  return (Object.keys(budget) as (keyof Sizes)[])
    .filter((k) => sizes[k] > budget[k])
    .map((k) => `${k}: ${kb(sizes[k])} > ${kb(budget[k])}`);
}

/** The presentation's budget (the root's pages, vite.web.config.ts and tools/web_check.mjs, which keeps the same
 * numbers): each page, with its style and scripts, gzipped; and what its first screen loads (the page, the logo, the
 * hero's backdrop and picture). Nothing from another site, no file of the web page but its pictures. */
export const SITE_BUDGET = {
  html: 40 * 1024,
  firstScreen: 300 * 1024,
};
