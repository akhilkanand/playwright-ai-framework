import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { groupFailures, toMarkdown, triage, type Failure } from '../src/ai/triage.ts';

const failure = (title: string, error: string): Failure => ({
  title,
  error,
  location: 'tests/a.spec.ts:1',
  context: '```yaml\n- button "Save"\n```',
  passedOnRetry: false,
});

/** Runs the triage against a fake AI endpoint. Returns its verdict and the text the endpoint received. */
async function triageWithReply(failed: Failure, reply: object = { category: 'test bug', cause: '', evidence: '', fix: '' }) {
  let prompt = '';
  const server = createServer(async (req, res) => {
    prompt = JSON.parse(Buffer.concat(await req.toArray()).toString()).messages[1].content;
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.AI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const verdict = await triage([failed]);
    return { verdict, prompt };
  } finally {
    server.close();
  }
}

test('groups failures that differ only in timeout length, colours and call log', () => {
  const groups = groupFailures([
    failure('a', '\u001b[31mTimeout 5000ms\u001b[39m\nCall log:\n  - one'),
    failure('b', 'Timeout 2000ms\nCall log:\n  - two'),
    failure('c', 'Expected 1 item'),
  ]);
  expect(groups.map((group) => group.map((f) => f.title))).toEqual([['a', 'b'], ['c']]);
});

test('keeps API failures apart by request and by status', () => {
  const notOk = (path: string) => `expect(response).toBeOK() failed\nCall log:\n  → GET http://shop.test${path}\n  ← 500`;
  expect(groupFailures([failure('a', notOk('/orders')), failure('b', notOk('/users'))])).toHaveLength(2);
  expect(groupFailures([failure('a', 'Received: 500'), failure('b', 'Received: 404')])).toHaveLength(2);
});

test('sends the evidence and returns the verdict', async () => {
  const reply = { category: 'test bug', cause: 'Old locator', evidence: 'button "Save"', fix: 'Use Save' };
  const failed = failure('saves', 'locator not found');
  const { verdict, prompt } = await triageWithReply(failed, reply);
  expect(verdict).toEqual(reply);
  expect(prompt).toContain('locator not found');
  expect(prompt).toContain('button "Save"');
  expect(toMarkdown([failed], verdict)).toContain('## test bug: Old locator');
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
  const { prompt } = await triageWithReply({ ...failure('orders', 'boom'), context });
  expect(prompt).toContain('link "Menu 0"');
  expect(prompt).toContain('button "Place order"');
  expect(prompt).toContain('> 100 | line 100');
  expect(prompt).not.toContain('Provide a snippet');
  const api = await triageWithReply({ ...failure('api', 'boom'), context: context.replace(/# Page snapshot[^]*?(?=# Test source)/, '') });
  expect(api.prompt).not.toContain('Provide a snippet');
});

test('hides passwords', async () => {
  process.env.SHOP_PASSWORD = 'S3cretPw';
  try {
    const context = '```yaml\n- textbox "Password" [active]: typed-by-hand\n- textbox "Name": Asha\n```\n\n# Test source\n\n> 1 | signIn("S3cretPw")';
    const { prompt } = await triageWithReply({ ...failure('logs in', 'fill("S3cretPw")'), context });
    expect(prompt).toContain('fill("***")');
    expect(prompt).toContain('signIn("***")');
    expect(prompt).toContain('textbox "Password" [active]: ***');
    expect(prompt).toContain('textbox "Name": Asha');
  } finally {
    delete process.env.SHOP_PASSWORD;
  }
});

test('rejects a reply with an unknown category', async () => {
  const reply = { category: 'magic', cause: '', evidence: '', fix: '' };
  await expect(triageWithReply(failure('saves', 'boom'), reply)).rejects.toThrow('expected format');
});
