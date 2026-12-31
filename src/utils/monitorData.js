import { calculateNextExecutionTime } from "./batch/cronUtils.js";
export function dayKey(ms) {
  return new Date(ms).toDateString();
}
export function nextSchedules(tasks) {
  const map = new Map();
  if (!Array.isArray(tasks)) return map;
  for (const t of tasks) {
    if (!t?.enabled || !Array.isArray(t.selectedTokens)) continue;
    try {
      const date = calculateNextExecutionTime(t);
      if (!date || !Number.isFinite(+date)) continue;
      for (const id of t.selectedTokens) {
        if (!map.has(id) || date < map.get(id).date)
          map.set(id, { name: t.name, date });
      }
    } catch {
      /* Ignore a malformed imported schedule. */
    }
  }
  return map;
}

export function accountHealth(connection, state, enabled) {
  const online =
    connection?.status === "connected" && connection.authenticated === true;
  const authError = connection?.lastError?.error || "";
  const invalid =
    !online &&
    (/Token 已过期|Token 无效|登录认证失败/i.test(authError) ||
      [401, 403].includes(connection?.lastError?.code));
  const failed = enabled && Boolean(state?.paused || state?.failures);
  const problem = invalid
    ? "登录失效"
    : connection?.status === "error"
      ? "连接异常"
      : failed
        ? state.paused
          ? "续杯已暂停"
          : "续杯重试中"
        : "";
  const label = online
    ? "在线"
    : invalid
      ? "登录失效"
      : connection?.status === "error"
        ? "连接异常"
        : ["connected", "connecting"].includes(connection?.status)
          ? "连接中"
          : "离线";
  return { online, invalid, problem, label, retryable: failed && !invalid };
}
export function dailySummary(data, now) {
  const elapsed = now - data?.dailyTime;
  if (!(elapsed >= 0 && elapsed < 86400)) return "暂无记录";
  if (data.progress) return data.progress.join(" / ");
  return Number.isFinite(data.points) ? `活跃度 ${data.points}` : "暂无记录";
}
