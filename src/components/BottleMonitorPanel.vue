<template>
  <details class="bottle-monitor">
    <summary>盐罐自动续杯 · 已启用 {{ bottleAccounts.length }} 个账号</summary>
    <p>
      保持应用打开即可跨页面运行，剩余 5
      分钟时重启盐罐机器人。批量任务执行时暂缓检查。离线账号将自动连接，可能影响游戏在线状态。
    </p>
    <n-button
      size="small"
      :disabled="!selectedTokens.length"
      @click="enableSelectedBottles"
      >开启已选账号</n-button
    >
    <n-button
      size="small"
      :disabled="!bottleAccounts.length"
      @click="bottleIds = []"
      >全部关闭</n-button
    >
    <div v-for="account in tokens" :key="account.id" class="bottle-row">
      <n-switch
        size="small"
        :value="bottleIds.includes(account.id)"
        @update:value="toggleBottle(account.id, $event)"
      />
      <span>{{ account.name }} {{ account.server }}</span>
      <template v-if="bottleIds.includes(account.id)">
        <strong>剩余 {{ remaining(account.id) }}</strong>
        <small>{{ status(account.id) }}</small>
        <small v-if="bottleStates.get(account.id)?.lastSuccess"
          >上次续杯
          {{
            new Date(
              bottleStates.get(account.id).lastSuccess * 1000,
            ).toLocaleString()
          }}</small
        >
        <n-button
          v-if="bottleStates.get(account.id)?.failures"
          size="tiny"
          @click="retryBottle(account.id)"
          >立即重试</n-button
        >
      </template>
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
  if (bottlePaused.value) return "批量任务中，暂缓检查";
  if (!navigator.onLine) return "离线，等待网络恢复";
  if (state?.failures)
    return `失败 ${state.failures} 次，重试倒计时 ${formatBottleTime(
      state.next - bottleTime.value,
    )}`;
  return state?.status || "等待检查";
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
  flex: 1 0 100%;
  font-size: 14px;
}
.bottle-monitor summary {
  cursor: pointer;
  font-weight: 600;
}
.bottle-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
  flex-wrap: wrap;
}
.bottle-row strong {
  font-variant-numeric: tabular-nums;
  color: #1677ff;
}
</style>
