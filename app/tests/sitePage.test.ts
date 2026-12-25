import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PART_NAMES, langScript, sitePage, type SiteParts } from "../src/web/sitePage";
import { SITE_BUDGET } from "../src/web/budget";
import SHOTS from "../e2e/shots.json";
import ANCHORS from "../site/anchors.json";
import { extraChunks, webpInfo } from "../e2e/webp";

// The presentation at the site's root (/, /en/), written at build time from app/site/ and web/copy.ts (owner,
// 2026-12-15: the site and the web page merged, one page that presents, one that serves).

const SITE = resolve(__dirname, "../site");
const LANGS = ["fr", "en"] as const;
const parts = (lang: "fr" | "en"): SiteParts => {
  const out = { css: readFileSync(resolve(SITE, "style.css"), "utf8") } as SiteParts;
  for (const name of PART_NAMES) out[name] = readFileSync(resolve(SITE, lang, `${name}.html`), "utf8");
  return out;
};
const html = (lang: "fr" | "en") => sitePage(lang, parts(lang));
const doc = (lang: "fr" | "en") => new DOMParser().parseFromString(html(lang), "text/html");
/** The text a visitor reads, with the panel's French typography undone. */
const plain = (t: string | null | undefined) => (t ?? "").replace(/’/g, "'").replace(/[  ]/g, " ").replace(/\s+/g, " ").trim();

