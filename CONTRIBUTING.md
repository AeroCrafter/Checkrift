# Contributing to Checkrift

A good bug report is often two tiny, synthetic job exports and the comparison you expected. Include your browser or Node.js version and the command or action that reproduced it. Please keep private logs, credentials, personal information, repository URLs and real workflow exports out of issues and test fixtures.

## Local checks

Use Node.js 20 or newer. There are no dependencies to install.

```sh
node --test
node cli.cjs --demo --step "Run tests"
node scripts/bundle.cjs
```

For a browser change, open both `docs/index.html` and `dist/checkrift.html`. Check the two examples, narrow screens, keyboard controls, the language switch, a malformed import and a Markdown export. Keep the browser path offline and use text nodes for imported strings.

## Pull requests

Keep changes focused. Add a regression test for changes to matching rules. State what changed, why and how you checked it. Include relevant assumptions, especially when an export lacks job or runner metadata. If you used an AI tool, mention its role and review the result yourself.

The browser and CLI share `docs/checkrift.js`. The release HTML is generated from `docs/` and stays out of Git. The examples are synthetic. The initial implementation, examples, tests and documentation were built with Codex assistance.

To refresh the link preview, open `scripts/share.html` in a browser at 1200 × 630 CSS pixels and device scale 1. Capture the viewport as `docs/preview.png`. The card reads the same synthetic packaging example as the app. Use `#zh` to view it in Chinese.

[MIT license](LICENSE)
