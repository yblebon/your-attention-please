# France 2027 Candidates

> A static web page listing candidates for the 2027 French presidential election, with customizable tabbed sections.

## Overview

This project is a static website, served from the `docs/` directory (suitable for GitHub Pages), that presents candidates for the 2027 French presidential election as cards. Additional tabs group candidates into user-defined sections, configured through a simple JSON file. A pre-commit hook automatically bumps the page version and last-updated date on every commit.

No feature files were provided, so this documentation is inferred from the source tree.

## Features

- Static candidate page (`docs/index.html`) with a companion page (`docs/france-2027-candidates.html`).
- Custom sections defined in `docs/sections.json`; each section becomes an extra tab.
- Candidate matching by name as shown on the cards, ignoring case and accents.
- Unknown candidate names in a section are reported in the browser console.
- Automatic patch-version bump and last-updated date on every commit via a Git pre-commit hook.
- Version and date stored in `docs/version.json` and written into a `<!--version-->...<!--/version-->` marker in `docs/index.html`.

## Getting Started

### Prerequisites

- Git
- Node.js (for the version bump script; uses only built-in modules)
- Any static file server or a modern web browser

### Installation

```bash
git clone <your-repo-url>
cd <your-repo-directory>

# Enable the version-bump hook (once per clone)
git config core.hooksPath .githooks
```

### Running

The site is static. Open `docs/index.html` directly in a browser, or serve the `docs/` folder:

```bash
npx serve docs
# or
python3 -m http.server --directory docs 8000
```

To bump the version manually:

```bash
node scripts/bump-version.js
```

## Usage

### Add a custom section

Edit `docs/sections.json`. Each entry becomes a tab:

```json
{
  "sections": [
    {
      "id": "former-pms",
      "label": "Former Prime Ministers",
      "note": "Have previously headed the French government",
      "candidates": ["Édouard Philippe", "Gabriel Attal"]
    }
  ]
}
```

Candidate names must match the names on the cards; case and accents are ignored. Unknown names are reported in the browser console.

### Automatic version bump on commit

Once the hook is enabled, every commit runs the bump script:

```bash
git commit -m "Update candidates"
# version bumped to 1.0.9 (YYYY-MM-DD)
```

The hook stages `docs/version.json` and `docs/index.html` automatically.

### Version file

`docs/version.json` holds the current version and date:

```json
{
  "version": "1.0.8",
  "updated": "2026-11-26"
}
```

## Architecture

The project has three parts. The `docs/` folder contains the published site: `index.html` and `france-2027-candidates.html` are the pages, `sections.json` defines the extra tabs, and `version.json` stores version metadata. The `scripts/bump-version.js` Node script increments the patch version, sets today's date, and rewrites the version marker in `docs/index.html`. The `.githooks/pre-commit` hook invokes this script and stages the changed files.

## License

_MIT (or your preferred license)_
