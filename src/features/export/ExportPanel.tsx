import { useRef, useState } from 'react';
import { getImages } from '../../db/images';
import { getEssay, listReferences } from '../../db/repo';
import { Button, FileInput, Panel, toast } from '../../ui';
import { useDoc, useWorkspace } from '../../workspace/context';
import { citedIds } from '../references/atoms';
import { useReferences } from '../references/useReferences';
import { download, fileName } from './files';
import { ESSAY_FILES, importEssays } from './importEssay';
import { manuscript, type Manuscript } from './manuscript';
import { PageFormatFields } from './PageFormatFields';
import { print } from './print';
import { writeDocx } from './writeDocx';
import { latexFile } from './writeLatex';
import { writeMarkdown } from './writeMarkdown';
import './export.css';

export function ExportPanel() {
  const { editor, essay } = useWorkspace();
  const cited = citedIds(useDoc());
  const references = useReferences();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const missing = references ? cited.filter((id) => !references.some((r) => r.id === id)).length : 0;

  async function run(write: (manuscript: Manuscript, name: string) => Promise<void> | void) {
    setBusy(true);
    try {
      const { doc } = editor.state;
      // Read again, because a format chosen a moment ago may not be in `essay` yet.
      const latest = (await getEssay(essay.id)) ?? essay;
      await write(manuscript(latest, doc, await listReferences(), await getImages(doc)), fileName(essay.name));
    } catch (error) {
      toast(`The export did not work: ${(error as Error).message}`, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Export">
      <div className="export">
        <p>Outline topics, comments, review marks and unused variants are left out.</p>
        {missing > 0 && (
          <p className="export-warning" role="alert">
            {missing === 1 ? 'One cited source is' : `${missing} cited sources are`} no longer in your references and will read “missing source”.
          </p>
        )}
        <Button icon="download" disabled={busy} onClick={() => run(async (m, name) => download(`${name}.docx`, await writeDocx(m)))}>
          Word (.docx)
        </Button>
        <Button
          icon="download"
          disabled={busy}
          onClick={() => run((m, name) => download(`${name}.md`, new Blob([writeMarkdown(m)], { type: 'text/markdown' })))}
        >
          Markdown (.md)
        </Button>
        <Button
          icon="download"
          disabled={busy}
          onClick={() =>
            run((m, name) => {
              const file = latexFile(m, name);
              download(file.name, file.blob);
            })
          }
        >
          LaTeX (.tex)
        </Button>
        <Button icon="download" disabled={busy} onClick={() => run(print)}>
          Print or save as PDF
        </Button>
        <p className="hint">
          In print, footnotes follow the text as numbered notes. The LaTeX file holds its sources too; with pictures it comes as a .zip that you can upload to Overleaf.
        </p>

        <h3>Page format</h3>
        <p className="hint">For Word, PDF and LaTeX. The text on screen stays as it is.</p>
        <PageFormatFields essay={essay} />
        <p className="hint">Garamond and Calibri need to be installed on your computer. In print, page numbers appear in Chrome, Edge and Brave; other browsers have their own setting for them.</p>

        <h3>Import</h3>
        <p>Open a Markdown, LaTeX or plain-text file as a new essay. With LaTeX, choose its .bib file and pictures at the same time.</p>
        <Button icon="upload" onClick={() => input.current!.click()}>
          Choose files
        </Button>
        <FileInput ref={input} accept={ESSAY_FILES} multiple onFiles={(files) => void importEssays(files, essay.folderId)} />
      </div>
    </Panel>
  );
}
