# Draftwork: spec

A structured writing app: plan an outline, draft without editing, rewrite sentence by sentence, then reorder.
Original code, name ("Draftwork") and styling. No code, logos, copy or media from essay.app.

## Scope of v1
Local-first web app. All data lives in the browser (IndexedDB). No accounts, server or network calls.

Out of scope: sign-in, sync, link sharing, billing, classroom, Zotero, online source search, thesaurus, topic suggestions, native mobile apps.

## Stack
Vite, React, TypeScript (strict), Tiptap/ProseMirror, Dexie + dexie-react-hooks, dnd-kit, docx. Plain CSS with custom properties.
Vitest for core logic, Playwright for flows. Hash routing, no router library. No other runtime dependencies without a reason.

## Data (Dexie tables)
- Essay: id, name, folderId|null, status (not_started | in_progress | complete), starred, keywords[]?, format {font, size, spacing, titlePage, byline, pageNumbers}? (parts that are missing have their default), trashedAt|null, createdAt, updatedAt, doc (ProseMirror JSON), wordCount, goal {target, display: both|progress|count|hidden}, settings {copySelected, warnDiscard, outlineColors}, citationStyle (apa | mla | chicago)
- Folder: id, name, parentId|null, color, createdAt
- Note: id, title, body (ProseMirror JSON), tags[], links [{essayId, anchorId?, quote?}], pinned, kind (note | saved), createdAt, updatedAt
- Version: id, essayId, name|null, reason, doc, createdAt
- Comment: id, essayId, kind (comment | needs_work | good_work), category, body, quote, resolvedAt|null, createdAt
- Reference: id, type (book | article | website), title, authors[{given, family}], year, container, publisher, volume, issue, pages, doi, url, accessed, tags[]
- Image: id, src (data URL), width, height. The text refers to it by id, so versions and copies share one picture.
- SavedList: id, name, scope (essays, sections or both), stages[], keywords[], createdAt

## Document model
The ProseMirror document is the single source of truth. Every tool panel is a view of it and edits it through transactions, so undo covers everything.
- Every block has a stable unique `id` attribute. Splitting or pasting must never leave two blocks with the same id.
- Blocks: paragraph, heading 1-3, bullet/ordered/check list, blockquote, image {imageId, caption, alt}, outlineTopic.
- outlineTopic is planning scaffolding: it starts a section, is excluded from word count and from every export. It carries the section's colour, summary, status (to do | draft | done) and keywords.
- Inline atoms: citation {refIds[], locator}, footnote {text}.
- Marks: bold, italic, underline, link, `comment` {id}, `review`, `rewrite` {id, variants: inline JSON[], selected}.
- The text in the document IS the selected variant. If it is edited directly in the editor, the selected variant follows it.
- Sentences are derived with Intl.Segmenter plus merging for abbreviations (Dr., e.g., et al., initials), decimals and quotes. They keep marks and inline atoms.

## Workspace layout
Top bar: home, folder / essay name (editable), saved indicator, export, menu.
Left rail: Outline, Produce, Rewrite, Reorder. The tool panel sits left of the editor and is resizable; Produce hides it.
Right rail: Info/goals, Readability, Notes, Comments, References, Versions, Export, Settings. One panel at a time.

### Outline
Sections come from outlineTopic blocks. Create topic, rename, delete, expand/collapse one or all, colour per section. Drag sections, drag paragraphs within and between sections. A selected item can be saved for later or get a note. Clicking an item scrolls the editor to it.
Three views: Topics (titles and paragraphs), Details (also the status, word count, keywords and summary of each section, which open in a form) and Corkboard.
The corkboard takes the place of the text: one card per section with its title, summary, status, keywords and word count, all edited on the card. Dragging a card, or its Move to command, moves the section. "Open in the text" goes back.

### Produce
Distraction-free editor. Slash menu for block type, bubble toolbar for formatting, find and replace, word-goal indicator.
Full screen, from any step: only the text is left, on the whole screen where the browser allows it. A button there keeps the line being typed in the middle, and the choice is remembered. Esc, the button, the shortcut or opening a tool ends it. If a save fails, "Not saved" and "Try again" appear beside the buttons. A click into commented text opens nothing there, and Rewrite does not dim the text.

### Pictures
Added from the slash menu, by pasting or by dropping files. Each has a caption and a description for people who cannot see it. Pictures are made smaller than 2000 pixels before they are stored, in this browser. Pictures in use are part of backups and of every export. The writer can go on while pictures are prepared: the cursor stays, and leaving the essay waits for them. Exports leave out spaces and line breaks at the ends of captions and descriptions.

