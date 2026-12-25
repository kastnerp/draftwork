import { useRef, useState } from 'react';
import { listReferences } from '../../db/repo';
import { Button, FileInput, Panel, toast } from '../../ui';
import { useDoc, useWorkspace } from '../../workspace/context';
import { citedIds } from '../references/atoms';
import { useReferences } from '../references/useReferences';
import { download, fileName } from './files';
import { ESSAY_FILES, importEssay } from './importEssay';
import { manuscript, type Manuscript } from './manuscript';
import { print } from './print';
import { writeDocx } from './writeDocx';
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
      await write(manuscript(essay, editor.state.doc, await listReferences()), fileName(essay.name));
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
        <Button icon="download" disabled={busy} onClick={() => run(print)}>
          Print or save as PDF
        </Button>
        <p className="hint">In print, footnotes follow the text as numbered notes. Word keeps them at the foot of each page.</p>

        <h3>Import</h3>
        <p>Open a Markdown or plain-text file as a new essay.</p>
        <Button icon="upload" onClick={() => input.current!.click()}>
          Choose a file
        </Button>
        <FileInput ref={input} accept={ESSAY_FILES} onFile={(file) => void importEssay(file, essay.folderId)} />
      </div>
    </Panel>
  );
}
