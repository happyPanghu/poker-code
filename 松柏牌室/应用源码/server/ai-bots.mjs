import { aiBotTurns, applyAiBotAction } from "./game.mjs";

// The model runs outside the shared transaction queue. Only a validated result is committed.
export function createAiBotScheduler({getState, suggest, commit, now = Date.now, onError = () => {}}) {
  const pending = new Map();
  return {
    pump() {
      for (const context of aiBotTurns(getState(),now())) {
        if (pending.has(context.room)) continue;
        const job = Promise.resolve().then(() => suggest(context,Math.min(context.deadline-250,now()+4400)))
          .catch(() => ({source:"local"}))
          .then(result => commit(state => applyAiBotAction(state,context,result,now())))
          .catch(onError)
          .finally(() => {if (pending.get(context.room) === job) pending.delete(context.room);});
        pending.set(context.room,job);
      }
    },
    async settled() { await Promise.all([...pending.values()]); },
  };
}
