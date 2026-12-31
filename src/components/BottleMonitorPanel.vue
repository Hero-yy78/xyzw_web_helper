<template>
  <details class="bottle-monitor">
    <summary>
      <span class="symbol"
        ><svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M20 10a8 8 0 0 0-14-3L4 9m0-5v5h5m-5 5a8 8 0 0 0 14 3l2-2m0 5v-5h-5"
          />
          <path d="M12 8v4l2 1" /></svg
      ></span>
      <b>盐罐自动续杯</b>
      <span class="count"
        >已启用 {{ bottleAccounts.length }} / {{ tokens.length }}</span
      >
      <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </summary>
    <div class="toolbar">
      <span>剩余 <b>5 分钟</b> 自动续杯</span>
      <n-popover
        trigger="click"
        placement="bottom"
        :style="{ maxWidth: 'min(280px, 75vw)' }"
      >
        <template #trigger
          ><button type="button" class="help" aria-label="查看续杯说明">
            ?
          </button></template
        >
        保持网页打开即可跨页面运行。执行批量任务时仅暂停所选账号的检查。离线账号将自动连接，可能影响游戏在线状态。
      </n-popover>
      <div class="controls">
        <button
          class="enable"
          type="button"
          :disabled="!selectedTokens.length"
          @click="enableSelectedBottles"
        >
          开启已选{{
            selectedTokens.length ? ` (${  selectedTokens.length  })` : ""
          }}
        </button>
        <button
          type="button"
          :disabled="!bottleAccounts.length"
          @click="bottleIds = []"
        >
          全部关闭
        </button>
      </div>
    </div>
    <div class="accounts">
      <div v-for="account in tokens" :key="account.id" class="bottle-row">
        <div class="identity">
          <b>{{ account.name }}</b>
          <small v-if="account.server">{{ account.server }}</small>
          <small
            v-if="
              bottleIds.includes(account.id) &&
              bottleStates.get(account.id)?.lastSuccess
            "
            >上次续杯
            {{
              new Date(
                bottleStates.get(account.id).lastSuccess * 1000,
              ).toLocaleString()
            }}</small
          >
        </div>
        <template v-if="bottleIds.includes(account.id)">
          <div class="timer">
            剩余 <strong>{{ remaining(account.id) }}</strong>
          </div>
          <div class="state">
            <span class="badge" :class="tone(account.id)">{{
              status(account.id)
            }}</span>
            <n-button
              v-if="bottleStates.get(account.id)?.failures"
              size="tiny"
              @click="retryBottle(account.id)"
              >立即重试</n-button
            >
          </div>
        </template>
        <span v-else class="off">未开启</span>
        <n-switch
          class="toggle"
          size="small"
          :aria-label="`${account.name  } 自动续杯`"
          :value="bottleIds.includes(account.id)"
          @update:value="toggleBottle(account.id, $event)"
        />
      </div>
      <div v-if="!tokens.length" class="empty">
        添加游戏账号后即可开启自动续杯
      </div>
    </div>
  </details>
