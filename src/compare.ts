import { categories } from './context.js';
import type { Report } from './scan.js';

const metrics = ['textFiles', 'estimatedTokens', 'agentInstructionTokens', 'ignoredFiles',
  'skippedBinary', 'skippedOversize', 'readErrors'] as const;

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Invalid baseline');
  return value as Record<string, unknown>;
}

function delta(before: unknown, after: number) {
  if (typeof before !== 'number' || !Number.isSafeInteger(before) || before < 0) throw new Error('Invalid baseline metric');
  return { before, after, difference: after - before };
}

export function compare(baseline: unknown, report: Report) {
  const previous = record(baseline);
  if ((previous.schemaVersion !== 1 && previous.schemaVersion !== 2) || previous.tokenMethod !== report.tokenMethod) {
    throw new Error('Incompatible baseline');
  }
  const stats = record(previous.stats);
  const limits = record(previous.limits);
  const previousContext = previous.context === undefined ? undefined : record(record(previous.context).categories);
  const comparableScope = ['maxReadBytes', 'maxEntries'].every((key) =>
    limits[key] === record(report.limits)[key]) && stats.entryLimitReached === false &&
    !report.stats.entryLimitReached && stats.readErrors === 0 && report.stats.readErrors === 0;
  return {
    comparableScope,
    metrics: Object.fromEntries(metrics.map((key) => [key, delta(stats[key], report.stats[key])])),
    categories: previousContext ? categories.map((category) => {
      const before = record(previousContext[category]);
      const after = report.context.categories[category];
      return { category, files: delta(before.files, after.files),
        estimatedTokens: delta(before.estimatedTokens, after.estimatedTokens) };
    }) : null,
    guidance: 'Differences describe two scan inventories. Verify that the same root and ignore scope were used.',
  };
}
