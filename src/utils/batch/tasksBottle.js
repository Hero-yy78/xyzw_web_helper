import { performBottleTask, withBottleLock } from "../bottleTasks.js";

export function createTasksBottle(deps) {
  const {
    selectedTokens,
    tokens,
    tokenStatus,
    isRunning,
    shouldStop,
    ensureConnection,
    releaseConnectionSlot,
    tokenStore,
    addLog,
    message,
    currentRunningTokenId,
  } = deps;
  async function run(reset) {
    const ids = [...new Set(selectedTokens.value)];
    if (!ids.length) return;
    const title = reset ? "重置罐子" : "领取盐罐";
    isRunning.value = true;
    shouldStop.value = false;
    try {
      await Promise.all(
        ids.map(async (id) => {
          const name = tokens.value.find((t) => t.id === id)?.name || id;
          const log = (text, type) =>
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${name} · ${title} · ${text}`,
              type,
            });
          tokenStatus.value[id] = "waiting";
          try {
            await withBottleLock(id, async () => {
              if (shouldStop.value) {
                tokenStatus.value[id] = "stopped";
                return;
              }
              tokenStatus.value[id] = "running";
              let owned = false;
              let connection;
              try {
                await ensureConnection(
                  id,
                  2,
                  (value) => {
                    owned = value;
                  },
                  true,
                );
                connection = tokenStore.wsConnections?.[id];
                if (shouldStop.value) {
                  tokenStatus.value[id] = "stopped";
                  return;
                }
                const result = await performBottleTask(
                  id,
                  (cmd) => tokenStore.sendMessageWithPromise(id, cmd, {}, 8000),
                  { reset, claim: !reset },
                );
                tokenStatus.value[id] = "completed";
                log(
                  result.duplicate ? "刚刚已续杯，跳过重复重置" : "完成",
                  "success",
                );
              } finally {
                if (owned) {
                  try {
                    if (connection && tokenStore.selectedToken?.id !== id)
                      await tokenStore.closeWebSocketConnection(id, connection);
                  } finally {
                    releaseConnectionSlot();
                  }
                }
              }
            });
          } catch (error) {
            tokenStatus.value[id] = error.interrupted ? "stopped" : "failed";
            log(error.message, "error");
          }
        }),
      );
    } finally {
      isRunning.value = false;
      currentRunningTokenId.value = null;
    }
    if (ids.some((id) => tokenStatus.value[id] === "failed"))
      message.warning(`${title}有失败项，请查看日志`);
    else message.info(`批量${title}结束`);
  }
  return { resetBottles: () => run(true), batchlingguanzi: () => run(false) };
}
