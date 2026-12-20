// node --test tools/web_check.test.mjs
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { SITE_BUDGET, siteProblems, webProblems } from "./web_check.mjs";

const root = join(import.meta.dirname, "..");
const read = (path) => readFileSync(join(root, path), "utf8");

/** A web build in a temporary folder: the given files, each with a few bytes. */
function build(paths) {
  const dir = mkdtempSync(join(tmpdir(), "dofight-web-"));
  for (const p of paths) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), "x");
  }
  return dir;
}

const PAGE = ["index.html", "panel.html", "assets/main-abc.js", "assets/main-abc.css", "snapshot/dungeons.json", "icons/1.webp", "icons/2.png"];
const SHOTS = ["shots/fr/a.webp", "shots/fr/b.webp", "shots/en/a.webp", "shots/en/b.webp"];

test("a whole build, with its pictures in both languages, passes", () => {
  const dir = build([...PAGE, ...SHOTS]);
  try {
    assert.deepEqual(webProblems(dir, ["a", "b"]), []);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a missing picture stops it, in either language", () => {
  const dir = build([...PAGE, "shots/fr/a.webp", "shots/fr/b.webp", "shots/en/a.webp"]);
  try {
    assert.deepEqual(webProblems(dir, ["a", "b"]), ["shots/en/b.webp: missing picture (run « pnpm shots »)"]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a file the page does not use, or a hidden one, stops it", () => {
  const dir = build([...PAGE, ...SHOTS, "assets/main-abc.js.map", "notes.md", "icons/.DS_Store"]);
  try {
    const problems = webProblems(dir, ["a", "b"]);
    assert.equal(problems.length, 4);
    assert.ok(problems.some((p) => p.startsWith("assets/main-abc.js.map")));
    assert.ok(problems.some((p) => p.startsWith("notes.md")));
    assert.ok(problems.some((p) => p === "icons/.DS_Store: a hidden file"));
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("no build at all stops it", () => {
  const dir = build([]);
  try {
    assert.match(webProblems(dir, ["a"])[0], /no index\.html/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

// The pictures are taken in the Playwright image of the version the app pins: a bump of one without the other would
// run a test runner against another version's browser, or fail to find it.
test("the pictures' image is the Playwright version app/package.json pins, named by its digest", () => {
  const pinned = JSON.parse(read("app/package.json")).devDependencies["@playwright/test"];
  assert.match(pinned, /^\d+\.\d+\.\d+$/, "an exact version, not a range");
  const image = read("app/e2e/linux-shots.sh").match(/^IMAGE="([^"]+)"$/m)?.[1];
  assert.ok(image, "linux-shots.sh names its image");
  assert.match(image, new RegExp(`^mcr\\.microsoft\\.com/playwright:v${pinned.replace(/\./g, "\\.")}-noble@sha256:[0-9a-f]{64}$`));
});

test("both workflows take the pictures with that script and check both folders, the release before it touches the site", () => {
  for (const wf of [".github/workflows/tests.yml", ".github/workflows/release.yml"]) {
    const text = read(wf);
    assert.ok(text.includes("run: app/e2e/linux-shots.sh"), wf);
    assert.ok(text.includes("node tools/web_check.mjs app/dist-web app/e2e/shots.json"), wf);
    assert.ok(text.includes("node tools/web_check.mjs --site app/dist-site --pictures app/dist-web"), wf);
  }
  const release = read(".github/workflows/release.yml");
  const at = (s) => release.indexOf(s);
  const touched = at("- name: The site, replaced");
  assert.ok(touched > 0, "the job replaces the site's files");
  for (const step of ["app/e2e/linux-shots.sh", "node tools/web_check.mjs app/dist-web", "node tools/web_check.mjs --site app/dist-site --pictures app/dist-web", "--pictures site/app"]) {
    assert.ok(at(step) > 0 && at(step) < touched, `${step}: before the site's files are touched`);
  }
  // the web job never holds the release: after « publish », needed by no job
  assert.match(release, /\n  web:\n    needs: \[publish\]\n/);
  assert.ok(!/needs: \[[^\]]*\bweb\b/.test(release), "no job waits for « web »");
});

/** A presentation in a temporary folder: two pages (French, English) with `body` in each, and what the site needs. */
function site({ fr = "", en = "", extra = [], skip = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "dofight-site-"));
  const page = (lang, body) =>
    `<!doctype html><html lang="${lang}"><head><meta name="google-site-verification" content="x"></head><body><main id="top"><section id="features"></section><section id="faq"></section>${body}</main></body></html>`;
  const files = { "index.html": page("fr", fr), "en/index.html": page("en", en), "robots.txt": "x", "sitemap.xml": "x", ".nojekyll": "", "images/og.jpg": "x", "images/share.png": "x", "images/favicon.png": "x", "d/1/index.html": "x", "en/d/1/index.html": "x", "m/147/index.html": "x", "en/m/147/index.html": "x" };
  for (const p of extra) files[p] = "x";
  for (const [p, body] of Object.entries(files)) {
    if (skip.includes(p)) continue;
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), body);
  }
  return dir;
}
const ANCHORS = { fr: ["top", "features", "faq"], en: ["top", "features", "faq"] };

test("a whole presentation, with the pictures it shows, passes", () => {
  const dir = site({ fr: '<img src="/app/shots/fr/a.webp"><a href="/app/">web</a>', en: '<img src="/app/shots/en/a.webp" loading="lazy"><a href="/app/?lang=en">web</a>' });
  const pictures = build(["shots/fr/a.webp", "shots/en/a.webp"]);
  try {
    assert.deepEqual(siteProblems(dir, pictures, ANCHORS), []);
  } finally {
    rmSync(dir, { recursive: true });
    rmSync(pictures, { recursive: true });
  }
});

test("a lost anchor, a missing picture or one of the other language stops it", () => {
  const dir = site({ fr: '<img src="/app/shots/fr/b.webp">', en: '<img src="/app/shots/fr/a.webp">' });
  const pictures = build(["shots/fr/a.webp"]);
  try {
    const problems = siteProblems(dir, pictures, { ...ANCHORS, en: [...ANCHORS.en, "faq-english"] });
    assert.ok(problems.includes("index.html: /app/shots/fr/b.webp is not in " + pictures));
    assert.ok(problems.includes("en/index.html: /app/shots/fr/a.webp is the other language's picture"));
    assert.ok(problems.includes("en/index.html: no #faq-english, which links name"));
  } finally {
    rmSync(dir, { recursive: true });
    rmSync(pictures, { recursive: true });
  }
});

test("the web page's code or data, something from another site, a stray file or a missing one stops it", () => {
  const dir = site({
    fr: '<script src="/app/assets/main-abc.js"></script><a href="/app/snapshot/monsters.json">x</a>',
    en: '<img src="https://example.com/a.png"><a href="https://discord.gg/x">Discord</a>',
    extra: ["videos/1.mp4", "build.py", "app/index.html"],
    skip: ["robots.txt"],
  });
  const pictures = build([]);
  try {
    const problems = siteProblems(dir, pictures, ANCHORS);
    assert.ok(problems.includes("index.html: names /app/assets/main-abc.js, a file of the web page"));
    assert.ok(problems.includes("index.html: names /app/snapshot/monsters.json, a file of the web page"));
    assert.ok(problems.includes("en/index.html: loads https://example.com/a.png from another site"));
    assert.ok(!problems.some((p) => p.includes("discord.gg")), "a link a visitor follows is not a load");
    assert.ok(problems.includes("robots.txt: missing"));
    assert.ok(problems.includes("videos/1.mp4: not a kind of file the presentation uses"));
    assert.ok(problems.includes("build.py: not a kind of file the presentation uses"));
    assert.ok(problems.some((p) => p.startsWith("app/index.html: the web page's folder")));
  } finally {
    rmSync(dir, { recursive: true });
    rmSync(pictures, { recursive: true });
  }
});

test("a build without the preview pages of shared links stops it (F20)", () => {
  const dir = site({ skip: ["en/d/1/index.html", "m/147/index.html"] });
  const pictures = build([]);
  try {
    const problems = siteProblems(dir, pictures, ANCHORS);
    assert.ok(problems.includes("en/d/: no preview pages of shared links"));
    assert.ok(problems.includes("m/: no preview pages of shared links"));
    assert.ok(!problems.some((p) => p.startsWith("d/:") || p.startsWith("en/m/:")));
  } finally {
    rmSync(dir, { recursive: true });
    rmSync(pictures, { recursive: true });
  }
});

test("a first screen over its budget stops it; lazy pictures do not count", () => {
  const big = "x".repeat(SITE_BUDGET.firstScreen);
  const dir = site({ fr: '<img src="/images/hero.jpg">', en: '<img src="/images/hero.jpg" loading="lazy">' });
  writeFileSync(join(dir, "images/hero.jpg"), big);
  const pictures = build([]);
  try {
    const problems = siteProblems(dir, pictures, ANCHORS);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /^index\.html: its first screen loads \d+ KB > 300 KB$/);
  } finally {
    rmSync(dir, { recursive: true });
    rmSync(pictures, { recursive: true });
  }
});

test("the presentation's budget is the build's", () => {
  const budget = read("app/src/web/budget.ts");
  assert.match(budget, new RegExp(`html: ${SITE_BUDGET.html / 1024} \\* 1024`));
  assert.match(budget, new RegExp(`firstScreen: ${SITE_BUDGET.firstScreen / 1024} \\* 1024`));
});

test("the real anchors list names both languages", () => {
  const anchors = JSON.parse(read("app/site/anchors.json"));
  for (const id of ["features", "reads", "ankama", "install", "faq", "faq-allowed"]) {
    assert.ok(anchors.fr.includes(id) && anchors.en.includes(id), id);
  }
});