</template>
<script setup>
import { computed } from "vue";
import {
  bottleIds,
  bottlePaused,
  bottleStates,
  bottleTime,
  retryBottle,
} from "@/composables/useBottleMonitor";
import { formatBottleTime } from "@/utils/batch/autoBottle";
const props = defineProps({
  tokens: { type: Array, required: true },
  selectedTokens: { type: Array, required: true },
});
const bottleAccounts = computed(() =>
  props.tokens.filter((t) => bottleIds.value.includes(t.id)),
);
function remaining(id) {
  const deadline = bottleStates.get(id)?.deadline;
  return deadline ? formatBottleTime(deadline - bottleTime.value) : "--:--:--";
}
function status(id) {
  const state = bottleStates.get(id);
  if (state?.paused) return state.status;
  if (bottlePaused.value.has(id)) return "批量任务中，暂缓检查";
  if (!navigator.onLine) return "离线，等待网络恢复";
  if (state?.failures)
    return `失败 ${state.failures} 次，重试倒计时 ${formatBottleTime(
      state.next - bottleTime.value,
    )}`;
  return state?.status || "等待检查";
}
function tone(id) {
  const state = bottleStates.get(id);
  if (state?.failures || !navigator.onLine) return "warning";
  return !bottlePaused.value.has(id) && state?.deadline ? "active" : "";
}
function toggleBottle(id, on) {
  bottleIds.value = on
    ? [...new Set([...bottleIds.value, id])]
    : bottleIds.value.filter((x) => x !== id);
}
function enableSelectedBottles() {
  bottleIds.value = [...new Set([...bottleIds.value, ...props.selectedTokens])];
}
</script>
<style scoped>
.bottle-monitor {
  --paper: #fff;
  --ink: #202b42;
  --muted: #596780;
  --rule: #e4e9f2;
  --wash: #f6f8fc;
  --accent: #3856c9;
  --tint: #edf1ff;
  container-type: inline-size;
  flex: 1 1 100%;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  border: 1px solid var(--rule);
  border-radius: 14px;
  background: var(--paper);
  color: var(--ink);
  box-shadow: 0 3px 12px #18276012;
  font-size: 14px;
  line-height: 1.5;
}
html[data-theme="dark"] .bottle-monitor {
  --paper: #202533;
  --ink: #edf1ff;
  --muted: #b8c2d6;
  --rule: #394156;
  --wash: #292f40;
  --accent: #adc1ff;
  --tint: #303e68;
}
summary,
.toolbar,
.controls,
.state,
.badge,
.timer {
  display: flex;
  align-items: center;
  gap: 8px;
}
summary {
  padding: 14px 18px;
  cursor: pointer;
  list-style: none;
  user-select: none;
}
summary::-webkit-details-marker {
  display: none;
}
summary b {
  font-size: 16px;
}
svg {
  width: 21px;
  height: 21px;
  stroke: currentColor;
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
  fill: none;
}
.symbol {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  color: var(--accent);
  background: var(--tint);
}
.chevron {
  margin-left: auto;
  color: var(--muted);
  width: 18px;
}
details[open] .chevron {
  transform: rotate(180deg);
}
.count,
.badge {
  font-size: 12px;
  border-radius: 20px;
  padding: 3px 10px;
  background: var(--tint);
  color: var(--accent);
  font-weight: 600;
}
.toolbar {
  padding: 10px 18px;
  background: var(--wash);
  border-block: 1px solid var(--rule);
  flex-wrap: wrap;
  color: var(--muted);
  font-size: 13px;
}
.toolbar b {
  color: var(--ink);
}
.controls {
  margin-left: auto;
}
.toolbar button {
  background: var(--paper);
  color: var(--muted);
  font: inherit;
  border: 1px solid var(--rule);
  border-radius: 7px;
  padding: 5px 12px;
  cursor: pointer;
}
.toolbar .help {
  padding: 0;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  font-size: 12px;
  line-height: 15px;
  border-color: currentColor;
}
.toolbar .enable {
  background: var(--tint);
  color: var(--accent);
  border-color: transparent;
}
.toolbar button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.toolbar button:enabled:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.accounts {
  padding: 0 18px;
  max-height: 375px;
  overflow: auto;
}
.bottle-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(90px, auto) auto;
  align-items: center;
  gap: 14px;
  padding: 15px 0;
}
.bottle-row + .bottle-row {
  border-top: 1px solid var(--rule);
}
.identity {
  min-width: 0;
  overflow-wrap: anywhere;
}
.identity small {
  display: block;
  color: var(--muted);
  font-size: 12px;
  margin-top: 2px;
}
.timer,
.off,
.empty {
  color: var(--muted);
  font-size: 12px;
}
.timer strong {
  font:
    600 19px/1.2 ui-monospace,
    Menlo,
    monospace;
  color: var(--accent);
}
.state {
  flex-wrap: wrap;
  max-width: 220px;
}
.badge {
  gap: 6px;
  background: var(--wash);
  color: var(--muted);
}
.badge::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex: none;
}
.active {
  background: #e3f8ef;
  color: #08734f;
}
.warning {
  background: #fff1d8;
  color: #904d08;
}
.off {
  grid-column: 3;
}
.toggle {
  grid-column: 4;
  justify-self: end;
}
.empty {
  text-align: center;
  padding: 22px;
}
@container (max-width:620px) {
  .bottle-row {
    grid-template-columns: 1fr auto;
    gap: 9px;
  }
  .toggle {
    grid-area: 1/2;
  }
  .timer,
  .state,
  .off {
    grid-column: 1/-1;
  }
  .state {
    max-width: none;
  }
  .controls {
    width: 100%;
    margin: 0;
  }
  .controls button {
    flex: 1;
  }
  summary,
  .toolbar,
  .accounts {
    padding-inline: 12px;
  }
  summary b {
    font-size: 14px;
  }
  .count {
    padding: 3px 7px;
  }
}
</style>
