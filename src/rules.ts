const credentialPatterns: ReadonlyArray<[string, RegExp]> = [
  ['private-key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/g],
  ['aws-access-key-id', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/g],
  ['openai-key', /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b/g],
  ['slack-token', /\bxox[baprs]-[A-Za-z0-9-]{12,}\b/g],
  ['google-api-key', /\bAIza[A-Za-z0-9_-]{35}\b/g],
  ['credential-url', /\b[a-z][a-z0-9+.-]{0,24}:\/\/[^\s/:@]{1,256}:[^\s/@]{1,512}@/gi],
  ['credential-assignment', /\b[\w-]{0,64}(?:api[_-]?key|password|passwd|secret|access[_-]?token|auth[_-]?token)[\w-]{0,64}["']?\s*[:=][ \t]*["']?(?!example\b|placeholder\b|redacted\b|changeme\b|your[_-]|process\.env\b)[A-Za-z0-9_+./~!@%=-]{12,}/gi],
];

export function secrets(line: string, path = ''): string[] {
  const found = new Set<string>();
  const script = /\.[cm]?[jt]sx?$/i.test(path);
  const test = /(?:^|\/)(?:tests?|__tests__|spec)\/|\.(?:test|spec)\.[^.]+$/i.test(path);
  for (const [id, pattern] of credentialPatterns) {
    if (id !== 'credential-assignment') {
      if (pattern.test(line)) found.add(id);
      pattern.lastIndex = 0;
      continue;
    }
    for (const match of line.matchAll(pattern)) {
      const offset = match.index + match[0].search(/[:=]/) + 1;
      const rhs = line.slice(offset).trimStart();
      const prior = line.slice(Math.max(0, match.index - 48), match.index);
      if (script && (/(?:^|\s)autoComplete\s*=\s*\{?[^{}]*$/i.test(prior) &&
          /^[\"'](?:new|current)-password[\"']/.test(rhs) ||
          /^[\w$]+(?:\.[\w$]+)*\s*\(/.test(rhs))) continue;

      const literal = /^(["'])([^"'\r\n]{12,128})\1/.exec(rhs)?.[2];
      if (test && literal && /(?:^|[-_])(?:test|fixture|mock|dummy|fake|example|local)(?=[-_]|$)/i.test(literal)) {
        found.add('possible-test-credential');
      } else {
        found.add(id);
      }
    }
  }
  return [...found];
}

export function maskPath(path: string): string {
  for (const [, pattern] of credentialPatterns) path = path.replace(pattern, '[REDACTED]');
  return path.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, '[REDACTED]')
    .replace(/[\p{C}\u2028\u2029]/gu, (character) => '\\u{' + character.codePointAt(0)!.toString(16) + '}');
}

export function estimateTokens(content: string): number {
  // A coarse offline estimate based on UTF-8 bytes, with CRLF normalization.
  return Math.ceil(Buffer.byteLength(content.replace(/\r\n/g, '\n'), 'utf8') / 4);
}

export function agentKind(path: string): string | undefined {
  const name = path.split('/').at(-1);
  if (name === 'AGENTS.md' || name === 'AGENTS.override.md') return 'codex';
  if (name === 'CLAUDE.md' || name === 'CLAUDE.local.md' ||
      /(?:^|\/)\.claude\/rules\/.+\.md$/.test(path)) return 'claude';
  if (name === '.cursorrules' || /(?:^|\/)\.cursor\/rules\/.+\.mdc?$/.test(path)) return 'cursor';
  if (path === '.github/copilot-instructions.md' ||
      /^\.github\/instructions\/.+\.instructions\.md$/.test(path)) return 'copilot';
  if (['.codex/config.toml', '.claude/settings.json', '.claude/settings.local.json',
    '.mcp.json', '.cursor/mcp.json', '.cursorignore', '.cursorindexingignore'].some(
    (suffix) => path === suffix || path.endsWith('/' + suffix))) return 'configuration';
}

export function directive(line: string): { key: string; negative: boolean } | undefined {
  const match = /^(never|always|do not|must not|must)\s+(.+)$/i.exec(
    line.trim().replace(/^(?:[-*+] |\d+\. )/, '').replace(/\*\*/g, ''),
  );
  if (!match) return;
  const key = match[2].toLowerCase().replace(/[.!]+$/, '').replace(/\s+/g, ' ');
  if (key.length >= 4) return { key, negative: /^(never|do not|must not)$/i.test(match[1]) };
}
