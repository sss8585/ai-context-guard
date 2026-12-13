#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { compare } from './compare.js';
import { defaults, readText, scan } from './scan.js';
import { html, terminal } from './report.js';

const help = `Usage: ai-context-guard scan [directory] [options]

  --format text|json|html  Write report to stdout (default: text)
  --hide-paths            Replace all paths with report-local identifiers
  --large-bytes NUMBER    Large-file threshold (default: 102400)
  --max-read-bytes NUMBER Per-file read limit, at most 16777216 (default: 1048576)
  --max-entries NUMBER    Traversal entry limit, at most 100000 (default: 50000)
  --fail-on warning|high  Exit 1 when a finding meets the selected severity
  --task TEXT             Rank context candidates for a task
  --compare-to FILE       Compare with a prior local JSON report
  --help                  Show help
  --version               Show version

Exit 2 indicates invalid arguments or a failed scan request.
`;

function integer(value: string | undefined, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) throw new Error('Invalid limit');
  return Number(value);
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
      task: { type: 'string' }, 'compare-to': { type: 'string' },
      'hide-paths': { type: 'boolean' }, format: { type: 'string' },
      'large-bytes': { type: 'string' }, 'max-read-bytes': { type: 'string' },
      'max-entries': { type: 'string' }, 'fail-on': { type: 'string' },
    },
  });
  if (values.version) {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    process.stdout.write(version + '\n');
    return;
  }
  if (values.help || !process.argv.slice(2).length) {
    process.stdout.write(help);
    return;
  }
  const [command, directory = '.'] = positionals;
  const format = values.format ?? 'text';
  const threshold = values['fail-on'];
  const task = values.task?.trim();
  if (task !== undefined && (!task || task.length > 500)) throw new Error('Invalid task');
  const previous = values['compare-to'] === undefined ? undefined : await readText(values['compare-to'], 16 * 1024 * 1024);
  if (previous && previous.status !== 'text') throw new Error('Invalid baseline');
  if (command !== 'scan' || positionals.length > 2 || !['text', 'json', 'html'].includes(format) ||
      (threshold !== undefined && threshold !== 'warning' && threshold !== 'high')) throw new Error('Invalid arguments');
  const scanReport = await scan(directory, {
    task,
    largeBytes: integer(values['large-bytes'], defaults.largeBytes, Number.MAX_SAFE_INTEGER),
    maxReadBytes: integer(values['max-read-bytes'], defaults.maxReadBytes, 16 * 1024 * 1024),
    maxEntries: integer(values['max-entries'], defaults.maxEntries, 100_000),
    hidePaths: values['hide-paths'] ?? false,
  });
  const report = {
    ...scanReport,
    ...(previous?.status === 'text' ? { comparison: compare(JSON.parse(previous.content), scanReport) } : {}),
  };
  process.stdout.write(format === 'html' ? html(report) :
    format === 'json' ? JSON.stringify(report, null, 2) + '\n' : terminal(report));
  if (threshold && (report.stats.maxSeverity === 'high' || report.stats.maxSeverity === threshold)) {
    process.exitCode = 1;
  }
}

process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') process.exitCode = 2;
});
main().catch(() => {
  process.stderr.write('AI Context Guard: invalid arguments or unable to scan the directory. See --help.\n');
  process.exitCode = 2;
});
