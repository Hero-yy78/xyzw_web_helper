<template>
  <main class="watchdesk">
    <div class="workspace">
      <header class="heading">
        <div>
          <h1>挂机监控</h1>
          <p class="live">
            <i :class="{ offline: !network }" />{{
              network ? "本机实时监测" : "网络已断开"
            }}<span>·</span>{{ clock(now) }}
          </p>
        </div>
        <div class="tools">
          <button
            class="btn"
            :disabled="!retryIds.length || !network"
            @click="retry(retryIds)"
          >
            <RefreshOutline />重试续杯{{
              retryIds.length ? ` (${retryIds.length})` : ""
            }}
          </button>
          <router-link class="btn primary" to="/admin/batch-daily-tasks"
            ><CalendarOutline />批量日常</router-link
          >
        </div>
      </header>
      <section class="metrics" aria-label="监控概览">
        <button
          v-for="m in metrics"
          :key="m.key"
          class="metric"
          :class="[m.key, { chosen: filter === m.key }]"
          :aria-pressed="filter === m.key"
          @click="filter = filter === m.key ? 'all' : m.key"
        >
          <span class="symbol"><component :is="m.icon" /></span>
          <span class="label">{{ m.title }}</span
          ><strong>{{ m.count }}</strong>
        </button>
      </section>
      <section class="board">
        <div class="bar">
          <h2>
            {{ metrics.find((m) => m.key === filter)?.title
            }}<small>{{ rows.length }}</small>
          </h2>
          <div class="controls">
            <label class="search"
              ><SearchOutline /><input
                v-model.trim="query"
                type="search"
                placeholder="搜索账号、区服或备注"
                aria-label="搜索账号、区服或备注"
            /></label>
            <select v-model="sort" aria-label="账号排序">
              <option value="default">默认排序</option>
              <option value="time">即将到期优先</option>
              <option value="problem">异常优先</option>
              <option value="recent">最近同步优先</option>
            </select>
          </div>
        </div>
        <div class="grid captions">
          <span>账号 / 区服</span><span>连接状态</span><span>盐罐剩余</span
          ><span>今日续杯</span><span>下次续杯</span><span>自动续杯</span
          ><span />
        </div>
        <article
          v-for="r in rows"
          :key="r.id"
          :class="{ expanded: expanded === r.id }"
        >
          <div class="grid entry">
            <button
              class="identity"
              :aria-expanded="expanded === r.id"
              @click="expand(r.id)"
            >
              <span class="avatar" :class="`t${r.hue}`">{{
                Array.from(r.name)[0]
              }}</span>
              <span class="identity-text"
                ><b :title="r.name">{{ r.name }}</b
                ><small
                  >{{ r.server || "区服未知"
                  }}{{ r.remark ? ` · ${r.remark}` : "" }}</small
                ></span
              >
            </button>
            <div class="connection">
              <span
                class="pill"
                :class="{
                  green: r.online,
                  orange: r.invalid || r.label === '连接异常',
                  blue: r.label === '连接中',
                }"
                ><i />{{ r.label }}</span
              >
            </div>
            <div class="timer">
              <small class="mobile">盐罐剩余</small>
              <strong
                :class="{ soon: r.left <= 300 && r.left > 0, dim: !r.left }"
                >{{
                  r.left
                    ? formatBottleTime(r.left)
                    : r.stop === 0
                      ? "已停止"
                      : r.stop
                        ? "已到期"
                        : "--:--:--"
                }}</strong
              >
              <small :class="{ attention: r.problem }">{{ r.note }}</small>
            </div>
            <div class="times">
              <small class="mobile">今日续杯</small>{{ r.count }}
              <small>次</small>
            </div>
            <div class="next">
              <small class="mobile">下次续杯</small>{{ r.next }}
            </div>
            <div class="switch">
              <span class="mobile">自动续杯</span
              ><n-switch
                size="small"
                :value="r.enabled"
                :aria-label="`${r.name} 自动续杯`"
                @update:value="setEnabled(r.id, $event)"
              />
            </div>
            <button
              class="expand"
              :aria-label="`${(expanded === r.id ? '收起' : '查看') + r.name}详情`"
              :aria-expanded="expanded === r.id"
              @click="expand(r.id)"
            >
              <ChevronDownOutline />
            </button>
          </div>
          <div v-if="expanded === r.id" class="detail">
            <div><small>最近同步角色</small>{{ stamp(r.seen) }}</div>
            <div><small>最近续杯成功</small>{{ stamp(r.renewed) }}</div>
            <div><small>今日日常进度</small>{{ r.daily }}</div>
            <div>
              <small>下一项定时计划</small
              >{{
                r.schedule
                  ? `${stamp(+r.schedule.date)} · ${r.schedule.name}`
                  : "暂无计划"
              }}
            </div>
            <div v-if="r.problem" class="reason">
              <AlertCircleOutline />{{
                r.invalid
                  ? "登录凭证失效，请到账号管理重新登录"
                  : r.state?.failures
                    ? r.state.status
                    : "当前连接异常，请检查网络和登录状态"
              }}
              <button
                v-if="r.retryable"
                class="btn"
                :disabled="!network"
                @click="retry([r.id])"
              >
                立即重试
              </button>
              <router-link v-else class="btn" to="/tokens"
                >账号管理</router-link
              >
            </div>
          </div>
        </article>
        <div v-if="!rows.length" class="empty">
          <SearchOutline /><b>{{
            !accounts.length
              ? "尚未添加账号"
              : query
                ? "没有匹配的账号"
                : filter === "problem"
                  ? "当前没有异常账号"
                  : "该分类暂无账号"
          }}</b>
          <router-link v-if="!accounts.length" to="/tokens"
            >添加账号</router-link
          >
          <button
            v-else
            class="btn"
            @click="
              query = '';
              filter = 'all';
            "
          >
            查看全部
          </button>
        </div>
        <footer>
          <span>共 {{ rows.length }} 个账号 · 今日续杯 {{ total }} 次</span
          ><span>点击账号查看日常进度与定时计划</span>
        </footer>
      </section>
      <p class="hint">
        <InformationCircleOutline />
        <span>
          <b>{{ activePlan ? `正在执行 · ${activePlan}` : schedulerReady ? `全局调度中 · ${tasks.filter(t => t.enabled).length} 个启用计划` : "调度器加载中" }}</b>
          续杯与定时任务可跨页面运行。请保持网页打开和电脑唤醒。
          <router-link to="/admin/batch-daily-tasks">管理计划 →</router-link>
        </span>
      </p>
    </div>
  </main>
