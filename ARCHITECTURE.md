# Architecture

SPEC.md says what the app does. This file says how the parts fit, and what each builder may rely on.

## Rules that keep parallel work safe

- Edit only files in folders you own (see Ownership). Need a change elsewhere? Report it, do not make it.
- `package.json` is complete. Do not install anything.
- The document is the only source of truth. Never copy sentences, sections or variants into React state or Dexie; derive them from `useDoc()`.
- Change the document only through `ws.apply(state => coreFunction(state, ...))`, or normal editor commands for formatting. Core functions return `null` when nothing can or needs to change.
- CSS: one file per feature, imported by its component. Prefix class names with the feature (`.outline-...`). Use the tokens in `src/styles/tokens.css`; no raw colours. The shared styles load first, so a feature's own class wins over `.button` or `.input`.
- Tests: unit tests next to the code as `*.test.ts`, browser tests as `e2e/<feature>.spec.ts`. `storedDoc(page, change?)` in `e2e/helpers.ts` reads or replaces a stored text.
- Parallel browser runs need their own port: `E2E_PORT=4402 npx playwright test --trace off e2e/outline.spec.ts`. Output and Vite cache are separate per port.

## Layout of `src`

| Folder | Holds |
| --- | --- |
| `core` | Pure functions over the ProseMirror document. No React, no database. |
| `editor` | Tiptap schema, integrity plugin, spotlight, `DocField`, `InlineContent`, `parseDoc`. |
| `db` | Dexie tables, `repo.ts` functions, `Autosave`. |
| `workspace` | The open essay: context, shared actions, top bar, rails. |
| `app` | Routes, library frame, theme, shortcuts dialog. |
| `ui` | Primitives. Import from `../../ui`. |
| `features` | One folder per feature, already mounted. |

## Ownership

| Folder | Mounted as | Export to keep |
| --- | --- | --- |
| `features/home` | library pages, sidebar | `HomePage({ route })`, `FolderTree()` |
| `features/notes-page` | `#/notes` | `NotesPage()` |
| `features/trash` | `#/trash` | `TrashPage()` |
| `features/outline`, `features/reorder`, `features/rewrite` | left panel; the corkboard in the place of the text | `OutlinePanel()`, `Corkboard()`, `ReorderPanel()`, `RewritePanel()` |
| `features/produce` | beside the editor, in every tool | `ProduceTools()`, `produceExtensions` (plugins only, no nodes or marks) |
| `features/goals` | right panel; under the text | `InfoPanel()`, `GoalIndicator()` |
| `features/readability` | right panel; highlights in the text | `ReadabilityPanel()`, `ReadabilityHighlights` (a plugin, loaded by `produceExtensions`) |
| `features/lists` | sidebar; `#/list/<id>` | `SavedLists()`, `ListPage({ id })` |
| `features/images` | inside the text; paste and drop | `ImageView`, `ImageFiles` (a plugin), `chooseImages(editor)`, `storeImage(blob, id?)`, `insertFiles(editor, files, blockId?)`, `picturesInserted()` (waits for pictures still being prepared; the leave guard uses it) |
| `features/fullscreen` | used by `WorkspacePage` | `useFullScreen(getView, on, leave)` |
| `features/settings`, `features/versions`, `features/notes`, `features/export` | right panel | `SettingsPanel()`, `VersionsPanel()`, `NotesPanel()`, `ExportPanel()` |
| `features/comments` | right panel; beside the editor | `CommentsPanel()`, `CommentHighlights()` |
| `features/references` | right panel; `#/references`; inside the text | `ReferencesPanel()`, `ReferencesPage()`, `CitationLabel({ refIds, locator })`, `CitationView`, `FootnoteView` |

Everything outside `features` belongs to the foundation. Home must keep a button named "New essay" that opens the new essay (`e2e/helpers.ts`).

## Workspace context (`src/workspace/context.tsx`)

`useWorkspace()` inside any panel gives:

