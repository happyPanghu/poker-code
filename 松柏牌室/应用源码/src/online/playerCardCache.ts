import type { PlayerCardData } from "./types";

type Entry = { card?: PlayerCardData; failed?: boolean };
const empty: Entry = {};
/** One instance per signed-in account and room; clicks never trigger a fresh read. */
export class PlayerCardCache {
  private entries = new Map<string, Entry>();
  private pending = new Map<string, Promise<void>>();
  private listeners = new Set<() => void>();
  private fetchCard: (id: string) => Promise<PlayerCardData | undefined>;
  constructor(fetchCard: (id: string) => Promise<PlayerCardData | undefined>) { this.fetchCard = fetchCard; }
  read = (id: string) => this.entries.get(id) ?? empty;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private notify() { this.listeners.forEach(listener => listener()); }
  put(id: string, card: PlayerCardData) {
    this.entries.set(id, { card });
    this.notify();
  }
  load(id: string, refresh = false): Promise<void> {
    const running = this.pending.get(id);
    if (running) return running;
    if (!refresh && this.entries.has(id)) return Promise.resolve();
    const before = this.entries.get(id);
    const task = this.fetchCard(id).then(card => {
      if (!card) throw new Error("Missing player card");
      // A completed interaction is newer than an in-flight prefetch.
      if (this.entries.get(id) === before) this.put(id, card);
    }).catch(() => {
      if (this.entries.get(id) === before) {
        this.entries.set(id, { ...before, failed: true });
        this.notify();
      }
    }).finally(() => { this.pending.delete(id); });
    this.pending.set(id, task);
    return task;
  }
}
