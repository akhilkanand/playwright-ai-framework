# Playwright AI framework

[![tests](https://github.com/akhilkanand/playwright-ai-framework/actions/workflows/tests.yml/badge.svg)](https://github.com/akhilkanand/playwright-ai-framework/actions/workflows/tests.yml)

UI test automation in Playwright and TypeScript, with AI that explains failures.

When a run fails, someone has to work out whether the app broke, the test is outdated, or the environment had a bad day. This framework does the first pass: it groups failures that share an error, sends the evidence to a language model, and writes a short report.

## What the AI does

**Failure triage.** After a failed run, `ai-report/triage.md` lists each distinct error with:

- a category: product bug, test bug, flaky or environment
- the likely cause, with evidence quoted from the error or the page
- a next step, such as a locator that exists on the page
- every test affected by it

On GitHub Actions the same report appears on the run's summary page.

**Coverage gaps.** `npm run ai:gaps -- <url>` compares a live page with the existing specs and suggests tests that are missing.

## Quick start

Needs Node.js 22.18 or later.

```bash
npm ci
npx playwright install chromium
npm test
```

The tests run against Playwright's public [TodoMVC demo](https://demo.playwright.dev/todomvc/). Set `BASE_URL` to use another copy of it.

To see a triage report, run the tests that fail on purpose:

```bash
npm run demo:failures
```

This works without AI: failures are still grouped, just not explained.

## Use it for your app

1. Copy `.env.example` to `.env` and set `BASE_URL`, ending in `/`. On GitHub Actions, set the variable `BASE_URL`.
2. Replace `src/pages/todo-page.ts`, `src/fixtures.ts` and `tests/` with your own. Everything else stays.

**Only the triage:** copy `client.ts`, `triage.ts` and `triage-reporter.ts` from `src/ai/` into your Playwright project and add `['./path/to/triage-reporter.ts']` to its reporters. If you type-check, turn on `allowImportingTsExtensions` and target ES2024.

## Turn on the AI

Any OpenAI-compatible endpoint that supports JSON schema output works. With [Ollama](https://ollama.com) it runs on your own machine, with no API key:

```bash
ollama pull qwen2.5:7b
cp .env.example .env
npm run demo:failures
```

On GitHub Actions, set the variables `AI_MODEL` and `AI_BASE_URL`, and the secret `AI_API_KEY`.

**Not tested yet:** the AI part has only run against a fake endpoint in the tests, so the quality of a real model's explanations is unknown.

## Design decisions

- **AI never decides whether a test passes.** Assertions do. The AI only comments afterwards, and a run gives the same result if the AI is down. All AI requests together get five minutes, so a slow model can't use up the CI job's time.
- **One request per distinct error.** Fifty tests broken by one locator cost one request, not fifty.
- **The page is sent as an accessibility tree, not a screenshot.** It is small, readable as text, and shows the roles and names that good locators use. On very long pages the middle is left out.
- **Replies are checked.** A reply in the wrong format is dropped. The model must quote its evidence, and the report warns if the quote is not in the text it was sent. A real quote does not prove the conclusion is right.
- **Suggestions are not applied automatically.** A test that quietly rewrites its own locators can hide a real bug.

**Privacy:** error messages, page text, typed values and the source around the failing line go to the endpoint you configure. Two things are hidden first: values of environment variables whose name contains `PASS`, `SECRET`, `TOKEN` or `API_KEY`, and text in fields labelled "password". Passwords written directly in a test are not recognised. Use a local model if your pages contain sensitive data.

## Layout

```text
tests/                     UI tests
unit/                      tests for the triage and its reporter, using a fake AI endpoint
demo/                      tests that fail on purpose
src/pages/                 page objects
src/fixtures.ts            test setup
src/ai/client.ts           AI endpoint client
src/ai/triage.ts           grouping, prompt and report format
src/ai/triage-reporter.ts  Playwright reporter that runs the triage
src/ai/gaps.ts             coverage gap suggestions
```

## Licence

[MIT](LICENSE)
