import assert from "node:assert/strict";
import test from "node:test";
import {
  accountHealth,
  dailySummary,
  nextSchedules,
} from "../src/utils/monitorData.js";

test("open socket needs role authentication; idle accounts are not errors", () => {
  assert.equal(accountHealth({ status: "connected" }).label, "连接中");
  assert.equal(
    accountHealth({ status: "connected", authenticated: true }).online,
    true,
  );
  assert.equal(accountHealth(null).problem, "");
  assert.equal(accountHealth(null, { paused: true }, false).problem, "");
});
test("invalid credentials require login instead of automatic retry", () => {
  const failed = { paused: true, failures: 4 };
  assert.equal(accountHealth(null, failed, true).retryable, true);
  const auth = accountHealth(
    { status: "error", lastError: { code: 401 } },
    failed,
    true,
  );
  assert.equal(auth.invalid, true);
  assert.equal(auth.retryable, false);
});
test("one upcoming enabled schedule per account; ignores malformed imports", () => {
  const plan = {
    enabled: true,
    runType: "daily",
    runTime: "06:00",
    name: "daily",
    selectedTokens: ["a", "b"],
  };
  const schedules = nextSchedules([
    plan,
    { ...plan, enabled: false, selectedTokens: ["c"] },
    { ...plan, runTime: null },
    {
      ...plan,
      name: "minute",
      runType: "cron",
      cronExpression: "* * * * *",
      selectedTokens: ["b"],
    },
  ]);
  assert.equal(schedules.size, 2);
  assert.equal(schedules.get("a").name, "daily");
  assert.ok(schedules.get("b").date <= schedules.get("a").date);
});
test("unknown daily data and stale activity are not shown as today's progress", () => {
  assert.equal(dailySummary(null, 5), "暂无记录");
  assert.equal(dailySummary({ dailyTime: 10, points: 20 }, 86410), "暂无记录");
  assert.equal(dailySummary({ dailyTime: 10, points: 0 }, 100), "活跃度 0");
  assert.equal(dailySummary({ dailyTime: 10, progress: [4, 8] }, 100), "4 / 8");
});
