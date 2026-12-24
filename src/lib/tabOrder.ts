import type { WorkspaceTab } from "../types";

export type TabDropPlace = "before" | "after";

export function isVisibleWorkspaceTab(tab: WorkspaceTab): boolean {
  return !(tab.kind === "terminal" && tab.groupId);
}

export function canDragWorkspaceTab(tab: WorkspaceTab): boolean {
  return tab.kind !== "home" && isVisibleWorkspaceTab(tab);
}

function collectGroupChildren(tabs: WorkspaceTab[]): Map<string, WorkspaceTab[]> {
  const children = new Map<string, WorkspaceTab[]>();
  for (const tab of tabs) {
    if (tab.kind !== "terminal" || !tab.groupId) continue;
    const list = children.get(tab.groupId);
    if (list) list.push(tab);
    else children.set(tab.groupId, [tab]);
  }
  return children;
}

export function reorderWorkspaceTabs(
  tabs: WorkspaceTab[],
  draggedId: string,
  targetId: string,
  place: TabDropPlace,
): WorkspaceTab[] {
  if (!draggedId || !targetId || draggedId === targetId) return tabs;

  const dragged = tabs.find((tab) => tab.id === draggedId);
  const target = tabs.find((tab) => tab.id === targetId);
  if (!dragged || !target) return tabs;
  if (!canDragWorkspaceTab(dragged) || !isVisibleWorkspaceTab(target)) return tabs;

  const visible = tabs.filter(isVisibleWorkspaceTab);
  const fromIndex = visible.findIndex((tab) => tab.id === draggedId);
  if (fromIndex < 0) return tabs;

  const withoutDragged = visible.filter((tab) => tab.id !== draggedId);
  let insertAt = withoutDragged.findIndex((tab) => tab.id === targetId);
  if (insertAt < 0) return tabs;
  if (place === "after") insertAt += 1;
  if (withoutDragged[0]?.kind === "home" && insertAt === 0) insertAt = 1;

  const nextVisible = [...withoutDragged];
  nextVisible.splice(insertAt, 0, dragged);
  if (nextVisible.every((tab, index) => tab.id === visible[index]?.id)) return tabs;

  const childrenByGroup = collectGroupChildren(tabs);
  const next: WorkspaceTab[] = [];
  for (const tab of nextVisible) {
    next.push(tab);
    if (tab.kind === "group") {
      next.push(...(childrenByGroup.get(tab.id) ?? []));
    }
  }
  return next;
}
