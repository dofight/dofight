// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/i18n", async (orig) => ({ ...(await orig<typeof import("../src/i18n")>()), getPlatform: () => platform }));
let platform = "windows";

import { blockNativeFind, isNativeFind } from "../src/nativeFind";

const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });

describe("the webview's own find never opens (owner, 2026-12-22: Ctrl+F is ours)", () => {
  it("knows the webview's find keys", () => {
    platform = "windows";
    expect(isNativeFind(key({ code: "KeyF", ctrlKey: true }))).toBe(true);
    expect(isNativeFind(key({ code: "KeyG", ctrlKey: true }))).toBe(true);
    expect(isNativeFind(key({ code: "KeyG", ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(isNativeFind(key({ code: "F3" }))).toBe(true);
    expect(isNativeFind(key({ code: "F3", shiftKey: true }))).toBe(true);
    expect(isNativeFind(key({ code: "KeyF" }))).toBe(false);
    expect(isNativeFind(key({ code: "KeyF", ctrlKey: true, shiftKey: true }))).toBe(false); // the filter: ours alone
    expect(isNativeFind(key({ code: "KeyF", metaKey: true }))).toBe(false); // the Windows key
  });

  it("reads Cmd as Ctrl on a Mac", () => {
    platform = "macos";
    expect(isNativeFind(key({ code: "KeyF", metaKey: true }))).toBe(true);
    platform = "windows";
  });

  it("cancels the key but lets the page's own handlers see it", () => {
    const doc = document.implementation.createHTMLDocument();
    blockNativeFind(doc);
    const seen = vi.fn();
    doc.addEventListener("keydown", seen);
    const e = key({ code: "KeyF", ctrlKey: true });
    doc.body.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(seen).toHaveBeenCalledOnce();
    const typed = key({ code: "KeyF" });
    doc.body.dispatchEvent(typed);
    expect(typed.defaultPrevented).toBe(false);
  });
});
