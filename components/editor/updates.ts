/**
 * Tells the tools around the text (BlockHandle.tsx, TableTools.tsx) that it,
 * its selection or its focus changed: each looks for itself, and only draws
 * again when what it shows is another thing.
 */
export class Updates {
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  tell() {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
