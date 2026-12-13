# Landscape and product scope

| Project | Existing capability | AI Context Guard's focus |
| --- | --- | --- |
| [Repomix](https://repomix.com/guide/configuration) | Repository packaging, file token counts, ignore rules and a credential check for the generated context bundle. | Inspect a tree and emit findings, locations and aggregate metadata without copying file contents into a bundle. |
| [Gitleaks](https://github.com/gitleaks/gitleaks) | Dedicated credential detection for files and Git history, with redaction and CI support. | Include a smaller local credential check in a cross-agent context audit and identify when a finding comes from a Gitignore-excluded file inspected as an exception. |
| [ctxlint](https://github.com/tqakdev/ctxlint) | Cross-agent configuration linting, token profiling, coverage and safe autofixes. | Combine agent instruction diagnostics with a whole-tree inventory, ignored sensitive-file checks, and anonymized metadata reports. |
| [Claude Config Auditor](https://github.com/emreyildirim/claude-config-auditor) | Claude-specific configuration checks, context estimates and offline HTML reports. | Provide a common view of Codex, Claude Code, Cursor and Copilot instruction files alongside broader repository findings. |

Cross-agent linting, offline reports, token estimation and credential scanning already exist. The V1 product choice is a single read-only audit across source-file inventory, Gitignore scope, agent instructions and potential leaks, with a report that can omit filenames entirely.

Node.js and TypeScript keep the CLI portable. Node provides the filesystem APIs and test runner. The sole production dependency is the Gitignore matcher, paired with per-directory rule application. The estimator uses a documented byte heuristic. It requires no model files and produces the same result offline.