</template>

<script setup>
import {
  AlertCircleOutline,
  CalendarOutline,
  ChevronDownOutline,
  InformationCircleOutline,
  PeopleOutline,
  RefreshOutline,
  SearchOutline,
  TimerOutline,
  WifiOutline,
} from "@vicons/ionicons5";
import { useOnline } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { activePlan, schedulerReady, scheduledPlans as tasks } from "@/composables/batchRuntime";
import { monitorStats } from "@/composables/monitorStats";
import {
  bottleDeadlines,
  bottleIds,
  bottlePaused,
  bottleStates,
  bottleTime as now,
  retryBottle,
} from "@/composables/useBottleMonitor";
import { useTokenStore } from "@/stores/tokenStore";
import { formatBottleTime } from "@/utils/batch/autoBottle";
import {
  accountHealth,
  dailySummary,
  dayKey,
  nextSchedules,
} from "@/utils/monitorData";

const store = useTokenStore();
const network = useOnline();
const filter = ref("all");
const query = ref("");
const sort = ref("default");
const expanded = ref(null);
const minute = computed(() => Math.floor(now.value / 60));
const schedules = ref(new Map());
watch(
  [tasks, minute],
  () => {
    schedules.value = nextSchedules(tasks.value);
  },
  { immediate: true, deep: true },
);
const clock = (seconds) =>
  new Date(seconds * 1000).toLocaleTimeString("zh-CN", { hour12: false });
