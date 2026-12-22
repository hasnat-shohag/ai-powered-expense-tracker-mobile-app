/**
 * Pure helpers for a partial /parse response (groups with `error`). No
 * expo / react-native imports so the Node test run can load them.
 */

interface PendingRef {
  id: string;
  imagePath: string | null;
}

interface GroupRef<E> {
  clientId: string;
  expenses: E[];
  error?: string;
}

/**
 * Split the parse groups into the draft (rows from captures that parsed) and
 * what to drain on save. A capture whose group failed stays queued: its id and
 * image are left out, so saving the draft never deletes it.
 */
export function splitParsedGroups<E>(
  pending: PendingRef[],
  groups: GroupRef<E>[],
): { items: E[]; captureIds: string[]; imagePaths: (string | null)[]; skipped: number } {
  const failed = new Set(groups.filter((g) => g.error).map((g) => g.clientId));
  const items: E[] = [];
  for (const g of groups) if (!g.error) items.push(...g.expenses);
  const drained = pending.filter((p) => !failed.has(p.id));
  return {
    items,
    captureIds: drained.map((p) => p.id),
    imagePaths: drained.map((p) => p.imagePath),
    skipped: pending.length - drained.length,
  };
}

/** Review note for captures left in the queue; null when none. */
export function skippedLabel(n: number): string | null {
  if (n <= 0) return null;
  return n === 1
    ? "1 capture couldn't be read. It's still waiting."
    : `${n} captures couldn't be read. They're still waiting.`;
}
