import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import type { FullConfig, Reporter, Suite, TestCase } from '@playwright/test/reporter';
import { aiEnabled } from './client.ts';
import { groupFailures, toMarkdown, triage, type Failure, type Verdict } from './triage.ts';

const reportPath = 'ai-report/triage.md';
// shortcut: only the first 10 root causes go to the AI, raise it if real runs have more.
const maxAiCalls = 10;

/** Explains failures after the run. It never changes a test result. */
export default class TriageReporter implements Reporter {
  private suite!: Suite;
  private aiBudgetMs: number;

  /** aiBudgetMs: time for all AI requests together, so a slow model can't hold up the CI job. */
  constructor({ aiBudgetMs = 5 * 60_000 }: { aiBudgetMs?: number } = {}) {
    this.aiBudgetMs = aiBudgetMs;
  }

  printsToStdio() {
    return false;
  }

  onBegin(_config: FullConfig, suite: Suite) {
    this.suite = suite;
    rmSync(reportPath, { force: true });
  }

  async onEnd() {
    const failures = this.suite
      .allTests()
      .filter((test) => ['unexpected', 'flaky'].includes(test.outcome()))
      .map(toFailure);
    if (!failures.length) return;

    const sections: string[] = [];
    const budget = AbortSignal.timeout(this.aiBudgetMs);
    // One at a time, because a local model handles one request at a time.
    for (const [index, group] of groupFailures(failures).entries()) {
      const { verdict, note } = await explain(group, index, budget);
      sections.push(toMarkdown(group, verdict, note));
    }

    const report = `# Failure triage\n\n${failures.length} failed or flaky tests, ${sections.length} distinct errors.\n\n${sections.join('\n\n')}\n`;
    mkdirSync('ai-report', { recursive: true });
    writeFileSync(reportPath, report);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
    console.log(`\nFailure triage: ${reportPath}${aiEnabled() ? '' : ' (set AI_MODEL to add AI analysis)'}`);
  }
}

/** The AI's verdict, or a note that says why there is none. */
async function explain(group: Failure[], index: number, budget: AbortSignal): Promise<{ verdict?: Verdict; note?: string }> {
  if (!aiEnabled()) return {};
  if (index >= maxAiCalls) return { note: `only the first ${maxAiCalls} errors are sent.` };
  try {
    return { verdict: await triage(group, budget) };
  } catch (error) {
    console.warn(`AI triage skipped for "${group[0]!.title}": ${error}`);
    return { note: budget.aborted ? 'the AI took too long.' : 'the request failed, see the console output.' };
  }
}

function toFailure(test: TestCase): Failure {
  const [_root, project, _file, ...titles] = test.titlePath();
  const result = test.results.findLast((r) => r.status !== 'passed');
  const context = result?.attachments.find((a) => a.name === 'error-context');
  return {
    title: [project, ...titles].filter(Boolean).join(' › '),
    location: `${relative(process.cwd(), test.location.file)}:${test.location.line}`,
    // A test timeout names the locator only in its second error, so keep them all.
    error: result?.errors.map((e) => e.message ?? e.value).join('\n\n') || `Test ended with status: ${result?.status ?? 'did not run'}`,
    context: context?.path ? readFileSync(context.path, 'utf8') : '',
    passedOnRetry: test.outcome() === 'flaky',
  };
}
