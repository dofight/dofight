import { describe, expect, it } from "vitest";
import { isUnsure, prose } from "../src/render/html";
import { buildReport, KINDS_OFFERED, SHOW_DEDUCTIONS } from "../src/report";
import { DEFAULTS } from "../src/settings";

// a sentence deduced from the game data and not confirmed yet ends with a « ? » that opens a prefilled suggestion
// (owner, 2026-11-30)
describe("unconfirmed deductions", () => {
  it("mark only the sentences that are deductions", () => {
    const html = prose("Hiffe retire 2000 % de résistance Air. S'éloigner du Tynril après Hiffe.", "detail", ["S'éloigner du Tynril après Hiffe"]);
    expect(html.match(/class="unsure"/g)).toHaveLength(1);
    expect(html).toContain('data-deduction="S&#39;éloigner du Tynril après Hiffe."');
    expect(prose("Une phrase. Une autre phrase.", "detail")).not.toContain("unsure");
  });

  it("are off for now: no « ? » kind in the suggestion form (owner, 2026-12-05)", () => {
    expect(SHOW_DEDUCTIONS).toBe(false);
    expect(KINDS_OFFERED).not.toContain("checkDeduction");
    expect(KINDS_OFFERED).toContain("wrongSummary");
  });

  it("do not match a short or unrelated sentence", () => {
    expect(isUnsure("Il tape.", ["Il tape fort au CaC"])).toBe(false);
    expect(isUnsure("Le taper au CaC : son renvoi ne s'applique pas.", ["Le taper au CaC : son renvoi ne s'applique pas"])).toBe(true);
  });

  it("send the sentence and the player's verdict", () => {
    const body = buildReport({ kind: "checkDeduction", text: "", monster: null, room: null, attachState: false, reading: null,
      settings: DEFAULTS, version: "1.0.0", deduction: { text: "S'éloigner du Tynril après Hiffe.", verdict: "false" } });
    const fields = body.embeds[0].fields;
    expect(fields).toContainEqual(expect.objectContaining({ name: "Deduction", value: "S'éloigner du Tynril après Hiffe." }));
    expect(fields).toContainEqual(expect.objectContaining({ name: "Player says", value: "False" }));
  });
});
