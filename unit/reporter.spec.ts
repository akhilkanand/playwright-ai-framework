import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import type { FullConfig, Suite } from '@playwright/test/reporter';
import TriageReporter from '../src/ai/triage-reporter.ts';

const timedOut = (title: string, locator: string, outcome = 'unexpected') => ({
  titlePath: () => ['', 'chromium', 'a.spec.ts', 'cart', title],
  location: { file: 'a.spec.ts', line: 1 },
  outcome: () => outcome,
  results: [
    {
      status: 'timedOut',
      attachments: [] as { name: string; path: string }[],
      errors: [
        { message: 'Test timeout of 30000ms exceeded.' },
        { message: `Error: locator.click: Test timeout of 30000ms exceeded.\nCall log:\n  - waiting for ${locator}` },
      ],
    },
  ],
});

/** Runs the reporter in its own folder, so it can't touch the report of the real run. */
async function report(tests: object[], options?: { aiBudgetMs?: number }) {
  const { GITHUB_STEP_SUMMARY } = process.env;
  const folder = process.cwd();
  delete process.env.GITHUB_STEP_SUMMARY;
  mkdirSync(test.info().outputDir, { recursive: true });
  process.chdir(test.info().outputDir);
  try {
    const reporter = new TriageReporter(options);
    reporter.onBegin({} as FullConfig, { allTests: () => tests } as Suite);
    await reporter.onEnd();
    return readFileSync('ai-report/triage.md', 'utf8');
  } finally {
    process.chdir(folder);
    if (GITHUB_STEP_SUMMARY) process.env.GITHUB_STEP_SUMMARY = GITHUB_STEP_SUMMARY;
  }
}

test.beforeEach(() => {
  delete process.env.AI_MODEL;
});

test('keeps test timeouts on different locators apart, and includes flaky tests', async () => {
  const text = await report([timedOut('saves', "getByText('Save')"), timedOut('deletes', "getByText('Bin')", 'flaky')]);
  expect(text).toContain('2 failed or flaky tests, 2 distinct errors');
  expect(text).toContain("waiting for getByText('Save')");
  expect(text).toContain("waiting for getByText('Bin')");
  expect(text).toContain('- chromium › cart › deletes (`a.spec.ts:1`), passed on retry');
});

test('sends the error-context file, for at most 10 errors', async () => {
  const prompts: string[] = [];
  const server = createServer(async (req, res) => {
    prompts.push(Buffer.concat(await req.toArray()).toString());
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.AI_MODEL = 'fake';
  process.env.AI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const path = test.info().outputPath('error-context.md');
  writeFileSync(path, '```yaml\n- button "Save"\n```');
  const tests = Array.from({ length: 11 }, (_, i) => timedOut(`t${i}`, `getByText('${i}')`));
  for (const { results } of tests) results[0]!.attachments = [{ name: 'error-context', path }];
  try {
    expect(await report(tests)).toContain('only the first 10 errors are sent');
    expect(prompts).toHaveLength(10);
    expect(prompts[0]).toContain('- button \\"Save\\"');
  } finally {
    server.close();
  }
});

test('writes the report when the AI never answers', async () => {
  const server = createServer(() => {});
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.AI_MODEL = 'fake';
  process.env.AI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const text = await report([timedOut('saves', "getByText('Save')"), timedOut('deletes', "getByText('Bin')")], { aiBudgetMs: 300 });
    expect(text.match(/No AI analysis:\*\* the AI took too long/g)).toHaveLength(2);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
