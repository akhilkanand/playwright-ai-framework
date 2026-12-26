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
    // One at a time, because a local model handles one request at a time.
    for (const [index, group] of groupFailures(failures).entries()) {
      let verdict: Verdict | undefined;
      if (aiEnabled() && index < maxAiCalls) {
        try {
          verdict = await triage(group);
        } catch (error) {
          console.warn(`AI triage skipped for "${group[0]!.title}": ${error}`);
        }
      }
      sections.push(toMarkdown(group, verdict));
    }

    const report = `# Failure triage\n\n${failures.length} failed or flaky tests, ${sections.length} distinct errors.\n\n${sections.join('\n\n')}\n`;
    mkdirSync('ai-report', { recursive: true });
    writeFileSync(reportPath, report);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
    console.log(`\nFailure triage: ${reportPath}${aiEnabled() ? '' : ' (set AI_MODEL to add AI analysis)'}`);
  }
}

function toFailure(test: TestCase): Failure {
  const result = test.results.findLast((r) => r.status !== 'passed');
  const context = result?.attachments.find((a) => a.name === 'error-context');
  return {
    title: test.title,
    location: `${relative(process.cwd(), test.location.file)}:${test.location.line}`,
    error: result?.error?.message ?? `Test ended with status: ${result?.status ?? 'did not run'}`,
    context: context?.body?.toString() ?? (context?.path ? readFileSync(context.path, 'utf8') : ''),
    passedOnRetry: test.outcome() === 'flaky',
  };
}