- `essay`: live record. Its `doc` lags behind; read text from the editor. Change other fields with `updateEssay(essay.id, patch)`, and one goal or setting by its path: `{ 'goal.target': 400 }`.
- `editor`: the Tiptap editor. It does not re-render React, so subscribe with the hooks below or `useEditorState`.
- `left`, `setLeft(tool)`, `right`, `openRight(tool | null, itemId?)`, `rightItemId`: which panels are open, and which note, comment or reference was asked for.
- `apply(op, field?)`: runs a core operation as one undo step; returns whether it did anything. Give typing in a panel field a `field` name of its own, or each letter becomes an undo step and pushes older ones out.
- `activate(sentence)`: puts the cursor in a sentence and scrolls to it, without taking focus from your panel.
- `scrollToBlock(id)`, `reveal(range)` (scroll and flash), `spotlight(range | null)` (dim the rest; clear it on unmount).
- `snapshot(reason, name?)`: stores a Version. `await` it before a destructive step, then act.
- `replaceDoc(json)`: replaces the text as one undo step; for restoring a version. Call `snapshot` first. It touches only what differs (`core/diff.ts`), so undo and cursors in the rest keep working.
- `showText()`: leaves the corkboard. The editor stays mounted behind it, but hidden, so call this before anything that scrolls to the text.
- `full`: full screen, `{ on, set, centred, setCentred }`. Opening a tool ends it. The panels stay mounted behind it, so a panel that changes how the text looks must stop while `full.on` (see `RewritePanel`).
- `flush()`: saves now; resolves to false on failure. `saveState` drives `SaveIndicator`, which is in the top bar and, in full screen, beside the buttons of `ProduceTools`.

Hooks: `useDoc()` re-renders on text changes only. `useActiveSentence()`, and `useActiveItemId()` in `features/reorder`, follow the cursor; the cursor is the one shared idea of "active", so do not keep another. `useCitationStyle()` also works outside an essay.

Shared actions (`src/workspace/actions.ts`): `saveForLater(ws, passage)`, `addNote(ws, passage)`, `toggleReview(ws, sentences)`. A passage is `{ sentences }` or `{ blockIds }`; a section is its topic id plus all item ids. Alt+Shift+L/N/M already call them for the active sentence, except on the corkboard.

Focus: a panel item that goes away must hand the focus on, or a keyboard user starts again at the top of the page. `src/workspace/focus.ts` has `leaveListItem()` (call it before removing the item) and `keepFocus(editor)` (after a change that may have removed the focused element). `RightPanel` takes the focus when it opens, unless the writer is in the text, and gives it back to its rail button.

Shortcuts for tools, new topics and going to the text (Ctrl+Alt+E) are handled in `WorkspacePage`, find and link in `ProduceTools`. The Enter family belongs to Rewrite. A key handler on the window or document must return when `isDialogOpen()`.

## Core

Positions are absolute document positions. A `Sentence` is a snapshot: functions look it up again and return `null` when its text changed, so passing one from the last render is safe.

`sentences.ts`
- `sentenceBlocks(doc)`: every paragraph and heading in order, also inside lists and quotes, each with `sentences`. Topics are left out. A heading is one sentence. Cached per block, so calling it on each change is cheap.
- `Sentence`: `key`, `blockId`, `index`, `from`, `to`, `text`, `content` (Fragment), `rewrite`, `review`. `key` is only stable until the next change.
- `sentenceAt(doc, pos)`, `findRewrite(doc, id)`, `lineage(rewriteId)`: the same for the halves of a sentence that was split.

`rewrites.ts`
- `variantsOf(sentence)`: all variants, with the live text in the selected place. **Never read `sentence.rewrite.variants` directly**: the selected entry there is old text.
- `addVariant(state, s, copy)`, `addWordings(state, s, texts)` for suggestions, `updateVariant(state, s, i, json)`, `selectVariant`, `removeVariant`, `acceptRewrite`, `acceptAllRewrites(state)`, `setReview(state, sentences, on)`.
- A blank variant cannot be selected, and the selected one cannot be made blank (`null`): the document cannot hold an empty sentence. Disable the radio and keep the writer's draft in the field.
- In a sentence that was split, `selectVariant` with a variant from before the split replaces all halves; one written for a half since then replaces that half.
- `separateRewrites(doc, copy)`: use it before inserting stored content whose original may still be in the document.
- `parseInline(schema, json)` turns variant JSON into a Fragment, or `null` when invalid. Use it before showing a variant with `InlineContent`.
- `addCommentMark(state, id, from, to)`, `removeCommentMark(state, id)`, `commentRanges(doc)` (Map of id to ranges; missing means the text was removed).

