import { posix } from 'node:path';

export const categories = ['source', 'question-bank', 'data', 'sql', 'documentation', 'test', 'media', 'other'] as const;
type Category = typeof categories[number];
type Metric = { files: number; textFiles: number; estimatedTokens: number };
type FileEntry = { path: string; category: Category; tokens: number | null; bytes: number; imports: string[]; sensitive: boolean };

const code = /\.(?:[cm]?[jt]sx?|vue|svelte|py|rb|go|rs|java|cs|php|sh)$/i;
export function classify(path: string): Category {
  if (/\.(?:png|jpe?g|gif|webp|svg|avif|ico|mp[34]|webm|wav|woff2?|pdf)$/i.test(path)) return 'media';
  if (/(?:^|\/)(?:tests?|__tests__|spec)(?:\/|$)|\.(?:test|spec)\.[^.]+$/i.test(path)) return 'test';
  if (/\.sql$/i.test(path)) return 'sql';
  if (/(?:^|\/)(?:questions?|question[-_]?banks?|soru[-_]?bankas[ıi])\//iu.test(path) &&
      /\.(?:jsonl?|csv|tsv|ya?ml|xml)$/i.test(path)) return 'question-bank';
  if (/\.(?:mdx?|rst|adoc|txt)$/i.test(path) || /(?:^|\/)docs?\//i.test(path)) return 'documentation';
  if (code.test(path)) return 'source';
  if (/\.(?:jsonl?|csv|tsv|ya?ml|xml|html?)$/i.test(path)) return 'data';
  return 'other';
}

export function relativeImports(path: string, content: string): string[] {
  if (!/\.[cm]?[jt]sx?$/i.test(path)) return [];
  const pattern = /(?:^|\n)[ \t]*(?:import[ \t]+(?:[^'"`;]{1,512}?[ \t]+from[ \t]+)?|export[ \t]+[^'"`;]{1,512}?[ \t]+from[ \t]+)['"](\.{1,2}\/[^'"\r\n]+)['"]/g;
  const specifiers = new Set<string>();
  for (const match of content.matchAll(pattern)) {
    specifiers.add(match[1]);
    if (specifiers.size === 100) break;
  }
  return [...specifiers];
}

const hints: Partial<Record<Category, RegExp>> = {
  source: /\b(?:source|frontend|backend|ui|component|refactor|bug|arayüz|bileşen|düzelt)\b/iu,
  'question-bank': /\b(?:question|questions|quiz|soru)\b/iu,
  data: /\b(?:data|dataset|csv|json|veri)\b/iu,
  sql: /(?<![\p{L}\p{N}])(?:sql|database|migration|schema|veritabanı)(?![\p{L}\p{N}])/iu,
  documentation: /\b(?:docs|readme|documentation|dokümantasyon|belge)\b/iu,
  test: /\b(?:tests?|testing|regression)\b/iu,
  media: /\b(?:media|image|video|asset|görsel|medya)\b/iu,
};
const omitLarge = new Set<Category>(['data', 'question-bank', 'sql', 'media']);
const generic = new Set(['the', 'and', 'fix', 'update', 'add', 'for', 'with', 'file', 'src', 'test', 'tests']);
function terms(value: string): Set<string> {
  return new Set(value.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3 && !generic.has(word)));
}

function resolveImport(path: string, specifier: string, files: Map<string, FileEntry>): string | undefined {
  const base = posix.join(posix.dirname(path), specifier);
  if (base === '..' || base.startsWith('../') || base.startsWith('/')) return;
  const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.json'];
  const stem = base.replace(/\.(?:jsx?|[cm]js)$/i, '');
  return [base, ...extensions.flatMap((ext) => [stem + ext, base + '/index' + ext])]
    .find((candidate) => files.has(candidate));
}

export function contextReport(files: Map<string, FileEntry>, task: string | undefined, largeBytes: number,
  display: (path: string) => string, agentPaths: { path: string; kind: string; ignored: boolean }[]) {
  const totals = Object.fromEntries(categories.map((category) =>
    [category, { files: 0, textFiles: 0, estimatedTokens: 0 }])) as Record<Category, Metric>;
  const taskTerms = terms(task ?? '');
  const requested = new Set(categories.filter((category) => hints[category]?.test(task ?? '')));
  const ranked: { entry: FileEntry; score: number }[] = [];
  for (const entry of files.values()) {
    const row = totals[entry.category];
    row.files++;
    if (entry.tokens !== null) {
      row.textFiles++;
      row.estimatedTokens += entry.tokens;
    }
    if (entry.tokens === null && entry.category !== 'media') continue;
    if (!task || entry.sensitive) continue;
    const overlap = [...terms(entry.path)].filter((part) => taskTerms.has(part)).length;
    const score = overlap * 10 + (requested.has(entry.category) ? 3 : 0);
    if (score > 0 && !(omitLarge.has(entry.category) && entry.bytes >= largeBytes &&
      !requested.has(entry.category))) ranked.push({ entry, score });
  }
  ranked.sort((a, b) => b.score - a.score || (a.entry.tokens ?? Infinity) - (b.entry.tokens ?? Infinity));
  type Selection = { path: string; category: Category; estimatedTokens: number | null; reason: 'task-match' | 'dependency';
    mode: 'read' | 'inspect-excerpt'; requiredBy?: string };
  const selections: Selection[] = [];
  const selected = new Set<string>();
  const add = (entry: FileEntry, parent?: string) => {
    if (entry.sensitive || selected.has(entry.path) || selections.length >= 20) return false;
    selected.add(entry.path);
    selections.push({ path: display(entry.path), category: entry.category, estimatedTokens: entry.tokens,
      reason: parent ? 'dependency' : 'task-match',
      mode: entry.tokens === null || (omitLarge.has(entry.category) && entry.bytes >= largeBytes)
        ? 'inspect-excerpt' : 'read',
      ...(parent ? { requiredBy: display(parent) } : {}) });
    return true;
  };
  const queue = ranked.slice(0, 8).map(({ entry }) => entry);
  for (const entry of queue) add(entry);
  for (const entry of queue) {
    if (selections.length >= 20) break;
    for (const specifier of entry.imports) {
      const dependency = resolveImport(entry.path, specifier, files);
      if (!dependency) continue;
      const target = files.get(dependency)!;
      if (add(target, entry.path)) queue.push(target);
    }
  }
  const agentFiles = (kind: string) => agentPaths.filter((agent) => {
    const scope = posix.dirname(agent.path).replace(/(?:^|\/)\.claude\/rules(?:\/.*)?$/, '');
    return agent.kind === kind && (scope === '.' || scope === '' ||
      [...selected].some((path) => path.startsWith(scope + '/')));
  }).slice(0, 20).map(({ path, ignored }) => ({ path: display(path), ignored }));
  return {
    categories: totals,
    ...(task ? { taskPlan: {
      files: selections,
      fullReadEstimatedTokens: selections.reduce((sum, item) =>
        sum + (item.mode === 'read' ? item.estimatedTokens ?? 0 : 0), 0),
      agents: {
        codex: 'Start with the listed paths and check applicable AGENTS.md instructions for their scopes.',
        claudeCode: 'Start with the listed paths and check applicable CLAUDE.md instructions for their scopes.',
      },
      agentFiles: { codex: agentFiles('codex'), claudeCode: agentFiles('claude') },
      guidance: selections.length
        ? 'Inspect only task-relevant records, ranges, or queries for excerpt candidates. Verify dependencies before widening scope.'
        : 'No candidates matched. Include a file, feature, or category name in the task.',
    } } : {}),
  };
}

export type ContextFile = FileEntry;
