# V2 roadmap

## SMART CONTEXT OPTIMIZATION

The first implementation classifies the visible working tree into source, question bank, data, SQL, documentation, test, media, and other files. Each category reports inspected text files and their estimated tokens. Files skipped for content analysis still count in the inventory. Test paths take precedence over file extensions except for recognized media.

Supply an English or Turkish task with `--task` to rank filename and category matches. The planner follows relative static JavaScript and TypeScript imports and re-exports, including common extension and index-file resolution. Plans show up to 20 candidates and distinguish full reads from excerpts. Large data, question-bank, SQL, or media files require task relevance or a resolved dependency. For a large dependency, inspect only the relevant records, ranges, or queries. Candidate lists exclude files with credential findings or recognized sensitive filenames. Review suggestions before handing them to an agent.

The report gives Codex and Claude Code guidance and lists relevant instruction candidates when present. Recognized instructions that are directly reachable but excluded by Gitignore have separate duplicate and conflict findings. Ignore-pruned directories remain outside the scan. The scanner makes no claims about which rules an agent will activate.

The token model remains an offline UTF-8 byte heuristic. Excerpt sizes are left unestimated. No API requests or measured savings are implied. The task text is used for matching and stays out of the report.

Use `--compare-to` to compare local JSON scan inventories, including category deltas when both reports contain categories. A V1 baseline supports aggregate comparisons. Run both scans with the same root, ignore scope and read limits. A scope check covers recorded limits and read errors. The tool cannot verify that two roots or ignore files represent the same scope.

### Implemented validation

- A synthetic fixture exercises all content classes, transitive imports, excerpt suggestions, ignored instructions, hidden paths, and changed inventories.
- Credential regression tests cover UI autocomplete, runtime calls, test fixtures and provider-shaped tokens. An explicit fixture marker lowers the severity of a generic assignment in a test file. Provider-shaped values keep their original severity.
- The JSON schema is version 2. The CLI reads both versions for comparison.

### Follow-up V2 work

- Expand dependency coverage to TypeScript path aliases, package exports, dynamic imports, framework routes, and non-JavaScript languages.
- Improve multilingual task ranking and collect voluntary feedback using public or synthetic fixtures.
- Refine agent scope handling and test representative tool configurations. Keep activation and runtime usage claims tied to independently observed evidence.
- Evaluate credential heuristics on more synthetic positives and negatives before adjusting default severity thresholds.

### Pending integrations

- Desktop application.
- MCP server.
- VS Code extension.
- Other editor and agent integrations.

See [PROGRESS.md](../PROGRESS.md) for the paused development status.
