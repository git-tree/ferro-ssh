export function toggleSelectedPath(selected: string[], path: string, additive: boolean): string[] {
  if (!additive) return [path];
  if (selected.includes(path)) return selected.filter((item) => item !== path);
  return [...selected, path];
}

export function selectRangePaths(entryPaths: string[], anchor: string | null, target: string): string[] {
  const targetIndex = entryPaths.indexOf(target);
  if (targetIndex < 0) return [target];
  const anchorIndex = anchor ? entryPaths.indexOf(anchor) : -1;
  if (anchorIndex < 0) return [target];
  const start = Math.min(anchorIndex, targetIndex);
  const end = Math.max(anchorIndex, targetIndex);
  return entryPaths.slice(start, end + 1);
}

export function selectedEntriesInOrder<T extends { path: string }>(
  entries: T[],
  selected: string[],
): T[] {
  const selectedSet = new Set(selected);
  return entries.filter((entry) => selectedSet.has(entry.path));
}

export function downloadTargetsForEntry<T extends { path: string }>(
  entries: T[],
  selected: string[],
  entry: T,
): T[] {
  if (selected.length > 1 && selected.includes(entry.path)) {
    return selectedEntriesInOrder(entries, selected);
  }
  return [entry];
}

export function joinLocalPath(parent: string, name: string): string {
  const trimmed = parent.replace(/[\\/]+$/, "");
  const separator = trimmed.includes("\\") ? "\\" : "/";
  return `${trimmed}${separator}${name}`;
}
