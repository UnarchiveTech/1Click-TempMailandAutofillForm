import { get, writable } from 'svelte/store';
import type { SelectionSurface } from './selection-api.js';

export type ItemDragSurface = SelectionSurface | 'addressSelector';
export interface DragItem {
  id: string;
  label: string;
}
export interface ItemDrag {
  surface: ItemDragSurface;
  items: readonly DragItem[];
  x: number;
  y: number;
  target: string;
  mode: 'selected' | 'action' | 'move' | 'before' | 'invalid';
}

/** One active gesture per document; all listeners/state die on drop, Escape or teardown. */
export const itemDrag = writable<ItemDrag | null>(null);
let stopGesture: (() => void) | null = null;

export function endItemDrag(): void {
  stopGesture?.();
  stopGesture = null;
  itemDrag.set(null);
}

export function draggedItems(surface: ItemDragSurface): readonly DragItem[] | null {
  const active = get(itemDrag);
  return active?.surface === surface ? active.items : null;
}

export function beginItemDrag(
  event: DragEvent,
  surface: ItemDragSurface,
  items: readonly DragItem[]
): void {
  endItemDrag();
  const unique = [
    ...new Map(items.filter((item) => item.id).map((item) => [item.id, { ...item }])).values(),
  ];
  if (!unique.length || !event.dataTransfer) return;
  itemDrag.set({
    surface,
    items: unique,
    x: event.clientX,
    y: event.clientY,
    target: '',
    mode: 'selected',
  });
  event.dataTransfer.setData(
    'application/x-1click-item-drag',
    JSON.stringify({ surface, ids: unique.map((item) => item.id) })
  );
  // The live indicator is DOM, so it can describe the hovered action. Native
  // drag images are snapshots and cannot be changed reliably after dragstart.
  const ghost = document.createElement('canvas');
  ghost.width = ghost.height = 1;
  ghost.style.cssText = 'position:fixed;pointer-events:none;opacity:0;';
  document.body.appendChild(ghost);
  event.dataTransfer.setDragImage(ghost, 0, 0);
  const removeGhost = setTimeout(() => ghost.remove(), 0);
  const controller = new AbortController();
  let frame = 0;
  let latest: DragEvent | null = null;
  document.addEventListener(
    'dragover',
    (e) => {
      latest = e;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!latest) return;
        const node =
          latest.target instanceof Element
            ? latest.target.closest<HTMLElement>('[data-drag-target]')
            : null;
        const allowed = node?.dataset.dragSurface?.split(' ').includes(surface);
        const mode = node?.dataset.dragMode;
        itemDrag.update((active) =>
          active
            ? {
                ...active,
                x: latest?.clientX ?? active.x,
                y: latest?.clientY ?? active.y,
                target: allowed ? node?.dataset.dragTarget || '' : '',
                mode:
                  allowed && (mode === 'action' || mode === 'move' || mode === 'before')
                    ? mode
                    : node
                      ? 'invalid'
                      : 'selected',
              }
            : null
        );
      });
    },
    { capture: true, signal: controller.signal }
  );
  const finish = () => {
    queueMicrotask(endItemDrag);
  };
  document.addEventListener('drop', finish, { capture: true, signal: controller.signal });
  document.addEventListener('dragend', finish, { signal: controller.signal });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') endItemDrag();
    },
    { capture: true, signal: controller.signal }
  );
  window.addEventListener('pagehide', endItemDrag, { signal: controller.signal });
  stopGesture = () => {
    controller.abort();
    cancelAnimationFrame(frame);
    clearTimeout(removeGhost);
    ghost.remove();
    latest = null;
  };
}