### Rewrite
All sentences grouped by paragraph. Click a sentence to open it; the editor dims everything except that sentence.
- "+" or Enter adds a variant (a copy or blank, per the copySelected setting). Choosing a variant's radio swaps it into the document at once.
- A badge shows how many variants a sentence has. Filters: rewritten, marked for review.
- On a Mac, Suggest adds three wordings from the language model that comes with macOS as new variants. The chosen text does not change. Citations and footnotes of the sentence are kept, bold and other styles are not. It needs the helper in `helper/reword.swift`, which answers only Draftwork's own pages and sends nothing off the Mac. The browser is asked to reach it only when Suggest is pressed.
- Accept keeps the selected variant and drops the others. Accept all first saves a Version automatically.
- Toolbar: save for later, add note, mark for review, accept, view in Reorder, delete.
- Clicking a sentence in the editor activates it in the panel, and the reverse.

### Reorder
Sentence view: each paragraph is a card of sentences. Drag within a paragraph, to another paragraph, or between cards to make a new paragraph. Paragraph view: drag whole blocks.
Cmd/Ctrl-click and Shift-click multi-select; Esc clears the selection or cancels a drag. An emptied paragraph is removed. Spacing between sentences stays correct after every move. Variants, comments and review marks travel with the sentence.

### Readability
A toggle highlights the text by kind: very hard sentences, hard sentences, weak wording (adverbs, passive voice, qualifiers) and wording with a simpler alternative. Off until the writer turns it on, and each kind can be hidden. The choice is kept per browser, not per essay.
The panel shows the grade (Automated Readability Index) against a chosen target, counts per kind, and the suggestions for the active sentence: use the simpler wording, or open the sentence in Rewrite. Previous and Next go through the sentences. All checks run in the browser, for English only. Highlights are never part of the document.

### Notes and save for later
Notes linked to this essay, or all notes. Tags, pin, delete with confirmation. A note can link to a paragraph or sentence and show its quote. Save for later removes the passage from the document and stores it as a `saved` note; it can be inserted back.

### Comments
Select text, pick a category (General, Ideas, Organization, Voice, Word choice, Sentence fluency, Spelling and grammar), then comment, or mark "needs work" / "good work". Filter by kind, category and resolved. Resolve, reopen, delete. If the quoted text is gone the comment stays listed, labelled "removed".

### Versions
Save a named version, automatic versions before destructive actions, preview, restore. Restoring first saves the current state.
Compare a version with the text now: added and removed words are marked, moved paragraphs are labelled, and longer unchanged stretches are folded. Changes to summaries, keywords, styles, statuses and colours are not shown.

### References
Library with add, edit, delete, tags, search and BibTeX paste import. Insert a citation with a page locator. Bibliography in APA 7, MLA 9 and Chicago author-date, with the correct in-text form for each.

### Export and import
Export DOCX, Markdown, LaTeX, and PDF through the browser's print view, with footnotes, pictures and bibliography. Full backup export and import as one JSON file.
- Page format per essay, for Word, PDF and LaTeX: font, size, line spacing, title page with lines under the title, page numbers.
- LaTeX is written with BibLaTeX citations and the sources inside the file; with pictures it is a .zip with an images folder. The file asks for LuaLaTeX when the text has signs that pdfLaTeX cannot print.
- Import Markdown, LaTeX or plain text. The .bib file and pictures of a LaTeX file are chosen together with it; only the sources it cites join the library, also those cited only in a footnote or by author and year. Formulas, numbers with units (siunitx) and program code stay as LaTeX, tables become lines of text with their pictures behind the row, and a message names what was not found.
- Pictures held inside a Markdown file come in wherever they stand, and the text around one is split into blocks of its own. An italic line right below a picture, after a hard line break, becomes its caption. A message counts pictures that have no place, for example in a footnote. In code their addresses stay as text.
- When a backup's text replaces an essay, keywords and page format set here stay if the backup has none.

## Home
Recent, Starred, All, folders (nested), saved lists, Notes, References, Trash. Search across names, keywords and text. Status, star, rename, move to folder, trash.
A saved list looks for essays, sections or both with chosen statuses and keywords, for example everything that is still to do or a draft. It is always up to date.
Trash keeps items until the user deletes them; permanent delete asks first and also deletes the pictures only that essay used. Deleting a folder offers to keep its essays or trash them.
The library menu shows the version at the bottom, as a link to its release notes on GitHub.

## Shortcuts
Ctrl+Alt+L / P / W / R open Outline / Produce / Rewrite / Reorder. Ctrl+Alt+F full screen. Cmd/Ctrl+Alt+O new outline topic. In Rewrite: Enter new variant, Alt+Enter choose, Cmd/Ctrl+Enter next sentence, Cmd/Ctrl+Shift+Enter previous. Alt+Shift+L save for later, Alt+Shift+N add note, Alt+Shift+M mark for review; these three do nothing while the corkboard is open. Shown in a help dialog.

## Non-negotiables
- No data loss: debounced autosave, flushed on tab hide and on leaving the essay; a failed save is shown, never swallowed, and the browser keeps a copy for the next visit; a full storage is named, and unused pictures can be removed to make room. Two tabs on one essay must not silently overwrite each other.
- Imported and pasted content goes through the schema; never inject raw HTML. Links allow http, https and mailto only.
- Keyboard-operable tools and drag alternatives, visible focus, labelled controls, dark and light themes, usable at 1280px wide and readable on a phone.
