# Contributing

Use Node.js 22 or later. Run `npm ci --ignore-scripts`, then `npm test`. The suite exercises the CLI in temporary directories. Use generated credentials and placeholder paths in tests. Add a regression test when a change affects scanning, output escaping, or exit codes.

Keep the CLI offline and read-only. Call out changes to the JSON schema, output limits, or ignore semantics in pull requests. Include reproducible commands and list the platforms you tested.

The project uses [Semantic Versioning](https://semver.org/). Update the changelog when behavior changes. For a release, run the full test suite, dependency audit and `npm pack --dry-run`. Verify the tarball installs in an empty project before publishing.
