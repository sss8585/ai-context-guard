import assert from 'node:assert/strict';
import test from 'node:test';
import { agentKind, directive, estimateTokens, maskPath, secrets } from '../dist/rules.js';

test('estimates use UTF-8 bytes and normalize CRLF', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens('1234\r\n567'), 2);
  assert.equal(estimateTokens('ğ🌍'), 2);
});

test('credentials report categories only and regex state never leaks', () => {
  const synthetic = 'ghp_' + 'A'.repeat(36);
  for (let index = 0; index < 3; index++) {
    assert.deepEqual(secrets(synthetic), ['github-token']);
  }
  assert.deepEqual(secrets('password = changeme'), []);
  assert.equal(maskPath('x/' + synthetic + '/john' + '@example.org'), 'x/[REDACTED]/[REDACTED]');
  assert.equal(maskPath('x\u001b'), 'x\\u{1b}');
});

test('agent files and simple opposing directives are recognized', () => {
  assert.equal(agentKind('app/.claude/rules/format.md'), 'claude');
  assert.equal(agentKind('app/.cursor/rules/nested/layout.mdc'), 'cursor');
  assert.equal(agentKind('.codex/config.toml'), 'configuration');
  assert.equal(agentKind('my-AGENTS.md'), undefined);
  assert.deepEqual(directive('1. **Must not** use tabs.'), { key: 'use tabs', negative: true });
  assert.equal(directive('When possible, use tabs.'), undefined);
});
