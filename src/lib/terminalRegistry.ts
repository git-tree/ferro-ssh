type SnapshotProvider = (maxLines: number) => string;

const snapshotProviders = new Map<string, SnapshotProvider>();

/** Lets the AI assistant read terminal output without changing the xterm stream. */
export function registerTerminalSnapshot(sessionId: string, provider: SnapshotProvider): () => void {
  snapshotProviders.set(sessionId, provider);
  return () => {
    if (snapshotProviders.get(sessionId) === provider) {
      snapshotProviders.delete(sessionId);
    }
  };
}

export function getTerminalSnapshot(sessionId: string | null, maxLines = 140): string {
  if (!sessionId) return "";
  const provider = snapshotProviders.get(sessionId);
  if (!provider) return "";
  try {
    return provider(maxLines);
  } catch {
    return "";
  }
}
