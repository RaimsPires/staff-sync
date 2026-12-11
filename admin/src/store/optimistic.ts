import { useSyncError } from "@/store/sync-error";

/**
 * Optimistic changes that can be undone one by one. A store marks the keys or rows a change touches with `rowEdits(...).mark` or
 * `fieldEdits(...).mark` just before its `set`, and completes the mark just after, so both states are noted. The store then settles
 * the record with the server's answer. A failure puts back only those keys or rows, and leaves alone any that changed
 * since: a newer edit of the same key, or a reload that brought the server's own copy.
 */
export interface Pending {
  /** Call once with the write's outcome. */
  settle: (ok: boolean) => void;
}

/** Nothing to undo (no optimistic change was made). */
export const NOTHING: Pending = { settle: () => undefined };

/** Complete several marks into one record, for a change that touches more than one list. */
export const together = (...marks: (() => Pending)[]): Pending => {
  const list = marks.map((m) => m());
  return { settle: (ok) => list.forEach((p) => p.settle(ok)) };
};

interface Entry<V> {
  /** What to put back. A failed older edit hands its own down, so this is always the last state the server accepted. */
  before: V;
  /** What this edit put in place, compared by reference with what the key holds when the edit fails. */
  after: unknown;
}

/**
 * The pending edits of each key, oldest first. A failed edit that is not the newest hands its `before` to the next edit,
 * so that one goes back past both if it also fails. The newest restores `before`, but only while the key still holds
 * its `after`.
 */
function ledger<V>(current: (key: string) => unknown, restore: (key: string, before: V) => void) {
  const queues = new Map<string, Entry<V>[]>();
  return (key: string, entry: Entry<V>) => {
    const queue = queues.get(key) ?? [];
    queue.push(entry);
    queues.set(key, queue);
    return (ok: boolean) => {
      const i = queue.indexOf(entry);
      if (i < 0) return;
      queue.splice(i, 1);
      if (!queue.length) queues.delete(key);
      if (ok) return;
      if (i < queue.length) queue[i].before = entry.before;
      else if (Object.is(current(key), entry.after)) restore(key, entry.before);
    };
  };
}

/** One row as it stood: the row (absent when it did not exist) and its position. */
interface Slot<T> {
  row: T | undefined;
  index: number;
}

const slotOf = <T extends { id: string }>(list: T[], id: string): Slot<T> => {
  const index = list.findIndex((x) => x.id === id);
  return { row: index < 0 ? undefined : list[index], index };
};

/** Put a row back as it was: restore it, re-insert it where it stood if it was removed, or drop it if it was added. */
function restoreRow<T extends { id: string }>(list: T[], id: string, { row, index }: Slot<T>): T[] {
  const at = list.findIndex((x) => x.id === id);
  if (!row) return at < 0 ? list : list.filter((x) => x.id !== id);
  if (at >= 0) return list.map((x) => (x.id === id ? row : x));
  const out = [...list];
  out.splice(Math.min(Math.max(index, 0), out.length), 0, row);
  return out;
}

/** Undoable edits of a list of rows, keyed by row id. Rows are compared by reference: every change makes a new row object. */
export function rowEdits<T extends { id: string }>(read: () => T[], write: (list: T[]) => void) {
  const open = ledger<Slot<T>>(
    (id) => slotOf(read(), id).row,
    (id, before) => write(restoreRow(read(), id, before)),
  );
  return {
    /** Call just before changing, removing or adding the rows `ids`; call the result just after, for the record to settle. */
    mark(ids: string[]): () => Pending {
      const before = read();
      return () => {
        const after = read();
        const settles = ids.map((id) => open(id, { before: slotOf(before, id), after: slotOf(after, id).row }));
        return { settle: (ok) => settles.forEach((s) => s(ok)) };
      };
    },
  };
}

/** Undoable edits of the fields of one object; a field that did not exist before is removed again. */
export function fieldEdits<V extends object>(read: () => V, write: (value: V) => void) {
  const field = (key: string) => (read() as Record<string, unknown>)[key];
  const open = ledger<unknown>(field, (key, before) => {
    const next = { ...read() } as Record<string, unknown>;
    if (before === undefined) delete next[key];
    else next[key] = before;
    write(next as V);
  });
  return {
    /** Call just before changing the fields `keys`; call the result just after, for the record to settle. */
    mark(keys: string[]): () => Pending {
      const before = keys.map(field);
      return () => {
        const settles = keys.map((k, i) => open(k, { before: before[i], after: field(k) }));
        return { settle: (ok) => settles.forEach((s) => s(ok)) };
      };
    },
  };
}

/**
 * Wait for a server write in the background and settle `edit` with its outcome. On failure, report why (the toast shows
 * it) and undo only this write's change. Without a write (no server: the change is local only), it settles at once.
 */
export function background(write: Promise<unknown> | undefined, edit: Pending, fallback = "Couldn’t save the change"): void {
  if (!write) return edit.settle(true);
  write.then(
    () => edit.settle(true),
    (e: unknown) => {
      useSyncError.getState().report(e instanceof Error ? e.message : fallback);
      edit.settle(false);
    },
  );
}
