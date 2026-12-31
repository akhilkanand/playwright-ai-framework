import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { groupFailures, toMarkdown, triage, type Failure } from '../src/ai/triage.ts';

const failure = (title: string, error: string): Failure => ({
  title,
  error,
  location: 'tests/a.spec.ts:1',
  context: '- button "Save"',
  passedOnRetry: false,
});

/** Stands in for the AI endpoint, so these tests need no model. */
async function withReply(content: string, run: (requests: string[]) => Promise<void>) {
  const requests: string[] = [];
  const server = createServer(async (req, res) => {
    requests.push(Buffer.concat(await req.toArray()).toString());
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.AI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await run(requests);
  } finally {
    server.close();
  }
}

/** The text the AI gets for a failure. */
async function promptFor(failed: Failure) {
  let prompt = '';
  await withReply('{"category":"test bug","cause":"","evidence":"","fix":""}', async (requests) => {
    await triage([failed]);
    prompt = JSON.parse(requests[0]!).messages[1].content;
  });
  return prompt;
}

test('groups failures that differ only in numbers, colours and call log', () => {
  const groups = groupFailures([
    failure('a', '\u001b[31mTimeout 5000ms\u001b[39m\nCall log:\n  - one'),
    failure('b', 'Timeout 2000ms\nCall log:\n  - two'),
    failure('c', 'Expected 1 item'),
  ]);
  expect(groups.map((group) => group.map((f) => f.title))).toEqual([['a', 'b'], ['c']]);
});

test('keeps timeouts on different locators apart', () => {
  const timeout = (locator: string) => `Timeout 2000ms exceeded.\nCall log:\n  - waiting for ${locator}`;
  expect(groupFailures([failure('a', timeout("getByText('A')")), failure('b', timeout("getByText('B')"))])).toHaveLength(2);
});

test('sends the evidence and returns the verdict', async () => {
  const verdict = { category: 'test bug', cause: 'Old locator', evidence: 'button "Save"', fix: 'Use Save' };
  await withReply(JSON.stringify(verdict), async (requests) => {
    const group = [failure('saves', 'locator not found')];
    expect(await triage(group)).toEqual(verdict);
    expect(requests[0]).toContain('locator not found');
    expect(JSON.parse(requests[0]!).messages[1].content).toContain('button "Save"');
    expect(toMarkdown(group, verdict as never)).toContain('## test bug: Old locator');
  });
});

test('warns when the quoted evidence is not in the test output', () => {
  const group = [failure('saves', '\u001b[31mTimeout\u001b[39m\n  waiting for Save')];
  const report = (evidence: string) => toMarkdown(group, { category: 'test bug', cause: 'Old locator', evidence, fix: 'Use Save' });
  for (const real of ['- button "Save"', '`Timeout waiting for Save`']) expect(report(real)).toContain('**Evidence:**');
  expect(report('- button "Submit"')).toContain('not found in the test output');
  for (const trivial of ['', 'a', 'Timeout']) expect(report(trivial)).toContain('too short to prove anything');
});

test('sends both ends of a long page and the failing line, without the instructions Playwright adds', async () => {
  const links = Array.from({ length: 400 }, (_, i) => `- link "Menu ${i}" [ref=e${i}] [cursor=pointer]`).join('\n');
  const source = Array.from({ length: 200 }, (_, i) => `${i === 100 ? '>' : ' '} ${i} | line ${i} ${'x'.repeat(60)}`).join('\n');
  const context = `# Instructions\n\n- Provide a snippet of code\n\n# Page snapshot\n\n\`\`\`yaml\n${links}\n- button "Place order"\n\`\`\`\n\n# Test source\n\n\`\`\`ts\n${source}\n\`\`\``;
  const sent = await promptFor({ ...failure('orders', 'boom'), context });
  expect(sent).toContain('link "Menu 0"');
  expect(sent).toContain('button "Place order"');
  expect(sent).toContain('> 100 | line 100');
  expect(sent).not.toContain('Provide a snippet');
});

test('hides passwords', async () => {
  process.env.SHOP_PASSWORD = 'S3cretPw';
  try {
    const context = '- textbox "Password" [active]: typed-by-hand\n- textbox "Name": Asha';
    const sent = await promptFor({ ...failure('logs in', 'fill("S3cretPw")'), context });
    expect(sent).toContain('fill("***")');
    expect(sent).toContain('textbox "Password" [active]: ***');
    expect(sent).toContain('textbox "Name": Asha');
  } finally {
    delete process.env.SHOP_PASSWORD;
  }
});

test('rejects a reply with an unknown category', async () => {
  await withReply('{"category":"magic","cause":"","evidence":"","fix":""}', async () => {
    await expect(triage([failure('saves', 'boom')])).rejects.toThrow('expected format');
  });
});
