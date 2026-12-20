// The site as it goes to dofight.github.io, checked before the release's « web » job touches the site's repo
// (release.yml): the web page (/app/, app/dist-web) has every picture of the presentation, in French and in English,
// and nothing it does not need; the presentation (/, /en/, app/dist-site) has its two pages, every anchor a link may
// name, the pictures it shows, nothing of the web page's code or data, nothing from another site, the files the site
// needs around it, and stays within its budget. The builds fail over their own budgets (app/vite.web.config.ts), and
// the pictures' script over theirs (app/e2e/shots.spec.ts); this is the last look before anything leaves the job.
//
//   node tools/web_check.mjs app/dist-web app/e2e/shots.json               the web page
//   node tools/web_check.mjs --site app/dist-site --pictures app/dist-web   the presentation, with those pictures
//                                                                            (« --pictures site/app »: the site's own)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

/** What the page is made of: its pages, code, style, data and pictures. Anything else (a source map, a stray
 * Markdown file, an archive) is not meant for the site. */
export const ALLOWED = new Set([".html", ".js", ".css", ".json", ".png", ".webp", ".svg", ".ico"]);
export const LANGS = ["fr", "en"];

const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });

/** What is wrong with the build in `dir` for the pictures `ids` (empty when all is well). */
export function webProblems(dir, ids) {
  if (!existsSync(join(dir, "index.html"))) return [`${dir}: no index.html (run « pnpm build:web »)`];
  const problems = [];
  for (const file of files(dir)) {
    const rel = relative(dir, file).split(sep).join("/");
    const ext = rel.includes(".") ? rel.slice(rel.lastIndexOf(".")) : "";
    if (!ALLOWED.has(ext.toLowerCase())) problems.push(`${rel}: not a kind of file the page uses`);
    // the site is published without Jekyll (.nojekyll), but a dot-file is never part of the page
    if (rel.split("/").some((part) => part.startsWith("."))) problems.push(`${rel}: a hidden file`);
  }
  for (const lang of LANGS) {
    for (const id of ids) {
      const rel = `shots/${lang}/${id}.webp`;
      if (!existsSync(join(dir, rel))) problems.push(`${rel}: missing picture (run « pnpm shots »)`);
    }
  }
  return problems;
}

/** The presentation's budget, in bytes (the same numbers as app/src/web/budget.ts SITE_BUDGET, which a test compares):
 * each page gzipped as GitHub Pages sends it, and what its first screen loads (the page, then every picture it fetches
 * at once: not « loading="lazy" », and the style's backgrounds). */
export const SITE_BUDGET = { html: 40 * 1024, firstScreen: 300 * 1024 };
/** What the presentation is made of; « .nojekyll » is the one hidden file it needs (GitHub Pages serves files as
 * they are). */
export const SITE_ALLOWED = new Set([".html", ".png", ".jpg", ".webp", ".txt", ".xml"]);
export const SITE_NEEDS = ["index.html", "en/index.html", "robots.txt", "sitemap.xml", ".nojekyll", "images/og.jpg", "images/share.png", "images/favicon.png"];
export const PAGES = { fr: "index.html", en: "en/index.html" };
/** Where the preview pages of shared links are: a dungeon's (« d ») and a boss's (« m »), in each language. */
export const PREVIEWS = ["d", "m", "en/d", "en/m"];
const ANCHORS = JSON.parse(readFileSync(join(import.meta.dirname, "../app/site/anchors.json"), "utf8"));

/** The files a page fetches by itself (pictures, style, scripts, frames), as written in it. */
const fetched = (html) => [
  ...[...html.matchAll(/<(?:img|script|iframe|source|video|audio|embed)\b[^>]*?\bsrc="([^"]+)"/g)].map((m) => m[1]),
  ...[...html.matchAll(/<link\b(?=[^>]*\brel="(?:stylesheet|preload|modulepreload|icon)")[^>]*?\bhref="([^"]+)"/g)].map((m) => m[1]),
  ...[...html.matchAll(/url\(["']?([^)"']+)["']?\)/g)].map((m) => m[1]),
];

/** What is wrong with the presentation in `dir`, whose pages show the web page's pictures from `pictures` (the web
 * build, or the site's app/ folder already published); empty when all is well. */
