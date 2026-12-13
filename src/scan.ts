import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { classify, contextReport, relativeImports, type ContextFile } from './context.js';
import ignore, { type Ignore } from 'ignore';
import { agentKind, directive, estimateTokens, maskPath, secrets } from './rules.js';

export type Severity = 'info' | 'warning' | 'high';
interface Location { path: string; line?: number }
interface Finding extends Location {
  severity: Severity;
  rule: string;
  related?: Location;
}
interface AgentFile { path: string; kind: string; ignored: boolean; estimatedTokens: number | null }
interface Candidate { path: string; bytes: number; estimatedTokens: number }
interface ScanOptions { largeBytes: number; maxReadBytes: number; maxEntries: number; hidePaths?: boolean; task?: string }
const excluded = new Set(['.git', 'node_modules', '.venv', '__pycache__', '.next', '.turbo', '.cache']);
const generated = new Set(['dist', 'build', 'coverage', 'target', 'vendor']);
const maxFindings = 2_000;

export const defaults: ScanOptions = { largeBytes: 100 * 1024, maxReadBytes: 1024 * 1024, maxEntries: 50_000 };
export const tokenMethod = 'ceil(UTF-8 bytes / 4), after CRLF normalization';
const decoder = new TextDecoder('utf-8', { fatal: true });

function sensitiveName(name: string): boolean {
  if (/\.(?:example|sample|template|dist)$/i.test(name)) return false;
  return /^(?:\.env(?:\..+)?|\.npmrc|\.pypirc|\.netrc|id_(?:rsa|ed25519|ecdsa)|credentials(?:\.json)?)$/i.test(name) ||
    /\.(?:pem|p12|pfx|key)$/i.test(name);
}

export async function readText(path: string, sizeLimit: number) {
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = await file.stat();
    if (!stat.isFile()) return { status: 'special' } as const;
    if (stat.size > sizeLimit) return { status: 'size' } as const;
    const buffer = Buffer.allocUnsafe(Math.min(stat.size + 1, sizeLimit + 1));
    let count = 0;
    while (count < buffer.length) {
      const { bytesRead } = await file.read(buffer, count, buffer.length - count, null);
      if (!bytesRead) break;
      count += bytesRead;
    }
    if (count > stat.size) return { status: 'changed' } as const;
    const data = buffer.subarray(0, count);
    if (data.includes(0)) return { status: 'binary' } as const;
    try {
      return { status: 'text', content: decoder.decode(data) } as const;
    } catch {
      return { status: 'binary' } as const;
    }
  } finally {
    await file.close();
  }
}

