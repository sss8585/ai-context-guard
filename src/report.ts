import { type Report } from './scan.js';

function escape(value: string | number): string {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function table(headers: string[], rows: (string | number)[][]): string {
  if (!rows.length) return '<p>None.</p>';
  return '<div class="scroll"><table><thead><tr>' +
    headers.map((header) => '<th scope="col">' + escape(header) + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map((row) =>
      '<tr>' + row.map((cell) => '<td>' + escape(cell) + '</td>').join('') + '</tr>',
    ).join('') + '</tbody></table></div>';
}

export function terminal(report: Report): string {
  const { stats, findings } = report;
  return [
    'AI Context Guard',
    `${stats.textFiles} visible text files · ~${stats.estimatedTokens} estimated tokens · ${report.agents.length} agent files`,
    `${stats.ignoreFiles} .gitignore files · ${stats.ignoredFiles} ignored files · ${stats.ignoredDirectories} ignored directories`,
    `${stats.skippedOversize} oversized · ${stats.skippedBinary} binary/non-UTF-8 · ${stats.readErrors} read errors`,
    'Estimates describe scanned text. Actual agent context and API consumption vary.',
    ...findings.slice(0, 40).map((item) =>
      `[${item.severity}] ${item.rule} — ${item.path}${item.line ? ':' + item.line : ''}`),
    ...(findings.length > 40 ? [`${findings.length - 40} more findings in JSON/HTML.`] : []),
    ...(stats.omittedFindings ? [`${stats.omittedFindings} findings exceeded the report limit.`] : []),
  ].join('\n') + '\n';
}

export function html(report: Report): string {
  const summary = Object.entries(report.stats).map(([key, value]) => [
    key.replace(/[A-Z]/g, (letter) => ' ' + letter.toLowerCase()), String(value),
  ]);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>AI Context Guard report</title>
<style>
:root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}
body{max-width:70rem;margin:3rem auto;padding:0 1.2rem}
h1,h2{line-height:1.15}section{margin-block:2.5rem}
.scroll{overflow:auto}table{width:100%;border-collapse:collapse;text-align:left}
th,td{padding:.6rem;border-bottom:1px solid GrayText;overflow-wrap:anywhere;vertical-align:top}
</style>
</head>
<body>
<h1>AI Context Guard</h1>
<p>Estimated tokens use ${escape(report.tokenMethod)}. Actual agent context and API consumption vary.</p>
<section><h2>Scan summary</h2>${table(['Metric', 'Value'], summary)}</section>
<section><h2>Largest visible text files</h2>${table(['Path', 'UTF-8 bytes', 'Estimated tokens'],
    report.largest.map((item) => [item.path, item.bytes, item.estimatedTokens]))}</section>
<section><h2>Agent files</h2>${table(['Path', 'Kind', 'Ignored', 'Estimated tokens'],
    report.agents.map((item) => [item.path, item.kind, String(item.ignored), item.estimatedTokens ?? 'Unavailable']))}</section>
<section><h2>Findings</h2>${table(['Severity', 'Rule', 'Path', 'Line', 'Related location'],
    report.findings.map((item) => [item.severity, item.rule, item.path, item.line ?? '',
      item.related ? item.related.path + (item.related.line ? ':' + item.related.line : '') : '']))}</section>
</body>
</html>
`;
}
