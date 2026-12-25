# Draftwork

A writing app for essays, in four passes: plan an outline, draft without stopping to edit, rewrite sentence by sentence, then put sentences and paragraphs in order. It also has a corkboard, saved lists, pictures, notes, comments, versions that can be compared word by word, full-screen writing, a reference library with citations (APA 7, MLA 9, Chicago author-date), export to Word, Markdown, LaTeX and PDF, and import from Markdown and LaTeX.

It runs entirely in the browser. There is no account and no server, and it never contacts another site. Suggested wordings are optional and come from a helper on your own Mac.

## Run it

Needs Node 22.12 or later.

```bash
npm install
npm run dev        # development server
npm run build      # type check and production build into dist/
npx vite preview   # serves the build
```

Checks:

```bash
npm run typecheck
npm test           # unit tests
npm run e2e        # browser tests; needs Google Chrome
```

The browser tests start their own server on port 4317. Set `E2E_PORT` to use another one.

## Suggested wordings on a Mac

The Suggest button in Rewrite asks the language model that comes with macOS for three other wordings. A web page cannot reach that model itself, so a small helper has to run on the same Mac:

```bash
npm run reword     # keep it running; Ctrl+C stops it
```

It works with the hosted page and with a local one. The sentence never leaves the Mac. It needs Apple silicon, macOS 26 or later with Apple Intelligence turned on, and the Xcode Command Line Tools (`xcode-select --install`). The browser may ask once whether the page can reach apps on this device. Read each suggestion before choosing it: the model can change the meaning.

If you host Draftwork at another address, add it to `pages` in `helper/reword.swift`.

## Where your work is stored

Everything is in this browser's IndexedDB, in the database `draftwork`. The theme and panel width, and text that was not saved yet when a tab closed, are in `localStorage`.

- Another browser, another profile or another address (also another port) has its own separate library.
- Clearing the site data deletes the essays. Use Export a full backup in the library menu now and then, and Import a backup to bring it back or move it.
- The trash keeps essays until you delete them there.
- Pictures are stored with the essays, so they use up browser storage and make backup files larger.

## Hosting

Live at https://patrickkastner.me/draftwork/. Every push to `main` runs the unit tests and the build, then publishes `dist/` to GitHub Pages (`.github/workflows/deploy.yml`).

The app itself contacts no other site, but the domain runs through Cloudflare, which adds its own visitor analytics script to the hosted page.

The site holds no essays. Each visitor's work stays in their own browser, so the hosted version and a local one have separate libraries. The app needs `https` or `localhost`.

## Versions

The number in `package.json` follows [semantic versioning](https://semver.org) and is shown at the bottom of the library menu. For an app that means:

- **major**: older backups or stored essays can no longer be read, or a feature is taken away
- **minor**: something new
- **patch**: only fixes

Raise it in the pull request with `npm version minor --no-git-tag-version` (or `major`, `patch`). Once that is on `main` and published, the workflow makes the tag and a GitHub release with notes. A push without a new number makes no release.

## Not included

Sign-in, sync between devices, sharing links, billing, classrooms, Zotero, online source search, a thesaurus, topic suggestions and native mobile apps.

## More

[SPEC.md](SPEC.md) says what the app does. [ARCHITECTURE.md](ARCHITECTURE.md) says how the code fits together.
