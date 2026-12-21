/**
 * The bundled Action, run the way GitHub runs it, against live pull requests. It needs a
 * token for the GitHub API in GITHUB_TOKEN. Any token will do for most of it, as the
 * repository is public.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { APPROVED, MIXED, ONLY_IGNORED, PUBLIC_REPOSITORY } from '../src/fixtures.ts';

const ACTION = fileURLToPath(new URL('../../dist/index.js', import.meta.url));

interface Run {
  exitCode: number;
  log: string;
  outputs: Record<string, string>;
}

/** Runs the Action for a pull request, with the environment a workflow would give it. */
async function run(number: number): Promise<Run> {
  const directory = await mkdtemp(join(tmpdir(), 'pr-ignore-'));
  const event = join(directory, 'event.json');
  const output = join(directory, 'output');
  const summary = join(directory, 'summary');
  await writeFile(event, JSON.stringify({ pull_request: { number } }));
  // GitHub creates the files the Action appends its outputs and its summary to.
  await writeFile(output, '');
  await writeFile(summary, '');

  const { exitCode, log } = await new Promise<Pick<Run, 'exitCode' | 'log'>>((resolve) => {
    execFile(
      process.execPath,
      [ACTION],
      {
        env: {
          ...process.env,
          GITHUB_REPOSITORY: PUBLIC_REPOSITORY,
          GITHUB_EVENT_NAME: 'pull_request',
          GITHUB_EVENT_PATH: event,
          GITHUB_OUTPUT: output,
          GITHUB_STEP_SUMMARY: summary,
          'INPUT_GITHUB-TOKEN': process.env.GITHUB_TOKEN,
        },
      },
      (error, stdout, stderr) =>
        resolve({
          exitCode: typeof error?.code === 'number' ? error.code : 0,
          log: stdout + stderr,
        }),
    );
  });

  // Outputs are written as "name<<delimiter", the value, and the delimiter again.
  const outputs: Record<string, string> = {};
  const written = await readFile(output, 'utf8');
  for (const [, name, , value] of written.matchAll(/^(.+?)<<(.+)\n([\s\S]*?)\n\2$/gm)) {
    if (name !== undefined && value !== undefined) outputs[name] = value;
  }
  return { exitCode, log, outputs };
}

test.describe('the Action', () => {
  test.skip(!process.env.GITHUB_TOKEN, 'Needs a token for the GitHub API in GITHUB_TOKEN.');

  test('fails for a pull request with files that need review', async () => {
    const { exitCode, log, outputs } = await run(MIXED.number);
    expect(log).toContain('Review required: 6 changed files need review');
    expect(exitCode).toBe(1);
    expect(outputs.ignored).toBe('false');
    expect(outputs.approved).toBe('false');
    // Comments and annotations on ignored files make no difference to what needs review.
    expect(JSON.parse(outputs['files-needing-review'] ?? '[]')).toEqual([
      '.prignore',
      'docs/security/policy.md',
      'src/util.ts → generated/util.ts',
      'packages/app/src/index.ts',
      'src/main.ts',
      'src/removed.ts',
    ]);
  });

  test('passes for a pull request that only touches ignored files', async () => {
    const { exitCode, log, outputs } = await run(ONLY_IGNORED.number);
    expect(log).toContain('No review required: all 2 changed files match .prignore.');
    expect(exitCode).toBe(0);
    expect(outputs.ignored).toBe('true');
    expect(outputs['files-needing-review']).toBe('[]');
  });

  test('passes for a pull request that needs review and has been approved', async () => {
    const { exitCode, log, outputs } = await run(APPROVED.number);
    // The token of a workflow may only ask who has write access in its own repository. This
    // case is covered there: the fixture repository runs the Action on its pull requests.
    test.skip(
      log.includes('Resource not accessible by integration'),
      'This token may not read who has write access to the fixture repository.',
    );
    expect(log).toContain('Approved by pr-ignore-fixtures');
    expect(exitCode).toBe(0);
    expect(outputs.ignored).toBe('false');
    expect(outputs.approved).toBe('true');
  });
});
