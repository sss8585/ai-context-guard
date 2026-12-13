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
  assert.match(run('--version').stdout.trim(), /^\d+\.\d+\.\d+$/);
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
