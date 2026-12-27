# MemoStale

**Finds AI notes that are out of date because a document changed, and every conclusion built on them.**

**[Try it live: memostale.vercel.app](https://memostale.vercel.app/)** (no login, and your files stay in your browser)

![MemoStale showing how three contract changes put the recommendation "Recommend signing the agreement" at risk](docs/impact-map.png)

## The problem

An AI agent reads a contract, notes "the fee is $4,000" and concludes "this fits the budget, sign it". Then the contract changes and the fee becomes $5,500. The note and the advice stay in the agent's memory, and nothing warns you.

MemoStale compares the saved notes with the new version of the document. It shows which notes are out of date, what the sentence said before and after, and which conclusions and recommendations need another look.

## Try it in one minute

1. Open the [live site](https://memostale.vercel.app/). A sample contract is already checked: 3 notes are out of date, and 5 conclusions depend on them.
2. Select a note in the map to follow its path to the recommendation.
3. Under "Check your own files", download the two sample files and upload them to try the full flow.

To check your own work, upload the `state.json` file from [Blackboard MCP](https://github.com/dl1683/irys-stateful-swarms/tree/master/packages/blackboard-mcp) and the new document as `.md` or `.txt`. Blackboard MCP saves the file at `.blackboard/<id>/state.json` in your project folder.

## What the results mean

| Status | Meaning |
|---|---|
| 🔴 `changed` | The quoted sentence now says something else |
| 🔴 `missing` | The quoted text, or part of it, is no longer in the document |
| 🟠 `at_risk` | A conclusion built on something that changed |
| ⚪ `unverified` | Could not be checked, with the reason |
| 🟢 `fresh` | The quote and its sentence are unchanged (shown as "Unchanged" on the website) |

## How it works

1. **Find the source.** Each note carries a quote. MemoStale finds the sentence or sentences that held it in the original document.
2. **Compare.** It looks for those sentences in the new document. If one changed, it shows the old and new wording.
3. **Follow the links.** It marks every conclusion that depends on an out-of-date note, step by step, up to the final recommendation.

Agents write "supports" links in both directions, from fact to conclusion and from conclusion to fact. MemoStale decides which note is the conclusion from its type, then from the order the notes were written.

The check uses no AI model, API key or server. The same input always gives the same result, and confidential documents never leave your computer.

## Tested on a real AI review

The sample notes were written by hand. To test beyond them, an AI agent reviewed version 1 of the same fictional contract through Blackboard MCP and wrote 15 notes of its own. Checked against version 2, MemoStale found all three edits to the contract:

| Changed | Missing | At risk | Unverified | Fresh |
|---|---|---|---|---|
| 2 | 1 | 8 | 2 | 2 |

The two unverified notes have no quote from the contract, so there was nothing to compare. This run also exposed problems that the sample did not: quotes covering several sentences, and sources cited by document id. Both are fixed and have tests. It is one review of one short contract, not a benchmark.

## Run it yourself

Needs Node.js 20.9 or newer.

```bash
git clone https://github.com/alifhossinsajjad/memostale.git
cd memostale
npm install
npm run demo     # check the sample in the terminal
npm run dev      # start the website
npm test         # run the tests
```

### Command line

```bash
npm run check -- .blackboard/<id>/state.json path/to/contract.md
```

The new document must have the same file name as the original. Add `--json` for machine-readable output. The exit code is 1 when a note is changed or missing, so it can fail a CI job.

### Where things are

| Path | Contents |
|---|---|
| `src/core` | The checking engine, shared by the website and the command line |
| `src/web`, `app` | The website (Next.js, React, Tailwind CSS) |
| `src/cli.ts` | The command line tool |
| `sample` | Two versions of the sample contract, and the notes about it |
| `test` | Tests |

## Limits

- It finds out-of-date notes. It does not correct them.
- It compares wording, not meaning. A sentence reworded with the same meaning is marked `changed`, and the effect of a new clause elsewhere is not detected.
- A note needs an exact quote from the document. A paraphrased quote is marked `unverified`.
- It reads English text in Markdown and plain text files, not Word or PDF.
- `at_risk` means "check this again", not "this is wrong".

## About

Built by MD Alif Mia as a solo project for the IRYS Prove & Build hackathon, Challenge 02. The code was written with help from Claude. It works with [Blackboard MCP](https://github.com/dl1683/irys-stateful-swarms/tree/master/packages/blackboard-mcp) from Irys Stateful Swarms. MemoStale is an independent project and is not affiliated with Irys.

The sample contract is fictional. Its `state.json` was produced by the real Blackboard MCP server with `scripts/make-sample.mjs`.

Licence: [MIT](LICENSE)
