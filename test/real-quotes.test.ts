import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkQuote } from "../src/core/index.js";

const read = (v: string) => readFileSync(new URL(`../sample/${v}/service-agreement.md`, import.meta.url), "utf8");

/** An AI agent reviewing the sample contract quoted two sentences in one note. */
describe("quotes that cover several sentences", () => {
  const fees = "The Client shall pay a monthly service fee of $4,000. Invoices are due within 30 days of receipt.";
  const uptime =
    "The Provider guarantees 99.9% monthly uptime. If uptime falls below this level, the Client receives a credit of 10% of the monthly fee.";

  it("shows only the sentence that changed", () =>
    expect(checkQuote(fees, read("v1"), read("v2"))).toMatchObject({
      status: "changed",
      before: "The Client shall pay a monthly service fee of $4,000.",
      after: "The Client shall pay a monthly service fee of $5,500.",
    }));
  it("shows only the sentence that was removed", () =>
    expect(checkQuote(uptime, read("v1"), read("v2"))).toEqual({
      status: "missing",
      reason: "Part of the quoted text is no longer in the document.",
      before: "If uptime falls below this level, the Client receives a credit of 10% of the monthly fee.",
    }));
  it("is fresh when both sentences are unchanged", () => {
    expect(checkQuote(fees, read("v1"), read("v1")).status).toBe("fresh");
    expect(checkQuote(fees, read("v1"), read("v1").replace("60 days", "90 days")).status).toBe("fresh");
  });
  it("shows both sentences when both changed", () => {
    const r = checkQuote("The fee is $5. The term is 2 years.", "The fee is $5. The term is 2 years.", "The fee is $9. The term is 3 years.");
    expect(r).toMatchObject({ status: "changed", before: "The fee is $5. The term is 2 years.", after: "The fee is $9. The term is 3 years." });
  });
});