export function siteProblems(dir, pictures, anchors = ANCHORS) {
  if (!existsSync(join(dir, "index.html"))) return [`${dir}: no index.html (run « pnpm build:web »)`];
  const problems = [];
  for (const need of SITE_NEEDS) if (!existsSync(join(dir, need))) problems.push(`${need}: missing`);
  // the preview pages of shared links (app/src/web/sharePages.ts, F20): the app's « Partager » copies their addresses,
  // so a build without them would publish a 404 for every dungeon and boss shared
  for (const folder of PREVIEWS) {
    const at = join(dir, folder);
    const count = existsSync(at) ? readdirSync(at).filter((id) => existsSync(join(at, id, "index.html"))).length : 0;
    if (!count) problems.push(`${folder}/: no preview pages of shared links`);
  }
  for (const file of files(dir)) {
    const rel = relative(dir, file).split(sep).join("/");
    if (rel === ".nojekyll") continue;
    if (rel === "app" || rel.startsWith("app/")) problems.push(`${rel}: the web page's folder, which the presentation must not hold`);
    const ext = rel.includes(".") ? rel.slice(rel.lastIndexOf(".")) : "";
    if (!SITE_ALLOWED.has(ext.toLowerCase())) problems.push(`${rel}: not a kind of file the presentation uses`);
    if (rel.split("/").some((part) => part.startsWith("."))) problems.push(`${rel}: a hidden file`);
  }
  for (const [lang, page] of Object.entries(PAGES)) {
    if (!existsSync(join(dir, page))) continue;
    const html = readFileSync(join(dir, page), "utf8");
    if (!new RegExp(`<html lang="${lang}"`).test(html)) problems.push(`${page}: not the ${lang} page`);
    if (!/<meta name="google-site-verification" content="[^"]+">/.test(html)) problems.push(`${page}: no Search Console verification`);
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const id of anchors[lang] ?? []) if (!ids.has(id)) problems.push(`${page}: no #${id}, which links name`);
    // the web page: its address, and its pictures (those of the page's language); nothing of its code or data
    for (const [, link] of html.matchAll(/(?:href|src)="(\/app\/[^"]*)"/g)) {
      const shot = link.match(/^\/app\/(shots\/(fr|en)\/[\w-]+\.webp)$/);
      if (shot) {
        if (shot[2] !== lang) problems.push(`${page}: ${link} is the other language's picture`);
        if (!existsSync(join(pictures, shot[1]))) problems.push(`${page}: ${link} is not in ${pictures}`);
      } else if (link !== "/app/" && link !== "/app/?lang=en") problems.push(`${page}: names ${link}, a file of the web page`);
    }
    const urls = fetched(html);
    for (const url of urls) if (/^(https?:)?\/\//.test(url) && !url.startsWith("https://dofight.github.io/")) problems.push(`${page}: loads ${url} from another site`);
    const size = gzipSync(html, { level: 5 }).length;
    if (size > SITE_BUDGET.html) problems.push(`${page}: ${(size / 1024).toFixed(1)} KB gzipped > ${SITE_BUDGET.html / 1024} KB`);
    // the first screen: the page and what it fetches at once (lazy pictures come as they are scrolled to)
    const eager = new Set([
      ...[...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]).filter((tag) => !/loading="lazy"/.test(tag)).map((tag) => tag.match(/\bsrc="([^"]+)"/)?.[1]),
      ...[...html.matchAll(/url\(["']?([^)"']+)["']?\)/g)].map((m) => m[1]),
    ].filter(Boolean));
    let first = size;
    for (const url of eager) {
      const local = url.startsWith("/app/") ? join(pictures, url.slice(5)) : url.startsWith("/") ? join(dir, url.slice(1)) : null;
      if (local && existsSync(local)) first += statSync(local).size;
      else if (local) problems.push(`${page}: ${url} is missing`);
    }
    if (first > SITE_BUDGET.firstScreen) problems.push(`${page}: its first screen loads ${(first / 1024).toFixed(0)} KB > ${SITE_BUDGET.firstScreen / 1024} KB`);
  }
  return [...new Set(problems)];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = process.argv.slice(2);
  const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const site = flag("--site");
  if (site) {
    const pictures = flag("--pictures");
    if (!pictures) {
      console.error("usage: node tools/web_check.mjs --site <dist-site> --pictures <the web page's folder>");
      process.exit(2);
    }
    const problems = siteProblems(site, pictures);
    for (const p of problems) console.error(p);
    if (problems.length) process.exit(1);
    console.log(`${site}: ${files(site).length} files, both pages with every anchor, the pictures they show in ${pictures}, nothing out of place`);
  } else {
    const [dir, shotsFile] = args;
    if (!dir || !shotsFile) {
      console.error("usage: node tools/web_check.mjs <dist-web> <shots.json>");
      process.exit(2);
    }
    const ids = JSON.parse(readFileSync(shotsFile, "utf8")).shots.map((s) => s.id);
    const problems = webProblems(dir, ids);
    for (const p of problems) console.error(p);
    if (problems.length) process.exit(1);
    console.log(`${dir}: ${files(dir).length} files, ${ids.length * LANGS.length} pictures, nothing out of place`);
  }
}