function stamp(ms) {
  if (!ms) return "暂无记录";
  const d = new Date(ms);
  return `${dayKey(ms) === dayKey(now.value * 1000) ? "今天" : `${d.getMonth() + 1}/${d.getDate()}`} ${clock(ms / 1000)}`;
}
function expand(id) {
  expanded.value = expanded.value === id ? null : id;
}
function setEnabled(id, on) {
  bottleIds.value = on
    ? [...new Set([...bottleIds.value, id])]
    : bottleIds.value.filter((x) => x !== id);
}
function retry(ids) {
  for (const id of ids) retryBottle(id);
  filter.value = "all";
}
const accounts = computed(() =>
  store.gameTokens.map((t, index) => {
    const { id } = t;
    const state = bottleStates.get(id);
    const data = monitorStats.value[id] || {};
    const enabled = bottleIds.value.includes(id);
    const health = accountHealth(store.wsConnections[id], state, enabled);
    const stop = bottleDeadlines.get(id) ?? state?.deadline;
    const left = Math.max(0, (stop || 0) - now.value);
    const paused = bottlePaused.value.has(id);
    const note =
      health.problem ||
      (!enabled
        ? "未开启"
        : !network.value
          ? "网络已断开"
          : paused
            ? "批量任务中"
            : state?.status || "等待检查");
    const next = !enabled
      ? "—"
      : health.invalid || state?.paused
        ? "已暂停"
        : paused || !network.value
          ? "等待恢复"
          : state?.failures
            ? `重试 ${formatBottleTime(state.next - now.value)}`
            : !left
              ? "—"
              : left <= 300
                ? "即将续杯"
                : stamp((stop - 300) * 1000);
    return {
      id,
      name: t.name || "未命名账号",
      server: t.server,
      remark: t.remark,
      hue: index % 5,
      ...health,
      state,
      enabled,
      stop,
      left,
      note,
      next,
      seen: data.seen,
      renewed: data.renewedAt || state?.lastSuccess * 1000,
      daily: dailySummary(data, now.value),
      schedule: schedules.value.get(id),
      count: data.day === dayKey(now.value * 1000) ? data.count || 0 : 0,
    };
  }),
);
const metrics = computed(() => [
  {
    key: "all",
    icon: PeopleOutline,
    title: "全部账号",
    count: accounts.value.length,
  },
  {
    key: "online",
    icon: WifiOutline,
    title: "在线账号",
    count: accounts.value.filter((r) => r.online).length,
  },
  {
    key: "enabled",
    icon: TimerOutline,
    title: "自动续杯",
    count: accounts.value.filter((r) => r.enabled).length,
  },
  {
    key: "problem",
    icon: AlertCircleOutline,
    title: "需要处理",
    count: accounts.value.filter((r) => r.problem).length,
  },
]);
const retryIds = computed(() =>
  accounts.value.filter((r) => r.retryable).map((r) => r.id),
);
const rows = computed(() => {
  const result = accounts.value.filter(
    (r) =>
      (filter.value === "all" || r[filter.value]) &&
      [r.name, r.server, r.remark].some((v) =>
        String(v || "")
          .toLowerCase()
          .includes(query.value.toLowerCase()),
      ),
  );
  if (sort.value === "time")
    result.sort((a, b) => (a.left || Infinity) - (b.left || Infinity));
  if (sort.value === "problem")
    result.sort((a, b) => Number(!!b.problem) - Number(!!a.problem));
  if (sort.value === "recent")
    result.sort((a, b) => (b.seen || 0) - (a.seen || 0));
  return result;
});
const total = computed(() => rows.value.reduce((sum, r) => sum + r.count, 0));
</script>
<style scoped lang="scss">
.watchdesk {
  --paper: #fff;
  --bg: #f3f6fb;
  --ink: #192540;
  --muted: #64738b;
  --rule: #e4e9f2;
  --sub: #f8faff;
  --blue: #425bd7;
  --light: #ebefff;
  background:
    radial-gradient(ellipse at 86% 0, #778aff13, transparent 50%), var(--bg);
  color: var(--ink);
  min-height: calc(100dvh - 64px);
  padding: 34px clamp(18px, 4vw, 70px);
  font-size: 14px;
  line-height: 1.5;
}
html[data-theme="dark"] .watchdesk {
  --paper: #202735;
  --bg: #121824;
  --ink: #edf2ff;
  --muted: #a4b2cc;
  --rule: #344055;
  --sub: #252f42;
  --blue: #a5bbff;
  --light: #303e65;
}
.workspace {
  max-width: 1320px;
  margin: auto;
}
.watchdesk * {
  box-sizing: border-box;
}
h1,
h2,
p {
  margin: 0;
}
h1 {
  font-size: 28px;
  font-weight: 720;
  letter-spacing: -0.5px;
}
h2 {
  font-size: 17px;
  display: flex;
  align-items: center;
  gap: 10px;
}
h2 small {
  background: var(--bg);
  border-radius: 7px;
  padding: 2px 8px;
}
button,
select,
input {
  appearance: none;
  background: none;
  border: 0;
  font: inherit;
  padding: 0;
  cursor: pointer;
}
button:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
button:focus-visible,
a:focus-visible,
select:focus-visible,
.search:focus-within {
  outline: 2px solid var(--blue);
  outline-offset: 2px;
}
svg {
  width: 18px;
  height: 18px;
  flex: none;
}
.heading,
.bar,
footer,
.tools,
.controls,
.identity,
.live,
.btn,
.pill,
.search,
.hint,
.reason,
.switch,
.expand {
  display: flex;
  align-items: center;
  gap: 10px;
}
.heading,
.bar,
footer {
  justify-content: space-between;
}
.live,
small,
.hint,
footer,
.captions {
  font-size: 12px;
  color: var(--muted);
}
.live {
  font-size: 13px;
  margin-top: 4px;
  font-variant-numeric: tabular-nums;
}
i {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}
.live i {
  margin-left: 3px;
  background: #11b381;
  box-shadow: 0 0 0 4px #11b3811a;
}
.live .offline {
  background: #e6842c;
  box-shadow: none;
}
.btn,
select,
.search {
  height: 38px;
  border: 1px solid var(--rule);
  border-radius: 9px;
  background: var(--paper);
  padding: 0 14px;
  text-decoration: none;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  justify-content: center;
  gap: 7px;
}
.btn:enabled:hover,
a.btn:hover,
select:hover,
.expand:hover {
  border-color: var(--blue);
  color: var(--blue);
}
a.primary,
a.primary:hover {
  background: #465fde;
  color: white;
  border-color: transparent;
  box-shadow: 0 3px 7px #475ed425;
}
a.primary:hover {
  background: #364dc4;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin: 24px 0;
}
.metric,
.board {
  background: var(--paper);
  border-radius: 16px;
  border: 1px solid var(--rule);
  box-shadow: 0 4px 12px #263c6406;
}
.metric {
  display: grid;
  grid-template-columns: 1fr auto;
  text-align: left;
  gap: 4px;
  align-items: center;
  padding: 20px 24px;
  transition:
    box-shadow 0.2s,
    border-color 0.2s;
}
.metric:hover,
.metric.chosen {
  border-color: var(--blue);
  box-shadow: 0 0 0 2px var(--light);
}
.label {
  font-weight: 500;
  color: var(--muted);
  font-size: 14px;
}
.metric strong {
  font: 700 32px/1.2 system-ui;
}
.symbol,
.avatar,
.expand {
  display: grid;
  place-items: center;
}
.symbol {
  grid-column: 2;
  grid-row: 1/3;
  width: 46px;
  height: 46px;
  border-radius: 15px;
}
.symbol svg {
  width: 25px;
  height: 25px;
}
.all .symbol,
.t0,
.blue {
  background: #ebefff;
  color: #415bd4;
}
.online .symbol,
.t1,
.green {
  background: #e1f8ef;
  color: #087958;
}
.enabled .symbol,
.t2 {
  background: #f1eaff;
  color: #7840cc;
}
.problem .symbol,
.t3,
.orange {
  background: #fff0de;
  color: #af5614;
}
.t4 {
  background: #ffebf1;
  color: #ab426a;
}
.board {
  overflow: hidden;
}
.bar {
  padding: 21px 24px;
}
.search {
  color: var(--muted);
  padding: 0 10px;
}
input {
  width: 194px;
  outline: none;
  cursor: text;
  color: var(--ink);
}
select {
  appearance: auto;
  color: var(--muted);
  padding: 0 8px;
}
.grid {
  display: grid;
  grid-template-columns:
    minmax(150px, 1.8fr)
    1fr 1.25fr 0.85fr 1.35fr 0.8fr 28px;
  align-items: center;
  padding: 0 24px;
  gap: 14px;
}
.captions {
  background: var(--sub);
  height: 44px;
  border-top: 1px solid var(--rule);
}
article,
footer {
  border-top: 1px solid var(--rule);
}
.entry {
  min-height: 86px;
  padding-block: 14px;
}
.entry:hover,
.expanded {
  background: var(--sub);
}
.identity {
  text-align: left;
  gap: 12px;
  min-width: 0;
}
.identity:hover b,
.hint a {
  color: var(--blue);
}
.avatar {
  border-radius: 12px;
  width: 40px;
  height: 40px;
  flex: none;
  font-weight: 650;
  font-size: 17px;
}
.identity-text {
  min-width: 0;
}
.identity b,
.identity small,
.timer small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.identity small,
.timer small {
  margin-top: 3px;
}
.pill {
  border-radius: 20px;
  width: max-content;
  font-size: 12px;
  font-weight: 550;
  padding: 4px 10px;
  gap: 6px;
}
.pill:not(.green, .blue, .orange) {
  color: var(--muted);
  background: var(--bg);
}
.pill i {
  width: 6px;
  height: 6px;
}
.timer strong {
  font:
    600 18px/1.25 Menlo,
    monospace;
  color: var(--blue);
}
.timer .dim {
  color: var(--muted);
}
.timer .attention,
.timer .soon {
  color: #cc741e;
}
.next,
.times {
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.expand {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  color: var(--muted);
}
.expanded .expand svg {
  transform: rotate(180deg);
}
.detail {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  padding: 16px 24px;
  gap: 18px;
  border-top: 1px dashed var(--rule);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.detail small {
  display: block;
  margin-bottom: 3px;
}
.reason {
  grid-column: 1/-1;
  color: var(--ink);
}
.reason .btn {
  height: 30px;
}
footer {
  padding: 15px 24px;
}
.hint {
  margin: 16px 2px;
  align-items: flex-start;
  gap: 6px;
}
.empty {
  display: grid;
  gap: 12px;
  justify-items: center;
  padding: 44px;
  color: var(--muted);
}
.empty svg {
  width: 30px;
  height: 30px;
}
.mobile,
.timer .mobile {
  display: none;
}
@media (max-width: 1000px) {
  .watchdesk {
    padding: 20px 14px;
    min-height: calc(100dvh - 56px);
  }
  .metric {
    padding: 14px;
  }
  .metrics {
    gap: 10px;
  }
  .symbol {
    width: 34px;
    height: 34px;
    border-radius: 11px;
  }
  .symbol svg {
    width: 20px;
    height: 20px;
  }
  .grid {
    padding-inline: 14px;
    gap: 8px;
  }
  .next {
    font-size: 12px;
  }
}
@media (max-width: 820px) {
  .metrics,
  .detail {
    grid-template-columns: repeat(2, 1fr);
  }
  .metrics {
    margin: 18px 0;
  }
  .metric {
    border-radius: 12px;
  }
  .metric strong {
    font-size: 25px;
  }
  .label {
    font-size: 12px;
  }
  .bar,
  .heading,
  footer {
    flex-wrap: wrap;
  }
  .bar {
    padding: 16px;
  }
  .controls {
    width: 100%;
  }
  .search {
    flex: 1;
    min-width: 0;
  }
  input {
    width: 100%;
    min-width: 0;
  }
  .captions {
    display: none;
  }
  .entry {
    grid-template-columns: 1.2fr 1fr 1.1fr 26px;
    gap: 12px 6px;
    padding: 16px;
  }
  .identity {
    grid-column: 1/3;
    gap: 8px;
  }
  .avatar {
    width: 34px;
    height: 34px;
  }
  .connection {
    justify-self: end;
  }
  .expand {
    grid-area: 1/4;
  }
  .timer {
    grid-column: 1;
  }
  .timer strong {
    font-size: 15px;
  }
  .timer small {
    white-space: normal;
  }
  .times,
  .next,
  .timer {
    align-self: start;
  }
  .next {
    grid-column: 3/5;
  }
  .mobile,
  .timer .mobile {
    display: block;
    margin: 0 0 6px;
    color: var(--muted);
    font-size: 12px;
  }
  .switch {
    grid-column: 1/-1;
    justify-content: space-between;
    border-top: 1px dashed var(--rule);
    padding-top: 10px;
  }
  .switch span {
    margin: 0;
  }
  .detail,
  footer {
    padding: 14px 16px;
  }
  footer {
    gap: 4px;
  }
  h1 {
    font-size: 23px;
  }
  .tools .btn {
    padding: 0 10px;
  }
  .reason {
    flex-wrap: wrap;
  }
}
html[data-theme="dark"] .watchdesk {
  .symbol :deep(*),
  .symbol svg {
    color: inherit !important;
  }
  .all .symbol,
  .t0,
  .blue {
    background: #273964;
    color: #acc6ff !important;
  }
  .online .symbol,
  .t1,
  .green {
    background: #123e39;
    color: #7ce3bf !important;
  }
  .enabled .symbol,
  .t2 {
    background: #413063;
    color: #d0b6ff !important;
  }
  .problem .symbol,
  .t3,
  .orange {
    background: #4b311f;
    color: #ffc282 !important;
  }
  .t4 {
    background: #503048;
    color: #ffaec7 !important;
  }
  .timer .attention,
  .timer .soon {
    color: #ffc282;
  }
  .pill i {
    color: inherit;
  }
  select {
    color-scheme: dark;
  }
}
</style>
