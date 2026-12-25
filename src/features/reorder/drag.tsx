import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Active,
  type Announcements,
  type CollisionDetection,
  type DroppableContainer,
  type KeyboardCoordinateGetter,
  type Modifier,
  type Over,
} from '@dnd-kit/core';
import type { EditorState } from '@tiptap/pm/state';
import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useWorkspace, type Workspace } from '../../workspace/context';
import { Button, Dialog, Icon, isDialogOpen, toast } from '../../ui';
import { moveOp, type Moving, type Place } from './places';
import type { Selection } from './selection';
import './reorder.css';

const movingOf = (active: Active) => active.data.current as Moving;
const placeOf = (over: Over | DroppableContainer) => over.data.current as Place;

/** On the corkboard, the end of a row and the start of the next are one place, shown twice. */
export const EDGE = ':edge';

/** The places that take what is being dragged, in reading order. */
const openPlaces = (active: Active, containers: DroppableContainer[], rects: Parameters<CollisionDetection>[0]['droppableRects']) =>
  containers
    .filter((c) => placeOf(c).kind === movingOf(active).kind && rects.has(c.id))
    .map((c) => ({ id: String(c.id), place: placeOf(c), rect: rects.get(c.id)! }))
    .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);

const nearestPlace: CollisionDetection = ({ active, droppableContainers, droppableRects, pointerCoordinates, collisionRect }) => {
  const { x, y } = pointerCoordinates ?? { x: collisionRect.left, y: collisionRect.top };
  const gap = (at: number, from: number, to: number) => Math.max(from - at, 0, at - to);
  const [nearest] = openPlaces(active, droppableContainers, droppableRects)
    // In a list a place is a flat line, and how far left or right the pointer is says nothing.
    .map(({ id, rect }) => ({ id, far: Math.hypot(rect.height && gap(x, rect.left, rect.right), gap(y, rect.top, rect.bottom)) }))
    .sort((a, b) => a.far - b.far);
  return nearest ? [{ id: nearest.id }] : [];
};

/** Arrow keys go from place to place, past those where nothing would change. */
const nextPlace =
  (editor: { state: EditorState }): KeyboardCoordinateGetter =>
  (event, { currentCoordinates, context: { active, over, droppableContainers, droppableRects } }) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.code];
    if (!step || !active) return;
    event.preventDefault();
    const places = openPlaces(active, droppableContainers.getEnabled(), droppableRects).filter((p) => !p.id.endsWith(EDGE));
    let i = places.findIndex((p) => p.id === String(over?.id).replace(EDGE, '')) + step;
    while (places[i] && !moveOp(movingOf(active), places[i].place)(editor.state)) i += step;
    if (!places[i]) return;
    const { rect } = places[i];
    return { x: rect.height ? rect.left : currentCoordinates.x, y: rect.top };
  };

const announcements: Announcements = {
  onDragStart: ({ active }) => `Picked up ${movingOf(active).label}.`,
  onDragOver: ({ over }) => (over ? `${placeOf(over).label}.` : undefined),
  onDragEnd: ({ active, over }) => `Dropped ${movingOf(active).label}. ${over ? `${placeOf(over).label}.` : ''}`,
  onDragCancel: ({ active }) => `Cancelled. ${movingOf(active).label} stays where it was.`,
};

/** The label follows the pointer, wherever in the row it was picked up. */
const atPointer: Modifier = ({ activatorEvent, activeNodeRect, transform }) =>
  activatorEvent instanceof PointerEvent && activeNodeRect
    ? { ...transform, x: transform.x + activatorEvent.clientX - activeNodeRect.left, y: transform.y + activatorEvent.clientY - activeNodeRect.top }
    : transform;

const HOW_TO_DRAG =
  'Press Space to pick this up, the arrow keys to choose a place, Space to drop it and Escape to cancel. The Move to command does the same without dragging.';

/** Rows are new elements after a move or undo, so focus would be lost, and the next key press with it. */
export function focusActiveRow(): void {
  const area = document.querySelector<HTMLElement>('.reorder-area');
  (area?.querySelector<HTMLElement>('[data-active] .reorder-handle') ?? area)?.focus();
}

/** Every core move leaves the cursor in what was moved, which makes it the active row. */
function move(ws: Workspace, moving: Moving, place: Place): boolean {
  if (!flushSync(() => ws.apply(moveOp(moving, place)))) return false;
  ws.scrollToBlock(ws.editor.state.selection.$head.parent.attrs.id);
  focusActiveRow();
  return true;
}

