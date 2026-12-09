import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// owner, 2026-12-08: copying a card's text brought the badges' icons and their category for screen readers
// (« Mécanique, ») along. Neither is selectable now, so neither is copied; screen readers still read the category.
it("the badges' icons and screen-reader words are never copied", () => {
  const css = readFileSync("src/styles.css", "utf8");
  const rule = /([^{}]*)\{[^}]*-webkit-user-select:none;user-select:none[^}]*\}/g;
  const selectors = [...css.matchAll(rule)].map((m) => m[1]).join(",");
  expect(selectors).toContain(".sr-only");
  expect(selectors).toMatch(/#app [^,]*img/);
  expect(selectors).toMatch(/#peek [^,]*img/);
});
