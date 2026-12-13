import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const fakeKey = 'ghp_' + 'A'.repeat(36);

async function fixture(testContext, files) {
  const root = await mkdtemp(join(tmpdir(), 'acg-test-'));
  testContext.after(() => rm(root, { recursive: true, force: true }));
  for (const [name, value] of Object.entries(files)) {
    const path = join(root, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, value);
  }
  return root;
}

function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

test('scans scoped ignores, checks agent instructions, and keeps project unchanged', async (t) => {
  const files = {
    '.gitignore': '*.tmp\n.env\nblocked/\n!blocked/a.txt\n',
    '.env': 'TOKEN=' + fakeKey,
    'blocked/a.txt': fakeKey,
    'AGENTS.md': 'Always use tabs.\nAlways use tabs.\n',
    'app/.gitignore': '!keep.tmp\nCLAUDE.local.md\n',
    'app/keep.tmp': 'visible due to negation',
    'app/drop.tmp': fakeKey,
    'app/CLAUDE.md': 'Never use tabs.\n~~~bash\nNever use tabs.\n~~~\n',
    'app/CLAUDE.local.md': 'Private instruction',
    '.cursor/mcp.json': '{ invalid',
    '.mcp.json': '{}',
    '.cursor/rules/check.mdc': 'Run your tests.',
    'build/output.js': 'x'.repeat(128),
    'bin.dat': Buffer.from([0, 1, 2]),
    'node_modules/package/index.js': fakeKey,
  };
  const root = await fixture(t, files);
  const before = await readdir(root, { recursive: true });
  const result = run('scan', root, '--format', 'json', '--large-bytes', '100');
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!result.stdout.includes(fakeKey));
  assert.ok(!result.stdout.includes(root));
  const report = JSON.parse(result.stdout);
  assert.equal(report.stats.ignoreFiles, 2);
  assert.equal(report.stats.ignoredDirectories, 1);
  assert.equal(report.stats.skippedBinary, 1);
  assert.ok(report.largest.some((entry) => entry.path === 'app/keep.tmp'));
  assert.equal(report.findings.filter((item) => item.rule === 'possible-conflicting-instruction').length, 1);
  assert.ok(report.findings.some((item) => item.rule === 'possible-duplicate-instruction'));
  assert.ok(report.findings.some((item) => item.rule === 'ignored-github-token'));
  assert.ok(report.findings.some((item) => item.rule === 'ignored-agent-file'));
  assert.ok(report.findings.some((item) => item.rule === 'large-file' && item.path === 'build/output.js'));
  assert.ok(report.findings.some((item) => item.rule === 'visible-generated-directory'));
  assert.equal(report.stats.maxSeverity, 'warning');
  assert.ok(report.findings.some((item) => item.rule === 'agent-config-invalid-json' &&
    item.path === '.cursor/mcp.json'));
  if (process.env.ACG_EXAMPLE_DIR) {
    const args = ['scan', root, '--large-bytes', '100'];
    const htmlReport = run(...args, '--format', 'html');
    assert.equal(htmlReport.status, 0, htmlReport.stderr);
    assert.ok(!htmlReport.stdout.includes(fakeKey));
    await writeFile(join(process.env.ACG_EXAMPLE_DIR, 'integration-test.json'), result.stdout);
    await writeFile(join(process.env.ACG_EXAMPLE_DIR, 'integration-test.html'), htmlReport.stdout);
  }
  assert.deepEqual(await readdir(root, { recursive: true }), before);
  for (const [name, content] of Object.entries(files)) {
    assert.deepEqual(await readFile(join(root, name)), Buffer.from(content));
  }
});

