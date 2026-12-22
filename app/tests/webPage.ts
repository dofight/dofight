/** Boots the real panel page (main.ts) as the web build runs it, for the web tests: the web's flags, the real Tauri
 * shim (each test file mocks the @tauri-apps modules to web/tauri/, as vite.web.config.ts aliases them), the desk
 * standing for the screen, the data from data/. Not a test file itself. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, vi } from "vitest";
import { Desk, installDesk } from "../src/web/desk";

const DATA = resolve(__dirname, "../../data");

export interface Boot {
  /** The saved settings (`dofight.settings`), as a stored object. */
  settings?: Record<string, unknown>;
  /** The page's address after its path (« ?d=1 »). */
  search?: string;
  /** The browser's languages. */
  languages?: string[];
  /** Other storage keys, set before the page starts. */
  storage?: Record<string, string>;
  /** Nothing in the storage at all (the guide never closed): a first visit. */
  firstVisit?: boolean;
  /** Answers a data file with a failure while this says so. */
  fails?: (path: string) => boolean;
  /** Holds a data file back until the promise it gives resolves (a slow network). */
  hold?: (path: string) => Promise<void> | undefined;
  /** Changes a data file as it is served (a summary the data does not hold yet). */
  patch?: (path: string, json: unknown) => unknown;
}

export interface Booted {
  desk: Desk;
  fetched: string[];
}

export async function bootWebPanel(opts: Boot = {}): Promise<Booted> {
  localStorage.clear();
  if (!opts.firstVisit) localStorage.setItem("dofight.guide", "1");
  if (opts.settings) localStorage.setItem("dofight.settings", JSON.stringify(opts.settings));
  for (const [k, v] of Object.entries(opts.storage ?? {})) localStorage.setItem(k, v);
  Object.defineProperty(navigator, "languages", { value: opts.languages ?? ["fr-FR"], configurable: true });
  history.replaceState(null, "", `/app/panel.html${opts.search ?? ""}`);
  const html = readFileSync(resolve(__dirname, "../index.html"), "utf-8");
  document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
  const layer = document.createElement("div");
  const panel = document.createElement("div");
  document.body.append(layer, panel);
  Object.assign(window, { innerWidth: 1280, innerHeight: 900 });
  panel.getBoundingClientRect = () => ({ left: 12, top: 12, width: 340, height: 876 }) as DOMRect;
  const desk = installDesk(window, new Desk(window, layer));
  desk.setPanel(panel);
  desk.addWindow("preview", "preview.html", { width: 320, height: 900 });
  desk.addWindow("peek", "peek.html", { width: 320, height: 200 });
  const fetched: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    const path = url.replace(/^\//, "").replace(/\?.*$/, "");
    if (opts.fails?.(path)) return { ok: false, status: 503, json: async () => null };
    await opts.hold?.(path);
    try {
      const text = readFileSync(resolve(DATA, path), "utf-8");
      const json = JSON.parse(text);
      return { ok: true, status: 200, json: async () => (opts.patch ? opts.patch(path, json) : json) };
    } catch {
      return { ok: false, status: 404, json: async () => null };
    }
  });
  await import("../src/main");
  return { desk, fetched };
}

/** Waits until the data is in (the status line emptied). */
export const dataIn = () => vi.waitFor(() => expect(document.getElementById("status")!.textContent).toBe(""), { timeout: 8000 });

/** Picks a result of the search by its text. */
export async function searchAndPick(query: string, label: string): Promise<void> {
  const q = document.getElementById("q") as HTMLInputElement;
  q.value = query;
  q.dispatchEvent(new Event("input", { bubbles: true }));
  const item = await vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>("#results .res-item")].find((el) => el.textContent?.includes(label));
    expect(found).toBeTruthy();
    return found!;
  });
  item.click();
}

/** Whether an element would show once its view is open: not `hidden` itself, and neither it nor a parent hidden by
 * host.ts (`data-host-off`, which the style sheet hides whatever `hidden` says). */
export function seen(el: Element | null): boolean {
  if (!el || (el as HTMLElement).hidden) return false;
  return !el.closest("[data-host-off]");
}
