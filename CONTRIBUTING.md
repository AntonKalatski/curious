# Contributing to Curious

Issues, bug reports, translations, and pull requests are welcome.

## Development setup

Curious itself has zero runtime dependencies. Dev tools (ESLint) are only needed for style checks:

```bash
npm ci
npm run lint
npm test
```

## Code style

Please follow [docs/code-style.md](docs/code-style.md) (Allman braces, 4-space indentation, single quotes, named constants, short conditions). Run `npm run lint` before opening a pull request — GitHub Actions checks both lint and smoke tests on Linux, macOS, and Windows.

## Reporting issues

When opening an issue, please include:

- Your OS (Windows / macOS / Linux) and Node.js version (`node -v`)
- Which AI coding tool you use (Claude Code, Codex, Google Antigravity, Gemini CLI, etc.)
- Steps to reproduce or a screenshot if it is a viewer layout bug
