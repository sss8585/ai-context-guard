# Security policy

Version 1.x is supported. Report vulnerabilities privately through the repository's [GitHub security advisory form](https://github.com/sss8585/ai-context-guard/security/advisories/new). Use synthetic reproductions and omit live credentials, source text from private repositories, and personal data. If reporting is unavailable, a public issue can request a private contact route without disclosing details.

The CLI reads local files and writes reports to standard output. It has no telemetry, network operations, child-process execution or target configuration execution. Credential findings contain a rule and location. Reports can include sensitive project filenames, so use `--hide-paths` for metadata-only sharing.

Credential detection is heuristic and limited to the files read during a scan. Treat findings as leads and restrict scans to stable working trees. Concurrent filesystem changes, hard links, and administrator-created mount points are outside the tool's containment guarantees.
