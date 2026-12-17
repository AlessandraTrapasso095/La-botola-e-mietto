import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("visibilità pubblica delle promozioni", () => {
  const source = readFileSync(
    "src/server/catalog/storefront-promotion.ts",
    "utf8",
  );

  it("recupera esclusivamente codici attivi validi per tutti", () => {
    expect(source).toMatch(
      /\.eq\("is_active", true\)\s*\.eq\("audience_scope", "all"\)/,
    );
  });

  it("non seleziona codici riservati tramite destinatari", () => {
    expect(source).not.toContain("promotion_code_recipients");
    expect(source).not.toContain('"selected"');
  });
});
