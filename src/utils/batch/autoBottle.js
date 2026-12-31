// Match the server's Unix seconds, including after a suspended browser wakes.
const retryDelays = [60, 120, 240];
export function formatBottleTime(seconds) {
  if (!Number.isFinite(seconds)) return "--:--:--";
  const n = Math.max(0, Math.floor(seconds));
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
}

export function createBottleMonitor({
  now,
  report,
  sleep,
  states = new Map(),
  save = () => {},
  confirmed = () => {},
}) {
  const busy = new Set();
  function due(id) {
    const state = states.get(id);
    return !busy.has(id) && !state?.paused && now() >= (state?.next || 0);
  }
  function retry(id) {
    if (busy.has(id)) return;
    const state = states.get(id);
    if (state) {
      Object.assign(state, {
        paused: false,
        failures: 0,
        next: 0,
        status: "等待重试",
      });
      save(id, state);
    }
  }
  // Background reads are handled by check itself. Other role responses
  // (manual, daily, scheduled) must update the same cached deadline.
  function sync(id, stop, renewed = false) {
    if (busy.has(id) || !Number.isFinite(stop)) return;
    if (!states.has(id)) states.set(id, { next: 0 });
    const state = states.get(id);
    if (state.deadline === stop && !renewed) return;
    if (stop > now()) {
      state.deadline = stop;
      state.next = Math.min(stop - 300, now() + 1800);
      if (renewed || stop > now() + 300) {
        Object.assign(state, {
          failures: 0,
          paused: false,
          recover: false,
          status: "监测中",
        });
      }
      if (renewed) state.lastSuccess = now();
    } else if (!state.recover) {
      state.deadline = null;
      state.next = now() + 300;
      state.status = "已停止，等待手动启动";
    }
    save(id, state);
  }
  async function check(id, connect, enabled) {
    if (!due(id) || !enabled()) return;
    if (!states.has(id)) states.set(id, { next: 0 });
    const state = states.get(id);
    const current = () => states.get(id) === state && enabled();
    const persist = () => {
      if (states.get(id) === state) save(id, state);
    };
    busy.add(id);
    try {
      await connect(async (send) => {
        if (!current()) return;
        async function read() {
          const result = await send("role_getroleinfo");
          const raw = result?.role?.bottleHelpers?.helperStopTime;
          if (raw == null || !Number.isFinite(Number(raw)))
            throw new Error("missing timer");
          return Number(raw);
        }
        function schedule(stop, renewed = false) {
          Object.assign(state, {
            deadline: stop,
            next: Math.min(stop - 300, now() + 1800),
            recover: false,
            failures: 0,
          });
          if (!renewed) report(id, "监测中");
        }
        const stop = await read();
        if (!current()) return;
        if (stop > now() + 300) return schedule(stop);
        if (
          stop <= now() &&
          !state.recover &&
          !(stop > 0 && state.deadline === stop)
        ) {
          Object.assign(state, {
            deadline: null,
            next: now() + 300,
            failures: 0,
          });
          return report(id, "已停止，等待手动启动");
        }
        state.deadline = stop;
        state.status = "续杯中";
        // Remember the pair before stopping: a timeout may hide a successful stop.
        state.recover = true;
        persist();
        if (stop > now()) {
          await send("bottlehelper_stop");
          await sleep(500);
        }
        // Complete the pair even if the switch changes during the delay.
        await send("bottlehelper_start");
        await sleep(1100);
        const updated = await read();
        if (updated <= now() + 300) throw new Error("renewal not confirmed");
        if (states.get(id) !== state) return;
        schedule(updated, true);
        state.lastSuccess = now();
        confirmed(id, updated);
        report(id, "续杯成功", "success");
      });
    } catch {
      if (states.get(id) !== state) return;
      const delay = retryDelays[state.failures || 0];
      state.failures = (state.failures || 0) + 1;
      state.paused = !delay;
      state.next = delay ? now() + delay : 0;
      report(
        id,
        delay
          ? `检查或续杯未确认，${delay / 60} 分钟后重试`
          : "连续失败，已暂停，请检查登录状态",
        "warning",
      );
    } finally {
      busy.delete(id);
      persist();
    }
  }
  return {
    check,
    sync,
    due,
    retry,
    forget: (id) => {
      states.delete(id);
      save(id, null);
    },
  };
}
