import assert from "node:assert/strict";
import test from "node:test";
import { createBatchScheduler } from "../src/utils/batch/scheduler.js";

const plan = {
  id: "one",
  runType: "daily",
  runTime: "08:05",
  enabled: true,
  selectedTasks: ["resetBottles"],
  selectedTokens: ["a"],
};
const cron = {
  ...plan,
  id: "two",
  runType: "cron",
  cronExpression: "5 8 * * *",
  selectedTokens: ["b"],
};
function setup(extra = {}) {
  const tasks = [{ ...plan }, { ...cron }];
  const memory = new Map();
  const runs = [];
  const errors = [];
  let time = +new Date(2026, 4, 3, 8, 5, 20);
  const options = {
    tasks: () => tasks,
    now: () => time,
    busy: () => false,
    storage: {
      getItem: (k) => memory.get(k) ?? null,
      setItem: (k, v) => memory.set(k, v),
    },
    execute: (t) => runs.push(t.id),
    report: (e) => errors.push(e),
    ...extra,
  };
  return {
    tasks,
    options,
    runs,
    errors,
    advance: (ms) => {
      time += ms;
    },
    ...createBatchScheduler(options),
  };
}
test("daily and cron run once across ticks, refresh and two tabs", async () => {
  const s = setup();
  await Promise.all([
    s.tick(),
    s.tick(),
    createBatchScheduler(s.options).tick(),
  ]);
  await createBatchScheduler(s.options).tick();
  assert.deepEqual(s.runs, ["one", "two"]);
  s.advance(86400000);
  await s.tick();
  assert.deepEqual(s.runs, ["one", "two", "one", "two"]);
});
test("pending plans survive a busy minute but respect deletion or disabling", async () => {
  let busy = true;
  const s = setup({ busy: () => busy });
  await s.tick();
  s.advance(60000);
  s.tasks[0].enabled = false;
  busy = false;
  await s.tick();
  assert.deepEqual(s.runs, ["two"]);
});
test("same-minute plans do not overlap and failure does not block another account", async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const runs = [];
  const s = setup({
    execute: async (task) => {
      runs.push(task.selectedTokens[0]);
      if (task.id === "one") {
        await gate;
        throw new Error("offline");
      }
    },
  });
  const first = s.tick();
  await s.tick();
  assert.deepEqual(runs, ["a"]);
  release();
  await first;
  assert.deepEqual(runs, ["a", "b"]);
  assert.equal(s.errors.length, 1);
});
test("busy browser lock defers execution and unmount cancels pending queue", async () => {
  let available = false;
  const s = setup({
    locks: { request: (name, options, run) => run(available ? {} : null) },
  });
  await s.tick();
  assert.deepEqual(s.runs, []);
  available = true;
  await s.tick();
  assert.deepEqual(s.runs, ["one", "two"]);
  s.stop();
  s.advance(86400000);
  await s.tick();
  assert.equal(s.runs.length, 2);
});
