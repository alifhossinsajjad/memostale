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

/** Agents often copy a bullet list as one line, which then reads as a single sentence. */
describe("bullet lists quoted on one line", () => {
  const items = ["host the service in England", "keep daily backups for 30 days", "fix serious faults within 4 hours", "send a monthly uptime report", "give 14 days notice of maintenance"];
  const contract = (list: string[]) =>
    `## 4. Support\nThe Provider shall:\n${list.map((i) => `- ${i}`).join("\n")}\n\nThe fee is $50 per month. Payment is due in 30 days.`;
  const old = contract(items);
  const quote = `The Provider shall: ${items.map((i) => `- ${i}`).join(" ")}`;

  it("is fresh when the list is unchanged", () => {
    expect(checkQuote(quote, old, old).status).toBe("fresh");
    expect(checkQuote(quote, old, old.replace("$50", "$90")).status).toBe("fresh");
  });
  it("shows only the item that changed", () =>
    expect(checkQuote(quote, old, old.replace("4 hours", "8 hours"))).toMatchObject({
      status: "changed",
      before: "- fix serious faults within 4 hours",
      after: "- fix serious faults within 8 hours",
    }));
  it("shows only the item that was removed", () =>
    expect(checkQuote(quote, old, contract(items.filter((i) => !i.includes("backups"))))).toEqual({
      status: "missing",
      reason: "Part of the quoted text is no longer in the document.",
      before: "- keep daily backups for 30 days",
    }));
  it("finds a quote that starts and ends inside an item", () => {
    const part = "daily backups for 30 days - fix serious faults within 4 hours - send a monthly";
    expect(checkQuote(part, old, old.replace("England", "Wales").replace("14 days", "7 days")).status).toBe("fresh");
    expect(checkQuote(part, old, old.replace("uptime report", "uptime summary"))).toMatchObject({ status: "changed", before: "- send a monthly uptime report" });
  });
  it("uses the smallest run that holds the quote", () => {
    // "Pay. Now. Or leave" is there twice: first across three sentences, then across two.
    const text = "We say Pay. Now. Or leave today. They say pay. now. Or leave soon.";
    expect(checkQuote("Pay. Now. Or leave", text, text.replace("today", "tonight")).status).toBe("fresh");
    expect(checkQuote("Pay. Now. Or leave", text, text.replace("soon", "later")).status).toBe("changed");
  });
  it("is unverified when the quote is not in the original", () => {
    const why = { status: "unverified", reason: "The quote is not in the original document, so it cannot be compared." };
    expect(checkQuote(quote.replace("4 hours", "2 hours"), old, old)).toEqual(why);
    expect(checkQuote(`${quote} - pay all legal costs`, old, old)).toEqual(why);
    expect(checkQuote("- give 14 days notice of maintenance The fee is $5", old, old)).toEqual(why); // the text says $50
  });
});