describe("the presentation's pages", () => {
  for (const lang of LANGS) {
    it(`keep every anchor a link may name, each once (${lang})`, () => {
      const d = doc(lang);
      const ids = [...d.querySelectorAll("[id]")].map((el) => el.id);
      for (const id of ANCHORS[lang]) expect(ids.filter((i) => i === id), id).toHaveLength(1);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it(`follow the owner's order: what it does, trust, Ankama's rules, install, questions (${lang})`, () => {
      const d = doc(lang);
      const order = [...d.querySelectorAll("main > section")].map((s) => s.id || s.className);
      expect(order).toEqual(["hero", "features", "trust", "ankama", "install", "faq"]);
      expect([...d.querySelectorAll("#features .feat")].map((f) => f.id)).toEqual(["feat-follow", "feat-badges", "feat-songes", "feat-spells", "feat-look"]);
      // the fifth section beside « Ce que Dofight lit », then Ankama's rules
      expect([...d.querySelectorAll(".trust .wrap > *")].map((el) => el.id)).toEqual(["feat-trust", "reads"]);
      expect(d.querySelectorAll("#ankama .col")).toHaveLength(3);
      expect(d.querySelector("#features .also")).not.toBeNull();
      expect(d.querySelectorAll("video, source")).toHaveLength(0);
    });

    it(`hold one language, with its head for search engines and link previews (${lang})`, () => {
      const d = doc(lang);
      const page = lang === "fr" ? "https://dofight.github.io/" : "https://dofight.github.io/en/";
      expect(d.documentElement.lang).toBe(lang);
      expect(d.querySelector('link[rel="canonical"]')!.getAttribute("href")).toBe(page);
      expect([...d.querySelectorAll('link[rel="alternate"]')].map((l) => `${l.getAttribute("hreflang")} ${l.getAttribute("href")}`)).toEqual([
        "fr https://dofight.github.io/",
        "en https://dofight.github.io/en/",
        "x-default https://dofight.github.io/",
      ]);
      expect(d.querySelector('meta[property="og:url"]')!.getAttribute("content")).toBe(page);
      expect(d.querySelector('meta[property="og:image"]')!.getAttribute("content")).toBe("https://dofight.github.io/images/og.jpg");
      expect(d.querySelector('meta[name="google-site-verification"]')).not.toBeNull();
      const ld = JSON.parse(d.querySelector('script[type="application/ld+json"]')!.textContent!);
      expect(ld["@type"]).toBe("SoftwareApplication");
      // <html> only, but the FR/EN switch (each button in its own language): nothing of the other language hidden in it
      expect([...d.querySelectorAll("[lang]")].filter((el) => !el.matches(".langs button"))).toHaveLength(1);
      expect(d.querySelector(".langs [aria-pressed=true]")!.getAttribute("data-lang")).toBe(lang);
    });

    it(`name no file of the web page but its pictures, in the page's language, and load nothing from another site (${lang})`, () => {
      const page = html(lang);
      const ids = new Set(SHOTS.shots.map((s) => s.id));
      const appLinks = [...page.matchAll(/(?:href|src)="(\/app\/[^"]*)"/g)].map((m) => m[1]);
      expect(appLinks.length).toBeGreaterThan(10);
      for (const link of appLinks) {
        const shot = link.match(/^\/app\/shots\/(fr|en)\/([\w-]+)\.webp$/);
        if (shot) {
          expect(shot[1], link).toBe(lang);
          expect(ids.has(shot[2]), link).toBe(true);
        } else expect(link, "the page itself, in the page's language").toBe(lang === "en" ? "/app/?lang=en" : "/app/");
      }
      expect(page).not.toMatch(/snapshot\/|summaries\/|\/assets\/|\.mp4|\/videos\//);
      // what the browser fetches by itself: pictures, style, scripts, frames (links a visitor follows are not)
      const fetched = [...page.matchAll(/<(?:img|script|iframe|source|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
      fetched.push(...[...page.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]));
      expect(fetched.length).toBeGreaterThan(10);
      expect(fetched.filter((u) => /^https?:/.test(u) && !u.startsWith("https://dofight.github.io/"))).toEqual([]);
    });

    it(`link the web page and back in the page's language (${lang})`, () => {
      const d = doc(lang);
      const toApp = lang === "en" ? "/app/?lang=en" : "/app/";
      expect(d.querySelector(".top .tl-web")!.getAttribute("href")).toBe(toApp);
      expect(d.querySelector(".hero .btn.ghost")!.getAttribute("href")).toBe(toApp);
      expect(d.querySelector("#install .web a")!.getAttribute("href")).toBe(toApp);
      expect([...d.querySelectorAll(".top nav a")].map((a) => a.getAttribute("href"))).toEqual(["#features", "#reads", "#ankama", "#install", "#faq"]);
      // the Ankama block's « what it reads » and the questions point to the blocks of the same page
      expect(d.querySelector("#ankama .col a[href='#reads']")).not.toBeNull();
      expect(d.querySelector("#faq-allowed a")!.getAttribute("href")).toBe("#ankama");
    });

    it(`stays within its budget (${lang})`, async () => {
      const { gzipSync } = await import("node:zlib");
      expect(gzipSync(html(lang), { level: 5 }).length).toBeLessThan(SITE_BUDGET.html);
    });
  }

  it("has the same questions and parts in both languages (English has one more question)", () => {
    const ids = (lang: "fr" | "en") => [...doc(lang).querySelectorAll("[id]")].map((el) => el.id);
    expect(ids("en").filter((id) => id !== "faq-english")).toEqual(ids("fr"));
  });

  it("says what the owner approved where the page changed (table 3.4)", () => {
    const fr = doc("fr");
    const en = doc("en");
    expect(plain(fr.querySelector("#features .lead")!.textContent)).toBe("Dofight affiche le détail des monstres de l'endroit où tu es : sous-zone, donjon, expédition… Cela marche aussi quand tu survoles une zone sur la carte du monde.");
    expect(plain(en.querySelector("#features .lead")!.textContent)).toBe("Dofight shows the details of the monsters where you are: subarea, dungeon, expedition… It also works when you hover over a zone on the world map.");
    expect(plain(fr.querySelector("#feat-trust p")!.textContent)).toMatch(/les captures de texte ne quittent jamais ton ordinateur\. La lecture de l'écran se coupe dans les paramètres\.$/);
    expect(plain(en.querySelector("#feat-trust p")!.textContent)).toMatch(/the text captures never leave your computer\. Screen reading can be turned off in the settings\.$/);
    expect(plain(fr.querySelector("#ankama .lead")!.textContent)).toBe("L'application installée lit un coin de la fenêtre Dofus, et rien d'autre ; la version web ne lit rien. À toi de décider.");
    expect(plain(en.querySelector("#ankama .lead")!.textContent)).toBe("The installed app reads one corner of the Dofus window, and nothing else; the web version reads nothing. The choice is yours.");
    expect(plain(fr.querySelector("#ankama table th")!.textContent)).toBe("La version web.");
    expect(plain(en.querySelector("#ankama table th")!.textContent)).toBe("The web version.");
    expect(plain(fr.querySelector(".also")!.textContent)).toBe("Ctrl + Maj + D affiche ou masque Dofight, même depuis le jeu (raccourci modifiable dans Paramètres → « Fenêtre et raccourcis »). L'interface existe en français et en anglais.");
    expect(plain(fr.querySelector("#faq-allowed p:last-child")!.textContent)).toBe("Les règles d'Ankama interdisent les programmes tiers non autorisés et ne nomment pas la lecture d'écran : les textes, cités, et notre avis sont plus haut.");
    expect(plain(en.querySelector("#faq-allowed p:last-child")!.textContent)).toBe("Ankama's rules forbid unauthorised third-party programs and do not name screen reading: the texts, quoted, and our view are above.");
    expect(fr.querySelectorAll("#faq-reads a[href='#reads']")).toHaveLength(1);
    expect(plain(fr.querySelector(".stage figcaption")!.textContent)).toBe("Dofight à côté du jeu.");
    expect(plain(en.querySelector(".stage figcaption")!.textContent)).toBe("Dofight next to the game.");
    expect([...fr.querySelectorAll(".top nav a")].map((a) => plain(a.textContent))).toEqual(["Fonctions", "Ce qu'il lit", "Règles d'Ankama", "Installation", "Questions"]);
    expect([...en.querySelectorAll(".top nav a")].map((a) => a.textContent)).toEqual(["Features", "What it reads", "Ankama's rules", "Install", "FAQ"]);
  });

  it("sets its French text in French typography: curly apostrophes, no line break before « : ; ? ! » or inside « »", () => {
    const d = doc("fr");
    const walker = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
    const texts: string[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!n.parentElement!.closest("script, style, code, kbd, pre")) texts.push(n.textContent!);
    const all = texts.join("|");
    expect(all).toMatch(/’/);
    expect(all).toMatch(/\u202f[:;?!»]/);
    expect(texts.filter((t) => t.includes("'"))).toEqual([]);
    expect(texts.filter((t) => /[ \t\n][:;?!»]|«[ \t\n]/.test(t))).toEqual([]);
    // tags, addresses and code are left as written
    expect(html("fr")).toMatch(/<code>Dofight_…_x64-setup\.exe<\/code>/);
    expect(d.querySelector("#faq-mac")).not.toBeNull();
    expect(d.querySelector('a[href="https://github.com/dofight/dofight/releases/latest"]')).not.toBeNull();
    // the English page keeps its own typography
    expect(html("en")).not.toMatch(/\u202f/);
  });

  it("names the header's icons and FR/EN for a screen reader, and « Ce que Dofight lit » is a region", () => {
    for (const lang of LANGS) {
      const d = doc(lang);
      expect(d.querySelector(".top .tl-discord")!.getAttribute("aria-label")).toBe("Discord");
      expect(d.querySelector(".top .tl-support")!.getAttribute("aria-label")).toBe(lang === "fr" ? "Soutenir" : "Support");
      expect([...d.querySelectorAll(".top .langs button")].map((b) => `${b.getAttribute("lang")} ${b.getAttribute("aria-label")}`)).toEqual(["fr Français", "en English"]);
      expect(d.querySelector("#reads")!.getAttribute("role")).toBe("region");
    }
  });

  it("never says « automatisation », « automatiser » or « l'app », and « Songes » is plural", () => {
    for (const lang of LANGS) {
      const text = plain(doc(lang).body.textContent);
      expect(text).not.toMatch(/automati[sz]|automation/i);
      expect(text).not.toMatch(/\bl'app\b/);
      expect(text).not.toMatch(/\bun Songe\b|\ba Dream\b/);
    }
  });
});

/** Runs the page's language script as a visitor's browser would, and says where it sends the visitor. */
function visit(page: "/" | "/en/", opts: { search?: string; saved?: object; old?: string; languages?: string[]; robot?: boolean } = {}) {
  const store = new Map<string, string>();
  if (opts.saved) store.set("dofight.settings", JSON.stringify(opts.saved));
  if (opts.old) store.set("lang", opts.old);
  let to: string | null = null;
  const win: Record<string, unknown> = {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
  };
  const env = {
    window: win,
    document: { documentElement: { lang: page === "/" ? "fr" : "en" } },
    location: { search: opts.search ?? "", hash: "#install", replace: (u: string) => (to = u) },
    navigator: { userAgent: opts.robot ? "Googlebot/2.1" : "Mozilla/5.0", languages: opts.languages ?? ["fr-FR"], language: (opts.languages ?? ["fr-FR"])[0] },
  };
  new Function("window", "document", "location", "navigator", langScript())(env.window, env.document, env.location, env.navigator);
  return { to, store, setLang: win.dofightLang as (l: string) => void, last: () => to };
}

describe("the presentation's language (one order for the whole site, site.ts startLang)", () => {
  it("keeps a French browser on / and sends an English one to /en/, the anchor kept", () => {
    expect(visit("/").to).toBeNull();
    expect(visit("/", { languages: ["en-GB", "fr"] }).to).toBe("/en/#install");
  });
  it("never moves a robot from / to /en/, nor from /en/", () => {
    expect(visit("/", { robot: true, languages: ["en-US"] }).to).toBeNull();
    expect(visit("/en/", { robot: true }).to).toBeNull();
  });
  it("puts the player's own choice first, then what the link says", () => {
    expect(visit("/en/", { saved: { lang: "fr" } }).to).toBe("/#install");
    expect(visit("/en/").to).toBeNull(); // /en/ says English, whatever the browser
    expect(visit("/", { search: "?lang=en" }).to).toBe("/en/#install"); // the README's old link
    expect(visit("/", { search: "?lang=en", saved: { lang: "fr" } }).to).toBeNull();
  });
  it("copies the site's old choice once into the settings the web page reads, and never over the player's", () => {
    const v = visit("/", { old: "en" });
    expect(v.to).toBe("/en/#install");
    expect(JSON.parse(v.store.get("dofight.settings")!)).toEqual({ lang: "en" });
    const kept = visit("/", { old: "en", saved: { lang: "fr", theme: "brakmar" } });
    expect(kept.to).toBeNull();
    expect(JSON.parse(kept.store.get("dofight.settings")!)).toEqual({ lang: "fr", theme: "brakmar" });
  });
  it("saves FR/EN in the web page's settings, keeping the others, and goes to the other page", () => {
    const v = visit("/", { saved: { lang: "fr", theme: "brakmar" } });
    v.setLang("en");
    expect(JSON.parse(v.store.get("dofight.settings")!)).toEqual({ lang: "en", theme: "brakmar" });
    expect(v.last()).toBe("/en/#install");
  });
});

describe("the presentation's own pictures (app/site/images)", () => {
  /** The kinds of blocks in a PNG or a JPEG file, in order. */
  const blocks = (bytes: Buffer): string[] => {
    const out: string[] = [];
    if (bytes.subarray(1, 4).toString("latin1") === "PNG") {
      for (let i = 8; i < bytes.length; ) {
        const n = bytes.readUInt32BE(i);
        out.push(bytes.subarray(i + 4, i + 8).toString("latin1"));
        i += 12 + n;
      }
    } else {
      for (let i = 2; i < bytes.length && bytes[i] === 0xff; ) {
        const marker = bytes[i + 1];
        out.push(marker.toString(16));
        if (marker === 0xda) break; // the image itself, to the end
        i += 2 + bytes.readUInt16BE(i + 2);
      }
    }
    return out;
  };

  it("hold the image and nothing else: no colour profile, text, comment, EXIF or XMP", async () => {
    const { readdirSync } = await import("node:fs");
    const names = readdirSync(resolve(SITE, "images"));
    const backdrops = ["bg-badges.webp", "bg-follow.webp", "bg-look.webp", "bg-songes.webp", "bg-spells.webp", "bg-trust.webp"];
    expect(names.sort()).toEqual([...backdrops, "corner-en.png", "corner-fr.png", "favicon.png", "hero-bg.jpg", "logo.png", "og.jpg", "share.png"]);
    for (const name of names) {
      const bytes = readFileSync(resolve(SITE, "images", name));
      // the sections' backdrops (tools/site_backgrounds.py): no ICCP, EXIF or XMP chunk, and light enough to come
      // as each section is scrolled to
      if (name.endsWith(".webp")) {
        const info = webpInfo(bytes);
        expect(extraChunks(info), name).toEqual([]);
        expect(info.width, name).toBeLessThanOrEqual(1600);
        expect(bytes.length, name).toBeLessThan(120 * 1024);
        continue;
      }
      const kinds = blocks(bytes);
      if (name.endsWith(".png")) expect(kinds.filter((k) => !["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].includes(k)), name).toEqual([]);
      // APP0 (JFIF) only: no APP1 (EXIF, XMP), APP2 (ICC), APP13 or comment (fe)
      else expect(kinds.filter((k) => /^e[1-9a-f]$|^fe$/.test(k)), name).toEqual([]);
    }
  });
});
