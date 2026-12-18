/** Drains accepted database work and rejects late continuations during a context switch.
 * The adapter is immutable for this process, including transaction callbacks.
 */
export class LibraryOperationFence {
  private switching = false;
  private interactions = 0;
  /** A picker/confirmation can span several service calls; switching must reject while it is open. */
  hold() {
    if (this.switching) throw new Error('LIBRARY_SWITCH_IN_PROGRESS');
    this.interactions++;
    let released = false;
    return () => { if (!released) { released = true; this.interactions--; } };
  }
  private pending = new Set<Promise<unknown>>();
  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.switching) throw new Error('LIBRARY_SWITCH_IN_PROGRESS');
    const task = work(); this.pending.add(task);
    try { return await task; } finally { this.pending.delete(task); }
  }
  async freeze() {
    if (this.switching) throw new Error('LIBRARY_SWITCH_IN_PROGRESS');
    if (this.interactions) throw new Error('OPERATION_CONFLICT');
    this.switching = true;
    await Promise.allSettled([...this.pending]);
  }
  resume() { this.switching = false; }
}
