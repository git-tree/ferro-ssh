import type { SessionStatus, WorkspaceTab } from "../types";

export interface BroadcastSession {
  id: string;
  groupId?: string | null;
  status: SessionStatus;
}

export function broadcastTargetIdsForWorkspace(
  activeTab: WorkspaceTab | null | undefined,
  sessions: BroadcastSession[],
): string[] {
  if (!activeTab) return [];
  if (activeTab.kind === "group") {
    return sessions
      .filter((session) => session.groupId === activeTab.id && session.status === "connected")
      .map((session) => session.id);
  }
  if (activeTab.kind === "terminal" && activeTab.status === "connected") {
    return [activeTab.id];
  }
  return [];
}