`moves.ts`
- `moveSentences(state, sentences, target)`: target is `{ blockId, index }` (before that sentence, counted before the move; length appends) or `{ blockId, newParagraph: 'before' | 'after' }`. Order is document order. Emptied paragraphs go, spacing is repaired, headings are refused as source and target.
- `removeSentences`, `insertSentences(state, fragments, target)`.
- `moveBlocks(state, ids, { blockId, side })`, `removeBlocks(state, ids)`, `insertBlocks(state, nodes, target | null)`: top-level blocks. An id inside a list means the whole list.

`outline.ts`: `getSections(doc)` (first section has `topicId: null` when text precedes the first topic), `addTopic`, `renameTopic`, `setTopic(state, id, { color, summary, stage, keywords })`, `sectionWords(section)`, `deleteTopic(state, id, withText)`, `moveSection(state, id, beforeTopicId | null)`, `sectionAt`, `textblocks(node)`, `plainText(node)` (list items with a dot between them), `TOPIC_COLORS`. Whether a section is collapsed is panel state, not document state.

`stats.ts`: `docStats(doc)` (topics, citations and footnotes excluded), `countWords(text)`. `readability.ts`: `readability(doc, target)` (grade and issues, cached per paragraph); its word lists are in `wording.ts`. `links.ts`: `normalizeLink(input)` for link fields, `isSafeUrl(url)`.

`images.ts`: `insertImages(state, imageIds, afterBlockId, stay?)` (the cursor goes to the text below the last picture, or stays where it is with `stay`), `setImageText(state, pos, { caption, alt })`. `compare.ts`: `compareDocs(before, after)` gives rows of same, added and removed words; blocks are matched by id, so moved ones are recognised. New and deleted paragraphs that share few words with the others are left out of the word comparison and shown whole. Added and removed words are counted with `countWords`.

### What the integrity plugin guarantees after every edit

- Every block has a unique `id`. The original keeps it when a copy is pasted.
- Every rewrite id is one unbroken stretch in one block and one unit in `sentences`, even when a variant has several sentences.
- Typing in or right at a rewritten sentence belongs to it; a new sentence typed next to it does not. Typing over it, or deleting and retyping it in place, keeps its variants.
- Splitting keeps the variants on both halves; joining them again gives one. Joining two rewritten sentences keeps both as separate units.

Backspace and Delete never join a topic with the text below it (`OutlineTopic` in `editor/nodes.ts`): a topic holds plain text only and is not exported. They also do nothing where they would take away a topic with a summary, status or keywords. Shift+Delete, and Ctrl+K on a Mac, are bound to the same commands, because the browser would delete by itself. Enter inside a title starts a new topic with the same colour and no other details.

Deleting a rewritten sentence and moving on does delete its variants; undo brings them back.

## Editor pieces to reuse

- `<DocField label doc onChange inline? onKeyDown? />`: rich text for note bodies, and with `inline` for one variant (`doc.content[0].content ?? []` is the variant JSON). `onChange` fires on each edit; writing every one to Dexie is fine. Give it a `key` per record.
- `<InlineContent content={sentence.content} />`: read-only sentence with formatting and citations.
- `parseDoc(json)`: required for any document from outside (import, backup, versions). Throws when invalid, drops unsafe links, repairs ids, drops comment and rewrite marks with damaged data and empties damaged variants. `emptyDoc()` for a new one.

