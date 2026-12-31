<template>
  <MyCard class="bottle-helper" :status-class="{ active: state.isRunning }">
    <template #icon>
      <img src="/icons/173746572831736.png" alt="盐罐图标" />
    </template>
    <template #title>
      <h3>盐罐机器人</h3>
      <p>剩余时间</p>
    </template>
    <template #badge>
      <span>{{ state.isRunning ? "运行中" : "已停止" }}</span>
    </template>
    <template #default>
      <div class="time-display">
        {{ formatBottleTime(state.remainingTime) }}
      </div>
    </template>
    <template #action>
      <a-button
        type="primary"
        :loading="pending"
        secondary
        size="small"
        block
        @click="handleBottleHelper"
      >
        {{ state.isRunning ? "重启服务" : "启动服务" }}
      </a-button>
    </template>
  </MyCard>
</template>

<script setup>
import { useMessage } from "naive-ui";
import { computed, ref } from "vue";
import { bottleDeadlines, bottleTime } from "@/composables/useBottleMonitor";
import { useTokenStore } from "@/stores/tokenStore";
import { formatBottleTime } from "@/utils/batch/autoBottle";
import { performBottleTask, withBottleLock } from "@/utils/bottleTasks";
import MyCard from "../Common/MyCard.vue";

const tokenStore = useTokenStore();
const message = useMessage();
const pending = ref(false);
const state = computed(() => {
  const stop = bottleDeadlines.get(tokenStore.selectedToken?.id);
  const remainingTime =
    stop == null ? undefined : Math.max(0, stop - bottleTime.value);
  return { remainingTime, isRunning: remainingTime > 0 };
});

async function handleBottleHelper() {
  const id = tokenStore.selectedToken?.id;
  if (!id) return message.warning("请先选择账号");
  if (pending.value) return;
  pending.value = true;
  try {
    const result = await withBottleLock(id, () =>
      performBottleTask(
        id,
        (cmd) => tokenStore.sendMessageWithPromise(id, cmd, {}, 8000),
        {
          reset: true,
          check: () => {
            if (tokenStore.selectedToken?.id !== id)
              throw new Error("已切换账号");
          },
        },
      ),
    );
    message.success(
      result.duplicate ? "刚刚已续杯，无需重复操作" : "盐罐机器人已启动",
    );
  } catch (error) {
    message.warning(error.message || "盐罐操作未确认");
  } finally {
    pending.value = false;
  }
}
</script>

<style scoped lang="scss">
/* 样式遵循全局变量；time-display 样式由 MyCard 统一提供 */
</style>
