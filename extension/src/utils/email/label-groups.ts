export function normalizeLabelGroup(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().slice(0, 64) || undefined;
}

export function normalizeLabelExclusions(value: unknown, name: string): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const names = new Map<string, string>();
  for (const item of value.slice(0, 32)) {
    if (typeof item !== 'string') continue;
    const label = item.trim();
    const key = label.toLowerCase();
    if (label && label.length <= 64 && key !== name.trim().toLowerCase()) names.set(key, label);
  }
  return names.size ? [...names.values()] : undefined;
}

function exclusionKey(left: string, right: string): string {
  return `\0pair:${JSON.stringify([left, right].sort())}`;
}

export function exclusiveLabelGroups(catalog: unknown): Map<string, string> {
  const groups = new Map<string, string>();
  if (Array.isArray(catalog)) {
    for (const item of catalog) {
      if (item?.tagOnly === true || typeof item?.name !== 'string') continue;
      const name = item.name.trim().toLowerCase();
      const group = normalizeLabelGroup(item?.group);
      if (group && item.exclusive === true) groups.set(name, group.toLowerCase());
      for (const excluded of normalizeLabelExclusions(item.mutuallyExclusiveWith, name) ?? []) {
        groups.set(exclusionKey(name, excluded.toLowerCase()), '');
      }
    }
  }
  return groups;
}

export function labelsConflict(
  groups: ReadonlyMap<string, string>,
  left: string,
  right: string
): boolean {
  const a = left.trim().toLowerCase();
  const b = right.trim().toLowerCase();
  if (a === b) return false;
  const group = groups.get(a);
  return (!!group && group === groups.get(b)) || groups.has(exclusionKey(a, b));
}

/** A new assignment replaces its exclusive peers. Existing unrelated labels keep their order. */
export function resolveExclusiveLabels(
  before: string[],
  after: string[],
  groups: ReadonlyMap<string, string>
): string[] {
  if (!groups.size || before === after) return after;
  const prior = new Set(before);
  let selected: string[] = [];
  for (const label of after) {
    if (prior.has(label)) continue;
    selected = selected.filter((previous) => !labelsConflict(groups, previous, label));
    selected.push(label);
  }
  if (!selected.length) return after;
  return after.filter((label) => !selected.some((winner) => labelsConflict(groups, label, winner)));
}
