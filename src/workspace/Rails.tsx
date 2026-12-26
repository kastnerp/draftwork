import { useEffect, useRef, useState, type ComponentType, type KeyboardEvent, type PointerEvent } from 'react';
import { CommentsPanel } from '../features/comments/CommentsPanel';
import { ExportPanel } from '../features/export/ExportPanel';
import { InfoPanel } from '../features/goals/InfoPanel';
import { NotesPanel } from '../features/notes/NotesPanel';
import { OutlinePanel } from '../features/outline/OutlinePanel';
import { ReadabilityPanel } from '../features/readability/ReadabilityPanel';
import { ReferencesPanel } from '../features/references/ReferencesPanel';
import { ReorderPanel } from '../features/reorder/ReorderPanel';
import { RewritePanel } from '../features/rewrite/RewritePanel';
import { SettingsPanel } from '../features/settings/SettingsPanel';
import { VersionsPanel } from '../features/versions/VersionsPanel';
import { Button, IconButton, type IconName } from '../ui';
import { useWorkspace, type LeftTool, type RightTool } from './context';
import { keepFocus } from './focus';

const LEFT: { tool: LeftTool; label: string; key: string; Panel?: ComponentType }[] = [
  { tool: 'outline', label: 'Outline', key: 'L', Panel: OutlinePanel },
  { tool: 'produce', label: 'Produce', key: 'P' },
  { tool: 'rewrite', label: 'Rewrite', key: 'W', Panel: RewritePanel },
  { tool: 'reorder', label: 'Reorder', key: 'R', Panel: ReorderPanel },
];

const RIGHT: { tool: RightTool; label: string; icon: IconName; Panel: ComponentType }[] = [
  { tool: 'info', label: 'Info and goals', icon: 'target', Panel: InfoPanel },
  { tool: 'readability', label: 'Readability', icon: 'glasses', Panel: ReadabilityPanel },
  { tool: 'notes', label: 'Notes', icon: 'note', Panel: NotesPanel },
  { tool: 'comments', label: 'Comments', icon: 'comment', Panel: CommentsPanel },
  { tool: 'references', label: 'References', icon: 'book', Panel: ReferencesPanel },
  { tool: 'versions', label: 'Versions', icon: 'versions', Panel: VersionsPanel },
  { tool: 'export', label: 'Export', icon: 'download', Panel: ExportPanel },
  { tool: 'settings', label: 'Settings', icon: 'settings', Panel: SettingsPanel },
];

export function LeftRail() {
  const { left, setLeft } = useWorkspace();
  return (
    <nav className="rail rail-left" aria-label="Writing steps">
      {LEFT.map(({ tool, label, key }) => (
        <button
          key={tool}
          type="button"
          className="tab"
          aria-current={left === tool || (left === 'board' && tool === 'outline') ? 'step' : undefined}
          data-tip={`Ctrl+Alt+${key}`}
          onClick={() => setLeft(tool)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}

export function RightRail() {
  const { right, openRight } = useWorkspace();
  return (
    <nav className="rail rail-right" aria-label="Essay tools">
      {RIGHT.map(({ tool, label, icon }) => (
        <IconButton key={tool} data-tool={tool} icon={icon} label={label} pressed={right === tool} onClick={() => openRight(right === tool ? null : tool)} />
      ))}
    </nav>
  );
}

const WIDTH_KEY = 'draftwork:panel-width';
const [MIN, MAX, DEFAULT] = [260, 640, 360];
const clamp = (width: number) => Math.min(MAX, Math.max(MIN, Math.round(width)));

export function ToolPanel() {
  const { left, editor } = useWorkspace();
  const [width, setWidth] = useState(() => clamp(Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT));
  const drag = useRef<{ x: number; width: number } | null>(null);
  const Panel = LEFT.find((t) => t.tool === left)?.Panel;

  useEffect(() => localStorage.setItem(WIDTH_KEY, String(width)), [width]);
  useEffect(() => keepFocus(editor), [editor, left]);
  if (!Panel) return null;

  /** The window may leave less room than the width that was chosen. */
  const shown = (event: KeyboardEvent | PointerEvent) => event.currentTarget.parentElement!.offsetWidth;

  function onKeyDown(event: KeyboardEvent) {
    const next = { ArrowLeft: shown(event) - 20, ArrowRight: shown(event) + 20, Home: MIN, End: MAX }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setWidth(clamp(next));
  }

  return (
    <div className="tool-panel" style={{ width }}>
      <Button className="skip-link" onClick={() => editor.view.focus()}>
        Skip to the text
      </Button>
      <Panel />
      <div
        className="resizer"
        role="separator"
        aria-label="Resize panel"
        aria-orientation="vertical"
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={width}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onDoubleClick={() => setWidth(DEFAULT)}
        onPointerDown={(e: PointerEvent) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, width: shown(e) };
        }}
        onPointerMove={(e) => drag.current && setWidth(clamp(drag.current.width + e.clientX - drag.current.x))}
        onLostPointerCapture={() => (drag.current = null)}
      />
    </div>
  );
}

export function RightPanel() {
  const { right, openRight, editor } = useWorkspace();
  const root = useRef<HTMLElement>(null);
  const { Panel, label } = RIGHT.find((t) => t.tool === right) ?? {};

  useEffect(() => {
    // Unless the writer is in the text, or the panel has chosen a field itself.
    if (!editor.isFocused && !root.current?.contains(document.activeElement)) root.current?.focus();
  }, [editor, right]);

  if (!Panel) return null;
  function close() {
    openRight(null);
    document.querySelector<HTMLElement>(`.rail-right [data-tool="${right}"]`)?.focus();
  }
  return (
    <aside ref={root} className="right-panel" tabIndex={-1} aria-label={label} onKeyDown={(e) => e.key === 'Escape' && close()}>
      <Panel />
      <IconButton className="right-close" icon="close" label="Close panel" onClick={close} />
    </aside>
  );
}
