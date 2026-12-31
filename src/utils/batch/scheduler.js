import { matchesCronExpression } from "./cronUtils.js";

export function matchesSchedule(task, date) {
  if (
    !task?.enabled ||
    task.id == null ||
    !Array.isArray(task.selectedTokens) ||
    !task.selectedTokens.length ||
    !task.selectedTasks?.length
  )
    return false;
  if (task.runType === "daily") {
    if (!/^\d{1,2}:\d{2}$/.test(task.runTime)) return false;
    const [hour, minute] = task.runTime.split(":");
    return (
      Number(hour) === date.getHours() && Number(minute) === date.getMinutes()
    );
  }
  if (task.runType !== "cron" || !task.cronExpression) return false;
  return matchesCronExpression(task.cronExpression, date);
}

// Keep at most one pending occurrence per plan. A late tab must not replay
// a minute already claimed by another tab, even if the first run has ended.
export function createBatchScheduler({
  tasks,
  busy,
  execute,
  report,
  storage,
  locks,
  now = Date.now,
}) {
  const pending = new Map();
  let running = false;
  let stopped = false;
  function scan() {
    const date = new Date(now());
    const minute = Math.floor(+date / 60000);
    const current = tasks();
    for (const [id, item] of pending) {
      const task = current.find((t) => t.id === id);
      if (!task?.enabled || JSON.stringify(task) !== item.signature)
        pending.delete(id);
    }
    for (const task of current) {
      try {
        if (!matchesSchedule(task, date) || pending.has(task.id)) continue;
        const key = `lastTaskExecution_${task.id}`;
        const legacy = `${task.id}_${date.getDate()}_${date.getHours()}_${date.getMinutes()}`;
        const last = storage.getItem(key);
        if (last === legacy || Number(last) >= minute) continue;
        pending.set(task.id, { key, minute, signature: JSON.stringify(task) });
      } catch (error) {
        report(error);
      }
    }
  }
  async function drain() {
    while (pending.size) {
      if (stopped || busy()) break;
      const [id, item] = pending.entries().next().value;
      pending.delete(id);
      try {
        const task = tasks().find((t) => t.id === id);
        if (!task?.enabled || JSON.stringify(task) !== item.signature) continue;
        if (Number(storage.getItem(item.key)) >= item.minute) continue;
        storage.setItem(item.key, String(item.minute));
        await execute(JSON.parse(item.signature));
      } catch (error) {
        report(error);
      }
    }
  }
  async function tick() {
    if (stopped) return;
    try {
      scan();
    } catch (error) {
      report(error);
      return;
    }
    if (running || busy() || !pending.size) return;
    running = true;
    try {
      if (locks)
        await locks.request(
          "xyzw-batch-scheduler",
          { ifAvailable: true },
          (lock) => lock && drain(),
        );
      else await drain();
    } catch (error) {
      report(error);
    } finally {
      running = false;
    }
  }
  return {
    tick,
    stop() {
      stopped = true;
      pending.clear();
    },
  };
}
