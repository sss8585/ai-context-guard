# Changelog

The project uses [Semantic Versioning](https://semver.org/).

## 2.0.0-dev.0 (unreleased development preview)

- Add categorized context estimates, task suggestions with local import dependencies, and baseline comparison.
- Report Gitignore-excluded agent instruction diagnostics separately and reduce credential false positives in UI and test code.
- Emit JSON schema version 2. Accept V1 reports for aggregate comparison and V2 reports for category comparison.

## 1.0.0

- Add an offline, read-only CLI with text, JSON and standalone HTML output.
- Inventory visible text, large files, generated-looking directories and agent files with scoped Gitignore handling.
- Estimate tokens from UTF-8 bytes and report credential risks using categories and locations.
- Flag simple repeated and conflicting instructions across related directory scopes.
- Add configurable scan limits, severity-based exit codes and path anonymization.
