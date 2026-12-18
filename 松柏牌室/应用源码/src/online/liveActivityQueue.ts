/** Serialize update/end so a slow update cannot resurrect an activity after leaving. */
export function createLiveActivityQueue<T>(native: { end(): Promise<void>; startOrUpdate(payload: T): Promise<boolean> }) {
  let tail = Promise.resolve();
  let signature = "";
  let generation = 0;
  const enqueue = (work: () => Promise<void>) => (tail = tail.then(work).catch(() => {}));
  return {
    end() {
      ++generation;
      signature = "";
      return enqueue(async () => { await native.end(); });
    },
    update(payload: T, key: string) {
      const revision = generation;
      return enqueue(async () => {
        if (revision !== generation || signature === key) return;
        if (await native.startOrUpdate(payload)) signature = key;
      });
    },
  };
}
