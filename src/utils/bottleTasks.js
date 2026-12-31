// The lock covers transport acquisition, the complete command sequence and cleanup.
// Manual work queues. A busy background check can wait for its next tick.
const queues = new Map();
const listeners = new Set();
const recent = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function withBottleLock(id, work, opportunistic = false) {
  const previous = queues.get(id);
  if (previous && opportunistic) return Promise.resolve();
  const run = () => {
    const locks = globalThis.navigator?.locks;
    if (!locks) return work();
    return locks.request(
      `xyzw-bottle-${id}`,
      { ifAvailable: opportunistic },
      (lock) => (lock ? work() : undefined),
    );
  };
  const task = (previous || Promise.resolve()).then(run);
  const tail = task.then(cleanup, cleanup);
  function cleanup() {
    if (queues.get(id) === tail) queues.delete(id);
  }
  queues.set(id, tail);
  return task;
}

export function onBottleTime(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function publishBottleTime(id, deadline, renewed = false) {
  if (deadline == null || !Number.isFinite(Number(deadline))) return;
  const stop = Number(deadline);
  if (renewed) {
    const stamp = { stop, at: Date.now() };
    recent.set(id, stamp);
    try {
      globalThis.localStorage?.setItem(
        `xyzw:bottle-reset:${id}`,
        JSON.stringify(stamp),
      );
    } catch {
      /* memory only */
    }
  }
  for (const listener of listeners) listener(id, stop, renewed);
}

async function readTime(send) {
  const role = (await send("role_getroleinfo"))?.role;
  const value = role?.bottleHelpers?.helperStopTime;
  if (value == null || !Number.isFinite(Number(value)))
    throw new Error("未取得盐罐到期时间");
  return Number(value);
}

// Called inside withBottleLock. Only coalesce confirmed, still-current resets.
export async function performBottleTask(
  id,
  send,
  { reset = false, claim = false, check = () => {}, wait = sleep } = {},
) {
  check();
  let restarted = false;
  let last = recent.get(id);
  try {
    last =
      JSON.parse(
        globalThis.localStorage?.getItem(`xyzw:bottle-reset:${id}`) || "null",
      ) || last;
  } catch {
    /* memory only */
  }
  let duplicate = false;
  if (
    reset &&
    last &&
    Date.now() - last.at < 30000 &&
    last.stop > Date.now() / 1000 + 300
  ) {
    const current = await readTime(send);
    duplicate = current === last.stop;
    if (duplicate) publishBottleTime(id, current);
  }
  let failure;
  try {
    if (reset && !duplicate) {
      check();
      await send("bottlehelper_stop");
      await wait(500);
      // A cancellation after stop must not leave the helper disabled.
      await send("bottlehelper_start");
      restarted = true;
    }
    if (claim) {
      if (restarted) await wait(500);
      check();
      await send("bottlehelper_claim");
    }
  } catch (error) {
    failure = error;
  }
  try {
    await wait(1100);
    const stop = await readTime(send);
    const confirmed = restarted && stop > Date.now() / 1000 + 300;
    publishBottleTime(id, stop, confirmed);
    if (restarted && !confirmed) throw new Error("服务器未确认盐罐已续杯");
  } catch (error) {
    failure ??= error;
  }
  if (failure) throw failure;
  return { duplicate };
}
