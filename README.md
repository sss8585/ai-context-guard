# AI Context Guard

AI Context Guard audits a local project for oversized files, context-heavy agent instructions, and potential credential exposure. Use it with projects that contain Codex, Claude Code, Cursor or GitHub Copilot instructions.

A scan reads the working tree and prints a report to stdout. It makes no network requests, does not execute project code, and creates no files. JSON and standalone HTML reports contain metadata and finding locations. Use `--hide-paths` to replace filenames with report-local IDs.

[Use in Turkish / Türkçe kullanım](docs/usage-tr.md) · [Research and scope](docs/research.md) · [Example reports](examples/README.md)

## Quick start

Requires Node.js 22 or later. From a source checkout:

```sh
npm ci --ignore-scripts
npm run build
node dist/cli.js scan .
```

Once the package is published, install it with `npm install -g ai-context-guard`, then run `ai-context-guard scan .`.

```sh
node dist/cli.js scan . --format json --hide-paths > ../context-report.json
node dist/cli.js scan . --format html --hide-paths > ../context-report.html
node dist/cli.js scan . --large-bytes 51200 --fail-on high
```

The examples use shell redirection to save reports outside the scanned tree. Standard output otherwise remains in the terminal. See `--help` for scan limits and format options.

## What a scan covers

- Visible UTF-8 text files, the top 20 by estimated tokens, large files including binary files, and generated-looking directories.
- Nested `.gitignore` files within the scan root. Directly encountered ignored files with credential-like names or recognized agent configuration names are inspected for risks. Pruned directories are skipped.
- `AGENTS.md`, `AGENTS.override.md`, `CLAUDE.md`, `CLAUDE.local.md`, Claude rules, Cursor rules and Copilot instructions. The report inventories common supporting configuration such as Codex TOML, Claude settings, MCP JSON and Cursor ignore files, and checks recognized JSON files for valid object syntax.
- Repeated or opposing imperative directives with the same normalized phrase in the same or ancestor directory. Findings can span agents and require review. Fenced code blocks are skipped.
- Potential private keys, API tokens, credential URLs, and recognizable secret assignments. Reports include a category and location for each hit and omit the matched value.

The default file read limit is 1 MiB and the traversal limit is 50,000 entries. Binary data, unsupported encodings, symlinks, Git metadata and common dependency or cache directories are skipped. The scan uses filesystem Gitignore rules. Git index state, global excludes, `.git/info/exclude`, ignored directories and Git history are out of scope. Agent rule inventories include candidate files regardless of their application-specific activation logic.

The token estimate is UTF-8 byte length divided by four and rounded up per file, after normalizing CRLF. Accuracy varies across languages, file types and model tokenizers. The reported sum describes scanned visible text. Actual agent context, API usage and any savings depend on the agent, session and model.

## Continuous integration

The [CI workflow](.github/workflows/ci.yml) tests Node.js 22 and 24 on Linux, macOS and Windows. In another repository, add a scan after setting up Node.js and checking out the files. Once the npm package is published, pin the tool version:

```yaml
- name: Audit repository context
  run: npx --yes ai-context-guard@1.0.0 scan . --hide-paths --fail-on high
```

Exit codes are `0` for a completed scan, `1` when a selected severity threshold is met, and `2` for argument or scan-request errors. Coverage limitations are reported in the scan counters. CI dependency installation contacts npm. The scanner itself runs offline.

## Contributing

Run `npm test` for unit and integration tests. See [Contributing](CONTRIBUTING.md), [Security](SECURITY.md), and the [Changelog](CHANGELOG.md). Released under the [MIT License](LICENSE).