/** Drag and drop for one panel. Wrap the whole panel, so Esc and undo work from its buttons too. */
export function DragArea({ selection, children }: { selection: Selection; children: ReactNode }) {
  const ws = useWorkspace();
  const { editor } = ws;
  const [moving, setMoving] = useState<Moving | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: nextPlace(editor), scrollBehavior: 'auto' }),
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // An Esc that cancels a drag, or closes a menu or dialog, keeps the selection.
      if (event.key !== 'Escape' || moving || isDialogOpen() || (event.target as Element).closest('.menu, input, textarea')) return;
      selection.clear();
    }
    // On the document, because Safari does not focus a button that is clicked. Captured, to run before dnd-kit ends a drag.
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [moving, selection]);

  function onKeyDown(event: ReactKeyboardEvent) {
    const row = (event.target as Element).closest('.reorder-pick');
    if (row && event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      // Browsers click a button for Ctrl+Space, but not for this.
      event.preventDefault();
      row.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
      return;
    }
    const undo = (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'z';
    if (!undo || moving || (event.target as Element).matches('input, textarea')) return;
    event.preventDefault();
    flushSync(() => (event.shiftKey ? editor.commands.redo() : editor.commands.undo()));
    if (document.activeElement === document.body) focusActiveRow();
  }

  return (
    <div className="reorder-area" tabIndex={-1} data-dragging={moving ? '' : undefined} onKeyDown={onKeyDown}>
      <DndContext
        sensors={sensors}
        collisionDetection={nearestPlace}
        autoScroll={{ threshold: { x: 0, y: 0.15 } }}
        accessibility={{ announcements, screenReaderInstructions: { draggable: HOW_TO_DRAG }, restoreFocus: false }}
        onDragStart={({ active }) => {
          selection.grab(String(active.id));
          setMoving(movingOf(active));
        }}
        onDragCancel={() => setMoving(null)}
        onDragEnd={({ active, over }) => {
          setMoving(null);
          if (over) move(ws, movingOf(active), placeOf(over));
        }}
      >
        {children}
        <DragOverlay dropAnimation={null} modifiers={[atPointer]}>
          {/* The outer element is the one that is measured, so the label can stand beside it. */}
          {moving && (
            <div>
              <div className="reorder-ghost">{moving.label}</div>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

interface DragRowProps {
  id: string;
  moving: Moving;
  /** Holds the cursor. */
  active: boolean;
  selected?: boolean;
  children: ReactNode;
}

/** A row that a pointer drags from anywhere, and the keyboard from its handle. */
export function DragRow({ id, moving, active, selected, children }: DragRowProps) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging } = useDraggable({ id, data: moving });
  return (
    <div
      ref={setNodeRef}
      className="reorder-row"
      data-active={active ? '' : undefined}
      data-selected={selected ? '' : undefined}
      data-dragged={isDragging ? '' : undefined}
      {...listeners}
      onPointerDown={(event: PointerEvent) => {
        const target = event.target as Element;
        // Fields and open menus inside the row need their own pointer, and a finger on the text scrolls the list.
        if (target.closest('input, textarea, select, .menu') || (event.pointerType === 'touch' && !target.closest('.reorder-handle'))) return;
        listeners?.onPointerDown(event);
      }}
    >
      <button ref={setActivatorNodeRef} type="button" className="reorder-handle" {...attributes} aria-label={`Drag ${moving.label}`}>
        <Icon name="drag" size={16} />
      </button>
      {children}
    </div>
  );
}

/** A place to drop, shown as a line while something is over it. */
export function Slot({ place }: { place: Place }) {
  const { setNodeRef, isOver } = useDroppable({ id: place.id, data: place });
  const isNew = place.id.startsWith('new:');
  return <div ref={setNodeRef} className="reorder-slot" data-new={isNew ? '' : undefined} data-over={isOver ? '' : undefined} />;
}

/** The way to move something without dragging. Render it only while open. */
export function MoveDialog({ moving, places, onClose }: { moving: Moving; places: Place[]; onClose: () => void }) {
  const ws = useWorkspace();
  const [id, setId] = useState('');

  function confirm() {
    onClose();
    if (!move(ws, moving, places.find((p) => p.id === id)!)) toast('Nothing moved. It is already there, or the text changed.');
  }

  return (
    <Dialog
      title={`Move ${moving.label}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!id} onClick={confirm}>
            Move
          </Button>
        </>
      }
    >
      <label className="field">
        New place
        <select className="input" value={id} onChange={(e) => setId(e.target.value)}>
          <option value="" disabled>
            Choose a place
          </option>
          {places.map((place) => (
            <option key={place.id} value={place.id}>
              {place.label}
            </option>
          ))}
        </select>
      </label>
    </Dialog>
  );
}

/** Keeps the active row in view when the cursor moves in the text. */
export function useFollowActive(key: string | null | undefined): void {
  useEffect(() => {
    document.querySelector('.reorder-area [data-active]')?.scrollIntoView({ block: 'nearest' });
  }, [key]);
}