test('HTML escapes file paths and formats omit secret values', async (t) => {
  const name = (process.platform === 'win32' ? 'markup' : '<script>') + "' & filename.txt";
  const root = await fixture(t, { [name]: fakeKey, [fakeKey + '.txt']: 'name redaction' });
  const html = run('scan', root, '--format', 'html', '--fail-on', 'high');
  assert.equal(html.status, 1, html.stderr);
  assert.match(html.stdout, /Content-Security-Policy/);
  assert.match(html.stdout, /&#39; &amp; filename/);
  assert.doesNotMatch(html.stdout, /<script>/);
  if (process.platform !== 'win32') assert.match(html.stdout, /&lt;script&gt;/);
  assert.ok(!html.stdout.includes(fakeKey));
  const hidden = run('scan', root, '--format', 'json', '--hide-paths');
  assert.ok(!hidden.stdout.includes(name));
  assert.match(hidden.stdout, /\[path \d+\]/);
  const text = run('scan', root, '--fail-on', 'warning');
  assert.equal(text.status, 1);
  assert.ok(!text.stdout.includes(fakeKey));
});

test('limits and invalid CLI requests are observable', async (t) => {
  const root = await fixture(t, { 'a.txt': 'x'.repeat(32), 'b.txt': 'ok' });
  const result = run('scan', root, '--format', 'json', '--max-read-bytes', '16', '--max-entries', '1');
  assert.equal(result.status, 0);
  const { stats } = JSON.parse(result.stdout);
  assert.equal(stats.skippedOversize, 1);
  assert.equal(stats.entryLimitReached, true);
  assert.equal(run('scan', root, '--max-entries', '0').status, 2);
  assert.equal(run('scan', join(root, 'absent')).status, 2);
  assert.equal(run('scan', root, '--format', 'nope').status, 2);
  assert.match(run('--version').stdout.trim(), /^\d+\.\d+\.\d+(?:-[\w.]+)?$/);
});

test('directory aliases are skipped', async (t) => {
  const outside = await fixture(t, { 'key.txt': fakeKey });
  const root = await fixture(t, {});
  await symlink(outside, join(root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  const { stats, findings } = JSON.parse(run('scan', root, '--format', 'json').stdout);
  assert.equal(stats.skippedLinksOrSpecial, 1);
  assert.equal(stats.textFiles, 0);
  assert.deepEqual(findings, []);
});

test('plans synthetic task context with dependencies, excerpts, and ignored instructions', async (t) => {
  const root = await fixture(t, {
    '.gitignore': 'CLAUDE.md\n',
    'AGENTS.md': 'Always use lint.\n',
    'CLAUDE.md': 'Always use formatter.\nNever use formatter.\n',
    'src/ReaderPanel.tsx': "import { rows } from '../data/rows.json';\nimport './format.js';\nexport default rows;\n",
    'src/format.ts': "export { helper } from './helper';\n",
    'src/helper.ts': 'export const helper = 1;',
    'data/rows.json': JSON.stringify({ rows: 'x'.repeat(800) }),
    'questions/chapter.json': JSON.stringify({ questions: 'y'.repeat(800) }),
    'db/seed.sql': 'SELECT 1;',
    'docs/guide.md': '# Example guide',
    'tests/render.test.mjs': 'export {};',
    'assets/logo.png': Buffer.from([0, 1, 2]),
    'private.env': 'API_KEY=' + fakeKey,
  });
  const task = 'Fix reader panel opaque-private-task-marker';
  const options = ['scan', root, '--task', task, '--large-bytes', '240'];
  const result = run(...options, '--format', 'json');
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!result.stdout.includes(task));
  assert.ok(!result.stdout.includes(fakeKey));
  const report = JSON.parse(result.stdout);
  const { categories, taskPlan } = report.context;
  assert.equal(categories.media.files, 1);
  assert.equal(categories.media.textFiles, 0);
  assert.equal(categories.documentation.files, 2);
  for (const category of ['data', 'question-bank', 'sql', 'test']) {
    assert.equal(categories[category].files, 1);
  }
  assert.equal(Object.values(categories).reduce((sum, item) => sum + item.estimatedTokens, 0),
    report.stats.estimatedTokens);
  assert.equal(taskPlan.files[0].path, 'src/ReaderPanel.tsx');
  assert.ok(taskPlan.files.some((item) => item.path === 'data/rows.json' &&
    item.mode === 'inspect-excerpt' && item.requiredBy === 'src/ReaderPanel.tsx'));
  assert.ok(taskPlan.files.some((item) => item.path === 'src/helper.ts' && item.reason === 'dependency'));
  assert.ok(!taskPlan.files.some((item) => item.path === 'questions/chapter.json'));
  assert.ok(!taskPlan.files.some((item) => item.path === 'private.env'));
  assert.ok(report.findings.some((item) => item.rule === 'ignored-possible-conflicting-instruction' &&
    item.severity === 'info'));
  assert.deepEqual(taskPlan.agentFiles.claudeCode, [{ path: 'CLAUDE.md', ignored: true }]);
  const html = run(...options, '--format', 'html', '--hide-paths');
  assert.equal(html.status, 0, html.stderr);
  assert.match(html.stdout, /Task context candidates/);
  assert.match(html.stdout, /Gitignore-excluded/);
  assert.ok(!html.stdout.includes('ReaderPanel.tsx'));
});

test('compares two scans and reads V1 baselines without inventing category differences', async (t) => {
  const first = await fixture(t, { 'src/main.ts': 'export {};\n' });
  const second = await fixture(t, { 'src/main.ts': 'export {};\n', 'data/count.csv': '1,2\n' });
  const { stdout } = run('scan', first, '--format', 'json');
  const baseline = await fixture(t, { 'report.json': stdout });
  const filename = join(baseline, 'report.json');
  const args = ['scan', second, '--compare-to', filename, '--format', 'json'];
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  const { comparison } = JSON.parse(result.stdout);
  assert.deepEqual(comparison.metrics.textFiles, { before: 1, after: 2, difference: 1 });
  assert.ok(comparison.comparableScope);
  assert.equal(comparison.categories.find((item) => item.category === 'data').files.difference, 1);
  const v1 = JSON.parse(stdout);
  v1.schemaVersion = 1;
  delete v1.context;
  await writeFile(filename, JSON.stringify(v1));
  assert.equal(JSON.parse(run(...args).stdout).comparison.categories, null);
  assert.equal(JSON.parse(run(...args, '--max-entries', '20').stdout).comparison.comparableScope, false);
  await writeFile(filename, '{}');
  assert.equal(run(...args).status, 2);
});

test('downgrades explicit test fixtures and retains a provider-shaped token in tests', async (t) => {
  const root = await fixture(t, {
    'src/Form.tsx': '<input autoComplete={useOld ? "current-password" : "new-password"} />',
    'tests/browser.mjs': 'const secret = "' + 'invented-test-fixture-123' + '";',
    'tests/setup.mjs': 'const anotherSecret = config.readSetting("key");',
    'tests/live-shape.mjs': 'const secret = "' + fakeKey + '";',
    '.env': 'PASSWORD=' + 'highEntropySynthetic123',
  });
  const result = run('scan', root, '--format', 'json');
  assert.equal(result.status, 0, result.stderr);
  const { findings } = JSON.parse(result.stdout);
  assert.ok(!findings.some((item) => ['src/Form.tsx', 'tests/setup.mjs'].includes(item.path)));
  assert.ok(findings.some((item) => item.path === 'tests/browser.mjs' &&
    item.rule === 'possible-test-credential' && item.severity === 'info'));
  assert.ok(findings.some((item) => item.path === 'tests/live-shape.mjs' &&
    item.rule === 'github-token' && item.severity === 'high'));
  assert.ok(findings.some((item) => item.path === '.env' &&
    item.rule === 'credential-assignment' && item.severity === 'high'));
  assert.ok(!result.stdout.includes(fakeKey));
});
