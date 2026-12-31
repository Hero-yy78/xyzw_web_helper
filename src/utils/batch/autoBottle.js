// All times are Unix seconds, as in role.bottleHelpers.helperStopTime.
export function createBottleMonitor({ now, report, sleep }) {
  const states = new Map();
  const busy = new Set();

  async function check(id, connect, enabled) {
    const state = states.get(id) ?? { next: 0 };
    if (busy.has(id) || now() < state.next || !enabled()) return;
    states.set(id, state);
    busy.add(id);
    try {
      await connect(async (send) => {
        const read = async () => {
          const result = await send("role_getroleinfo");
          const stop = Number(result?.role?.bottleHelpers?.helperStopTime);
          if (!Number.isFinite(stop)) throw new Error("missing timer");
          return stop;
        };
        const schedule = (stop) => {
          state.deadline = stop;
          state.next = Math.min(stop - 300, now() + 1800);
          report(
            id,
            `下次检查 ${  new Date(state.next * 1000).toLocaleTimeString()}`,
          );
        };
        const stop = await read();
        if (!enabled()) return;
        if (stop > now() + 300) {
          state.recover = false;
          return schedule(stop);
        }
        // Only catch up a known expiry, never start an initially stopped helper.
        if (
          stop <= now() &&
          !state.recover &&
          !(stop > 0 && state.deadline === stop)
        ) {
          state.deadline = null;
          state.next = now() + 300;
          return report(id, "已停止，等待手动启动");
        }
        if (stop > now()) {
          await send("bottlehelper_stop");
          state.recover = true;
          await sleep(500);
        }
        // Always finish a stop/start pair, even if disabled during the delay.
        await send("bottlehelper_start");
        state.recover = true;
        await sleep(1100);
        const updated = await read();
        if (updated <= now() + 300) throw new Error("renewal not confirmed");
        state.recover = false;
        report(
          id,
          `续杯成功，到期 ${  new Date(updated * 1000).toLocaleString()}`,
          "success",
        );
        schedule(updated);
      });
    } catch {
      state.next = now() + 60;
      report(id, "检查或续杯未确认，1 分钟后重试", "warning");
    } finally {
      busy.delete(id);
    }
  }
  return { check, forget: (id) => states.delete(id) };
}
