import { useLocalStorage } from "@vueuse/core";
import {
  getDailyTaskStates,
  getLoadedDailyConfig,
} from "@/utils/dailyTaskState";
import { dayKey } from "@/utils/monitorData";

// Keep summaries only. Never persist the full role response or connection object.
export const monitorStats = useLocalStorage("xyzw:monitor-stats:v1", {});
export function recordMonitorRole(id, role) {
  if (!role || !id) return;
  monitorStats.value[id] ??= {};
  const data = monitorStats.value[id];
  data.seen = Date.now();
  const daily = role.dailyTask;
  if (!daily?.dailyTime) return;
  if (data.dailyTime !== daily.dailyTime) {
    data.dailyTime = daily.dailyTime;
    delete data.progress;
    delete data.points;
  }
  if (Number.isFinite(daily.dailyPoint)) data.points = daily.dailyPoint;
  const loadedDailyConfig = getLoadedDailyConfig();
  if (!loadedDailyConfig) return;
  try {
    const states = getDailyTaskStates(role, loadedDailyConfig);
    data.progress = [
      states.filter((t) => t.status !== "pending").length,
      states.length,
    ];
  } catch {
    delete data.progress;
  }
}
export function recordRenewal(id) {
  monitorStats.value[id] ??= {};
  const data = monitorStats.value[id];
  const today = dayKey(Date.now());
  data.count = data.day === today ? (data.count || 0) + 1 : 1;
  data.day = today;
  data.renewedAt = Date.now();
}
