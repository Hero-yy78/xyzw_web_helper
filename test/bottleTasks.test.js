import assert from "node:assert/strict";
import test from "node:test";
import { createBottleMonitor } from "../src/utils/batch/autoBottle.js";
import { createTasksBottle } from "../src/utils/batch/tasksBottle.js";
import {
  onBottleTime,
  performBottleTask,
  withBottleLock,
} from "../src/utils/bottleTasks.js";

const wait = async () => {};
const stop = "bottlehelper_stop";
const start = "bottlehelper_start";
const read = "role_getroleinfo";
const claim = "bottlehelper_claim";

test("busy account queues manual work, skips timer ticks and releases after error", async () => {
  const events = [];
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const first = withBottleLock("a", async () => {
    events.push(1);
    await gate;
    throw new Error("offline");
  });
  const queued = withBottleLock("a", () => events.push(3));
  await withBottleLock("a", () => events.push("duplicate"), true);
  await withBottleLock("b", () => events.push(2));
  assert.deepEqual(events, [1, 2]);
  release();
  await assert.rejects(first, /offline/);
  await queued;
  assert.deepEqual(events, [1, 2, 3]);
});

test("manual reset followed by daily reset and claim preserves reward without another restart", async () => {
  const id = "daily";
  const calls = [];
  const deadline = Math.floor(Date.now() / 1000) + 7200;
  const send = async (cmd) => {
    calls.push(cmd);
    return { role: { bottleHelpers: { helperStopTime: deadline } } };
  };
  const states = new Map();
  const monitor = createBottleMonitor({
    states,
    now: () => deadline - 7200,
    report: () => {},
    sleep: wait,
  });
  const off = onBottleTime(monitor.sync);
  try {
    await Promise.all([
      withBottleLock(id, () =>
        performBottleTask(id, send, { reset: true, wait }),
      ),
      withBottleLock(id, () =>
        performBottleTask(id, send, { reset: true, claim: true, wait }),
      ),
    ]);
    assert.deepEqual(calls, [stop, start, read, read, claim, read]);
    assert.equal(states.get(id).deadline, deadline);
    assert.equal(monitor.due(id), false);
  } finally {
    off();
  }
});

test("a claim cannot interrupt stop/start, failed reward still refreshes time", async () => {
  const id = "pair";
  const calls = [];
  const send = async (cmd) => {
    calls.push(cmd);
    if (cmd === claim) throw new Error("reward");
    return {
      role: {
        bottleHelpers: { helperStopTime: Math.floor(Date.now() / 1000) + 7200 },
      },
    };
  };
  const reset = withBottleLock(id, () =>
    performBottleTask(id, send, { reset: true, wait }),
  );
  const reward = withBottleLock(id, () =>
    performBottleTask(id, send, { claim: true, wait }),
  );
  await reset;
  await assert.rejects(reward, /reward/);
  assert.deepEqual(calls, [stop, start, read, claim, read]);
});

test("batch claim keeps borrowed connections and releases owned slots on failure", async () => {
  const closed = [];
  let released = 0;
  const ids = ["borrowed", "own"];
  const tasks = createTasksBottle({
    selectedTokens: { value: ids },
    tokens: { value: ids.map((id) => ({ id, name: id })) },
    tokenStatus: { value: {} },
    isRunning: {},
    shouldStop: {},
    currentRunningTokenId: {},
    ensureConnection: async (id, n, change) => {
      if (id === "own") change(true);
    },
    tokenStore: {
      wsConnections: { own: {} },
      sendMessageWithPromise: async () => {
        throw new Error("offline");
      },
      closeWebSocketConnection: (id) => closed.push(id),
    },
    releaseConnectionSlot: () => released++,
    addLog: () => {},
    message: { warning: () => {} },
  });
  await tasks.batchlingguanzi();
  assert.deepEqual(closed, ["own"]);
  assert.equal(released, 1);
});

test("timer sync schedules from actual expiry and keeps other account intact", () => {
  const states = new Map();
  const m = createBottleMonitor({
    states,
    now: () => 1000,
    report: () => {},
    sleep: wait,
  });
  m.sync("a", 1299);
  m.sync("b", 1550);
  assert.equal(m.due("a"), true);
  m.sync("a", 1900, true);
  assert.equal(states.get("a").next, 1600);
  assert.equal(states.get("b").next, 1250);
  m.sync("a", 0);
  assert.equal(states.get("a").deadline, null);
});
