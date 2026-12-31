import assert from "node:assert/strict";
import test from "node:test";
import {
  createBottleMonitor,
  formatBottleTime,
} from "../src/utils/batch/autoBottle.js";

function fixture() {
  let time = 10000;
  const calls = [];
  const reports = [];
  const monitor = createBottleMonitor({
    now: () => time,
    sleep: async () => {},
    report: (...args) => reports.push(args),
  });
  const check = (id, deadlines, enabled = () => true) =>
    monitor.check(
      id,
      (inspect) =>
        inspect(async (cmd) => {
          calls.push([id, cmd]);
          if (cmd === "role_getroleinfo")
            return {
              role: { bottleHelpers: { helperStopTime: deadlines.shift() } },
            };
        }),
      enabled,
    );
  return {
    check,
    monitor,
    calls,
    reports,
    advance: (n) => {
      time += n;
    },
  };
}
const read = "role_getroleinfo";
const stop = "bottlehelper_stop";
const start = "bottlehelper_start";

test("5-minute threshold, independent accounts and no duplicate resets", async () => {
  const { check, calls, advance } = fixture();
  await check("a", [10301]);
  await Promise.all([check("b", [10300, 20000]), check("b", [10300])]);
  await check("a", []);
  advance(1);
  await check("a", [10301, 20001]);
  await check("b", []);
  assert.deepEqual(calls, [
    ["a", read],
    ...["b", "a"].flatMap((id) =>
      [read, stop, start, read].map((cmd) => [id, cmd]),
    ),
  ]);
});
test("skip disabled, stopped and manually extended accounts", async () => {
  const { check, calls, advance } = fixture();
  await check("a", [10200], () => false);
  await check("b", [0]);
  await check("c", [10310]);
  advance(10);
  await check("c", [20000]);
  assert.deepEqual(calls, [
    ["b", read],
    ["c", read],
    ["c", read],
  ]);
});
test("failed start recovers without repeating stop after cooldown", async () => {
  const { check, calls, advance, reports } = fixture();
  await check("a", [10100, 0]);
  advance(59);
  await check("a", []);
  assert.equal(reports[0][2], "warning");
  advance(1);
  await check("a", [0, 20000]);
  assert.deepEqual(
    calls.map((c) => c[1]),
    [read, stop, start, read, read, start, read],
  );
  assert.equal(reports[1][2], "success");
});
test("wake after known expiry starts only the previously running helper", async () => {
  const { check, calls, advance } = fixture();
  await check("a", [10400]);
  advance(401);
  await check("a", [10400, 20000]);
  assert.deepEqual(
    calls.map((c) => c[1]),
    [read, read, start, read],
  );
});

test("countdown uses absolute time and never wraps or becomes negative", () => {
  assert.equal(formatBottleTime(90001), "25:00:01");
  assert.equal(formatBottleTime(300), "00:05:00");
  assert.equal(formatBottleTime(-2), "00:00:00");
  assert.equal(formatBottleTime(Number.NaN), "--:--:--");
});
test("retry delays, account isolation, pause and manual recovery", async () => {
  const { monitor, check, advance, calls } = fixture();
  for (const delay of [60, 120, 240]) {
    await check("a", []);
    advance(delay - 1);
    assert.equal(monitor.due("a"), false);
    advance(1);
    assert.equal(monitor.due("a"), true);
  }
  await check("a", []);
  advance(3600);
  assert.equal(monitor.due("a"), false);
  await check("b", [20000]);
  monitor.retry("a");
  await check("a", [20000]);
  assert.equal(calls.length, 6);
  assert.equal(monitor.due("a"), false);
});
test("restored deadline catches up after sleep but respects a manual stop", async () => {
  const states = new Map([
    ["a", { deadline: 9999, next: 9699 }],
    ["b", { deadline: 9999, next: 9699 }],
  ]);
  const monitor = createBottleMonitor({
    states,
    now: () => 10000,
    report: () => {},
    sleep: async () => {},
  });
  for (const id of ["a", "b"]) {
    const times = [id === "a" ? 9999 : 0, 20000];
    const cmds = [];
    await monitor.check(
      id,
      (run) =>
        run(async (cmd) => {
          cmds.push(cmd);
          if (cmd === read)
            return {
              role: { bottleHelpers: { helperStopTime: times.shift() } },
            };
        }),
      () => true,
    );
    assert.deepEqual(cmds, id === "a" ? [read, start, read] : [read]);
  }
});
