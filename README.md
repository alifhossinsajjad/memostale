# MemoStale

**Finds AI memory that is out of date, and every conclusion built on it.**

An AI agent reads a contract, notes "the fee is $4,000" and concludes "this fits the budget". Then the contract changes. The note and the conclusion stay in memory, and nothing warns you.

MemoStale compares the agent's saved notes with the new document and marks each one:

| Status | Meaning |
|---|---|
| 🔴 `changed` | The quoted sentence now says something else |
| 🔴 `missing` | The statement is no longer in the document |
| 🟠 `at_risk` | A conclusion built on something that changed |
| 🟢 `fresh` | The quote and its sentence are unchanged |
| ⚪ `unverified` | Could not be checked, with the reason |

It reads the `state.json` files written by [Blackboard MCP](https://github.com/dl1683/irys-stateful-swarms/tree/main/packages/blackboard-mcp) from Irys Stateful Swarms. The check uses no AI model, API key or network, so the same input always gives the same result.

## Try it

Needs Node.js 20.9 or newer.

```bash
npm install
npm run demo
```

Check your own files (the document name must match the name on the blackboard):

```bash
npm run check -- .blackboard/<id>/state.json path/to/contract.md
```

Add `--json` for machine-readable output. The exit code is 1 when a note is stale, so it can fail a CI job.

## Website

```bash
npm run dev
```

The page opens with the sample result and lets you check your own `state.json` and new documents. An impact map shows how each change reaches the conclusions and recommendations built on it. The page shows `fresh` notes as "Unchanged". Everything runs in the browser, so your files are never uploaded. It is a static Next.js page and needs no environment variables or database.

## How it works

1. Find the sentence that held each note's quote in the original document.
2. Look for that sentence in the new document. If it changed, show it before and after.
3. Follow the links between notes and mark every conclusion that depends on a stale note.

Agents write "supports" links in both directions (fact to conclusion, and conclusion to fact). MemoStale therefore decides which note is the conclusion from its type, then from the order the notes were written.

## Limits

- It finds stale notes. It does not correct them.
- It compares wording, not meaning. A reworded sentence with the same meaning is marked `changed`, and an effect from a newly added clause elsewhere is not detected.
- Plain text and Markdown only for now, with English sentence rules.
- `at_risk` means "check this again", not "this is wrong".

## Tests

```bash
npm test
```

The sample contract is fictional. The sample `state.json` was produced by the real Blackboard MCP server using `scripts/make-sample.mjs`; its notes were written by hand, not by an AI model.

## Licence

MIT