Marks in the DOM: `[data-comment=id]`, `[data-review]`, `[data-rewrite]`, blocks have `[data-id]`, topics `[data-topic][data-color]`. Comment marks have no style yet: a mark can outlive its record or come from another essay by paste, so `CommentHighlights` decides what shows.

## Data

Use `db/repo.ts` for writes and `useLiveQuery` for reads; it also updates across tabs. `saveEssayDoc` is only for `Autosave`. A comment record's id is its mark's id. Backup and import may use `db` tables directly inside one transaction; when replacing an essay's `doc`, raise `revision` so open tabs notice. A backup is written as a Blob with one row per line. `readBackup(file)` reads a file that is too long for one string line by line, so keep that layout.

Autosave: 600 ms after the last change, on tab hide, and before any route change. A route change waits for the save; if it fails the writer is asked. On tab hide, and when a save fails, a copy also goes to `localStorage`, under a key of this tab (`draftPrefix` in `db/db.ts`). Once the page is left, that copy takes the place of further tries. Copies of essays that are gone are removed. When the essay opens again the newest one is picked up, and any others become Versions. Saves carry the revision they started from. If another tab saved first, this tab's text becomes a Version, the stored text is loaded and the writer is told. When storage is full (`isStorageFull(error)`, which looks inside Dexie's own errors), the save indicator offers to delete unused pictures; the open text then counts in place of the stored one, unless another tab has saved since.

Pictures: the text holds only an `imageId`; the picture is in the `images` table and never changes. `getImages(doc)` reads those of a text. An import returns its pictures by that id: `importEssay` stores those the text uses and counts the others as not read. A picture that no essay, note, version or unsaved copy holds is deleted at a page load at least a day after a page load first found it unused (the times are in `localStorage`; saving a text with it starts the day again), so one that was cut can still be pasted. Deleting an essay for good deletes the pictures only it and its versions used, at once. `usedImages` and `unusedImages` in `db/images.ts` are the one search for this.

Notes: write with `saveNote(id, patch)` and read with `useNotes()`. An edit that could not be stored stays in memory, shows up in `useNotes()` and in the save indicator, and is tried again; closing the tab asks first.

## UI primitives (`src/ui`)

- `Button` (`variant`: plain, primary, quiet, danger; `icon`), `IconButton` (`icon`, `label`, `pressed?`, `shortcut?`).
- `Menu` (`label`, `items`, `icon?` or `children`): items have `onSelect`, `icon?`, `danger?`, `disabled?`, `checked?`; `'separator'` draws a line.
- `Dialog` (`title`, `onClose`, `footer?`, `wide?`): render it only while open. It focuses its first field, or else the first button of the footer, so do not use `autoFocus` in it. `isDialogOpen()` also counts the footnote field.
- `confirm({ title, body, confirmLabel, danger })` resolves to a boolean. `choose({ ..., otherLabel })` resolves to `'confirm'`, `'other'` or `null`.
- `toast(message, { tone: 'error', action })`. Errors stay until dismissed. Unhandled rejections show one too.
- `Panel` (`title`, `actions?`): frame for every tool panel.
- `Icon` (`name`, `size?`, `filled?`). Tooltip: put `data-tip="..."` on any element.
- `FileInput` (`ref`, `accept`, `multiple?`, `onFiles`): a hidden file field that a button or menu item clicks.
- `useDraft(stored, save)`: props for a text field that saves while typing and follows other tabs once it is left.
- `ui/format.ts`: `plural(3, 'word')`, `shorten(text)`, `day(time)`, `dateTime(time)`.
- Classes: `.input`, `.field`, `.empty` (nothing here), `.hint` (small explanation), `.page-head`, `.visually-hidden`. Lists: `.card` for a note or comment (`aria-current` or `.is-current` gives the one in use a blue edge), `.rows` for ruled rows, `.switch` for views of one list.
- `data-color="blue"` on an element makes `var(--topic)` available in it. The setting Show section colours turns all of them slate at once, through `data-plain-topics` on the workspace.

Colour meaning: blue is active, selected or rewritten; red is review, needs work or danger; green is good work.
