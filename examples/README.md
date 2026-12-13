# Example reports

| Input | Reports |
| --- | --- |
| Nano ID 5.1.5 source archive | [JSON](nanoid-5.1.5.json) · [HTML](nanoid-5.1.5.html) |
| CLI integration test using synthetic inputs | [JSON](integration-test.json) · [HTML](integration-test.html) |

The Nano ID snapshot comes from the [upstream 5.1.5 tag](https://github.com/ai/nanoid/tree/5.1.5). The [source archive](https://codeload.github.com/ai/nanoid/tar.gz/refs/tags/5.1.5) had SHA-256 `7fb800a4510f40b7de6b14bc20ff69aa6ba662fb3f13b3f6bd9c71302c85bc34` when tested. The scan found 35 visible text files, approximately 57,734 tokens, and six files at or above the 8 KiB threshold. The archive contains no recognized agent files. One PNG was counted as a large file and skipped for text analysis.

Extract the archive to a temporary directory, then run from this project's root:

```sh
node dist/cli.js scan /path/to/nanoid-5.1.5 --large-bytes 8192 --format json
node dist/cli.js scan /path/to/nanoid-5.1.5 --large-bytes 8192 --format html
```

The test outputs show nested Gitignore behavior, a masked synthetic credential finding, malformed agent JSON, and instruction duplicates and conflicts. Regenerate them with `ACG_EXAMPLE_DIR=examples npm test` in a POSIX shell or `$env:ACG_EXAMPLE_DIR = 'examples'; npm test` in PowerShell. Download the HTML files and open them locally.