export async function scan(directory: string, options: ScanOptions = defaults) {
  const root = await realpath(directory);
  const findings: Finding[] = [];
  const agents: AgentFile[] = [];
  const largest: Candidate[] = [];
  const seen = new Map<string, Map<string, Location>>();
  const contextAgents: { path: string; kind: string; ignored: boolean }[] = [];
  const contextFiles = new Map<string, ContextFile>();
  const aliases = new Map<string, string>();
  const stats = {
    entries: 0, textFiles: 0, estimatedTokens: 0, agentInstructionTokens: 0,
    ignoredFiles: 0, ignoredDirectories: 0, ignoreFiles: 0, excludedDirectories: 0,
    skippedLinksOrSpecial: 0, skippedBinary: 0, skippedOversize: 0, readErrors: 0,
    entryLimitReached: false, omittedFindings: 0, omittedDirectives: 0, maxSeverity: 'info' as Severity,
  };
  function location(path: string, line?: number): Location {
    if (options.hidePaths && !aliases.has(path)) aliases.set(path, '[path ' + (aliases.size + 1) + ']');
    return { path: aliases.get(path) ?? maskPath(path), ...(line === undefined ? {} : { line }) };
  }
  function add(rule: string, severity: Severity, path: string, line?: number, related?: Location) {
    if (severity === 'high' || (severity === 'warning' && stats.maxSeverity === 'info')) stats.maxSeverity = severity;
    if (findings.length >= maxFindings) {
      stats.omittedFindings++;
      return;
    }
    findings.push({ rule, severity, ...location(path, line), ...(related ? { related } : {}) });
  }

  function analyzeInstructions(path: string, content: string, ignored: boolean) {
    const scope = dirname(path).replaceAll(sep, '/');
    let fence: string | undefined;
    for (const [index, line] of content.split(/\r?\n/).entries()) {
      const marker = /^\s*(`{3,}|~{3,})/.exec(line);
      if (marker) {
        if (!fence) fence = marker[1];
        else if (marker[1][0] === fence[0] && marker[1].length >= fence.length &&
          !line.trim().slice(marker[1].length).trim()) fence = undefined;
        continue;
      }
      if (fence || line.length > 400) continue;
      const command = directive(line);
      if (!command) continue;
      const key = (ignored ? 'ignored:' : 'visible:') + command.key;
      const prefix = ignored ? 'ignored-' : '';
      const bucket = seen.get(key) ?? new Map<string, Location>();
      const polarity = command.negative ? '-' : '+';
      const opposite = command.negative ? '+' : '-';
      let ancestor = scope;
      for (;;) {
        const duplicate = bucket.get(polarity + ancestor);
        const conflict = bucket.get(opposite + ancestor);
        if (duplicate) add(prefix + 'possible-duplicate-instruction', 'info', path, index + 1, duplicate);
        if (conflict) add(prefix + 'possible-conflicting-instruction', ignored ? 'info' : 'warning', path, index + 1, conflict);
        if (ancestor === '.') break;
        ancestor = dirname(ancestor).replaceAll(sep, '/');
      }
      if (bucket.has(polarity + scope)) continue;
      if (++directiveCount > 10_000) {
        stats.omittedDirectives++;
        continue;
      }
      bucket.set(polarity + scope, location(path, index + 1));
      seen.set(key, bucket);
    }
  }

  let directiveCount = 0;
  type RuleSet = { base: string; matcher: Ignore };
  function isIgnored(path: string, isDirectory: boolean, rules: RuleSet[]) {
    let ignored = false;
    for (const rule of rules) {
      const local = rule.base ? path.slice(rule.base.length + 1) : path;
      const match = rule.matcher.test(local + (isDirectory ? '/' : ''));
      if (match.ignored || match.unignored) ignored = match.ignored;
    }
    return ignored;
  }

  async function inspect(full: string, path: string, ignored: boolean, kind?: string) {
    const name = path.split('/').at(-1)!;
    const sensitive = sensitiveName(name);
    if (sensitive) add(ignored ? 'ignored-sensitive-filename' : 'visible-sensitive-filename',
      ignored ? 'info' : 'warning', path);
    if (kind && ignored) add('ignored-agent-file', 'warning', path);
    if (ignored && !kind && !sensitive) return;
    let bytes = 0;
    let result: Awaited<ReturnType<typeof readText>> | undefined;
    try {
      if (await realpath(full) !== full) throw new Error('Path changed');
      const stat = await lstat(full);
      if (!stat.isFile()) throw new Error('File changed');
      bytes = stat.size;
      if (!ignored && stat.size >= options.largeBytes) add('large-file', 'warning', path);
      result = await readText(full, options.maxReadBytes);
      if (result.status === 'size') stats.skippedOversize++;
      if (result.status === 'binary') stats.skippedBinary++;
      if (result.status === 'special' || result.status === 'changed') throw new Error('File changed');
    } catch {
      stats.readErrors++;
      add('unreadable-or-changed-file', 'warning', path);
    }
    const estimatedTokens = result?.status === 'text' ? estimateTokens(result.content) : null;
    const contextFile = { path, category: classify(path), tokens: estimatedTokens, bytes,
      sensitive, imports: [] as string[] };
    if (!ignored) contextFiles.set(path, contextFile);
    if (kind) {
      if (options.task) contextAgents.push({ path, kind, ignored });
      agents.push({ ...location(path), kind, ignored, estimatedTokens });
      if (kind !== 'configuration' && !ignored) stats.agentInstructionTokens += estimatedTokens ?? 0;
      if (estimatedTokens === null) add('uninspected-agent-file', 'warning', path);
    }
    if (estimatedTokens === null || result?.status !== 'text') return;
    const { content } = result;
    if (!ignored) {
      stats.textFiles++;
      stats.estimatedTokens += estimatedTokens;
      const item = { ...location(path), bytes: Buffer.byteLength(content), estimatedTokens };
      if (largest.length < 20 || estimatedTokens > largest[19].estimatedTokens) {
        largest.push(item);
        largest.sort((a, b) => b.estimatedTokens - a.estimatedTokens);
        if (largest.length > 20) largest.pop();
      }
    }
    for (const [index, line] of content.split(/\r?\n/).entries()) {
      for (const rule of secrets(line, path)) {
        if (rule !== 'possible-test-credential') contextFile.sensitive = true;
        add(ignored ? 'ignored-' + rule : rule, rule === 'possible-test-credential'
          ? 'info' : ignored ? 'warning' : 'high', path, index + 1);
      }
    }
    if (options.task && !ignored && !contextFile.sensitive) contextFile.imports = relativeImports(path, content);
    if (kind === 'configuration' && path.endsWith('.json')) {
      try {
        const value: unknown = JSON.parse(content);
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
          add('agent-config-expected-json-object', 'warning', path);
        }
      } catch {
        add('agent-config-invalid-json', 'warning', path);
      }
    }
    if (kind && kind !== 'configuration') analyzeInstructions(path, content, ignored);
  }

  async function walk(full: string, base: string, inherited: RuleSet[], depth: number) {
    if (depth >= 64) {
      stats.readErrors++;
      add('directory-depth-limit', 'warning', base);
      return;
    }
    let items;
    try {
      if (await realpath(full) !== full) throw new Error('Directory changed');
      items = await readdir(full, { withFileTypes: true });
    } catch {
      if (!base) throw new Error('Cannot read scan root');
      stats.readErrors++;
      add('unreadable-directory', 'warning', base);
      return;
    }
    items.sort((a, b) => Number(a.isDirectory()) - Number(b.isDirectory()) ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const rules = [...inherited];
    const ignoreFile = items.find((item) => item.name === '.gitignore');
    if (ignoreFile?.isFile()) {
      const path = base ? base + '/.gitignore' : '.gitignore';
      try {
        const result = await readText(join(full, '.gitignore'), options.maxReadBytes);
        if (result.status !== 'text') throw new Error('Ignore rules unavailable');
        rules.push({ base, matcher: ignore({ ignorecase: false }).add(result.content) });
        stats.ignoreFiles++;
      } catch {
        stats.readErrors++;
        add('unreadable-gitignore', 'warning', path);
        return;
      }
    }
    for (const item of items) {
      if (stats.entries >= options.maxEntries) {
        stats.entryLimitReached = true;
        return;
      }
      stats.entries++;
      const path = base ? base + '/' + item.name : item.name;
      const child = join(full, item.name);
      if (item.isSymbolicLink() || (!item.isDirectory() && !item.isFile())) {
        stats.skippedLinksOrSpecial++;
        continue;
      }
      if (item.name === '.git' || (item.isDirectory() && excluded.has(item.name))) {
        stats.excludedDirectories++;
        continue;
      }
      const ignored = isIgnored(path, item.isDirectory(), rules);
      if (item.isDirectory()) {
        if (ignored) {
          stats.ignoredDirectories++;
          continue;
        }
        if (generated.has(item.name)) add('visible-generated-directory', 'info', path);
        await walk(child, path, rules, depth + 1);
      } else {
        if (ignored) stats.ignoredFiles++;
        await inspect(child, path, ignored, agentKind(path));
      }
    }
  }

  await walk(root, '', [], 0);
  if (stats.entryLimitReached) add('entry-limit-reached', 'warning', '.');
  const { task, ...limits } = options;
  const context = contextReport(contextFiles, task, options.largeBytes, (path) => location(path).path, contextAgents);
  return { schemaVersion: 2, tokenMethod, limits: { ...limits, maxFindings }, stats, agents, largest, findings, context };
}

export type Report = Awaited<ReturnType<typeof scan>>;
