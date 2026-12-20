import { describe, expect, it } from "vitest";
import { shareLink, stubPath } from "../src/site";
import { sharePages, type PreviewData } from "../src/web/sharePages";

// F20, stage 2 (owner, 2026-12-17, « A »): a page per dungeon and per boss, written at build time, so that a link
// pasted in Discord shows that dungeon or boss instead of the web version's one preview
const fr: PreviewData = {
  dungeons: [{ id: 1, name: "Cour du Bouftou Royal", level: 30, monsterIds: [147, 101] }],
  monsters: [
    { id: 147, name: "Bouftou Royal", boss: true, levelMin: 30, levelMax: 30, dungeonIds: [1] },
    { id: 101, name: "Bouftou", boss: false, levelMin: 1, levelMax: 5, dungeonIds: [1] },
    { id: 9, name: "Chef <seul>", boss: true, levelMin: 100, levelMax: 120, dungeonIds: [] },
  ],
};
const en: PreviewData = {
  dungeons: [{ id: 1, name: "Royal Gobball's Court", level: 30, monsterIds: [147, 101] }],
  monsters: [
    { id: 147, name: "Royal Gobball", boss: true, levelMin: 30, levelMax: 30, dungeonIds: [1] },
    { id: 101, name: "Gobball", boss: false, levelMin: 1, levelMax: 5, dungeonIds: [1] },
    { id: 9, name: "Lone <chief>", boss: true, levelMin: 100, levelMax: 120, dungeonIds: [] },
  ],
};

describe("the preview pages of shared links (F20)", () => {
  const pages = sharePages(fr, en);

  it("writes one page per dungeon and per boss, in each language, nothing for other monsters", () => {
    expect([...pages.keys()].sort()).toEqual(["d/1/index.html", "en/d/1/index.html", "en/m/147/index.html", "en/m/9/index.html", "m/147/index.html", "m/9/index.html"]);
  });

  it("gives Discord the dungeon's name, level, boss and count, and sends a visitor on to the web version", () => {
    const page = pages.get("d/1/index.html")!;
    expect(page).toContain('<html lang="fr">');
    expect(page).toContain('<meta property="og:title" content="Cour du Bouftou Royal">');
    expect(page).toContain('<meta property="og:description" content="Donjon niveau 30 · Boss : Bouftou Royal · 2 monstres. Résistances, sorts et dangers de chaque monstre dans la version web de Dofight.">');
    expect(page).toContain('<meta property="og:url" content="https://dofight.github.io/d/1/">');
    expect(page).toContain('<meta http-equiv="refresh" content="0; url=/app/?d=1">');
    expect(page).toContain('<meta name="robots" content="noindex">');
    // the logo, small beside the text (owner, 2026-12-20)
    expect(page).toContain('<meta property="og:image" content="https://dofight.github.io/images/share.png">');
    expect(page).toContain('<meta name="twitter:card" content="summary">');
    const english = pages.get("en/d/1/index.html")!;
    expect(english).toContain('<meta property="og:title" content="Royal Gobball&#39;s Court">');
    expect(english).toContain("Dungeon level 30 · Boss: Royal Gobball · 2 monsters.");
    expect(english).toContain('content="0; url=/app/?d=1&amp;lang=en"');
  });

  it("names a boss's dungeon, or its levels when it has none, and escapes the names", () => {
    expect(pages.get("m/147/index.html")).toContain('content="Boss niveau 30 · Cour du Bouftou Royal. Résistances, sorts et dangers dans la version web de Dofight."');
    expect(pages.get("m/9/index.html")).toContain('<meta property="og:title" content="Chef &lt;seul&gt;">');
    expect(pages.get("en/m/9/index.html")).toContain('content="Boss level 100 to 120. Resistances, spells and dangers in Dofight&#39;s web version."');
  });

  it("the app's « Partager » copies the page's address where there is one", () => {
    expect(stubPath({ d: 1 }, "fr")).toBe("/d/1/");
    expect(stubPath({ m: 147 }, "en")).toBe("/en/m/147/");
    expect(stubPath({ z: "Astrub" }, "fr")).toBeNull();
    expect(shareLink({ d: 1 }, "en", true)).toBe("https://dofight.github.io/en/d/1/");
    expect(shareLink({ m: 101 }, "fr", false)).toBe("https://dofight.github.io/app/?m=101");
  });
});
