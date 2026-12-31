import { useLocalStorage } from "@vueuse/core";
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  toRaw,
  watch,
} from "vue";
import { monitorStats, recordRenewal } from "@/composables/monitorStats";
import { useTokenStore } from "@/stores/tokenStore";
import { createBottleMonitor } from "@/utils/batch/autoBottle";
import {
  onBottleTime,
  publishBottleTime,
  withBottleLock,
} from "@/utils/bottleTasks";

export const bottleIds = useLocalStorage("xyzw:bottle-monitor:v1", []);
export const bottleStates = reactive(new Map());
export const bottleTime = ref(Math.floor(Date.now() / 1000));
export const bottlePaused = ref(new Set());
export const bottleDeadlines = reactive(new Map());
export const bottleLog = ref(null);
const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const key = (id) => `xyzw:bottle-state:v1:${id}`;
const monitor = createBottleMonitor({
  now,
  sleep,
  states: bottleStates,
  confirmed: (id, stop) => publishBottleTime(id, stop, true),
  save(id, state) {
    try {
      if (!state) localStorage.removeItem(key(id));
      else localStorage.setItem(key(id), JSON.stringify(state));
    } catch {
      /* Monitoring continues in memory when storage is full. */
    }
  },
  report(id, status, type) {
    const state = bottleStates.get(id);
    if (state) state.status = status;
    if (type) bottleLog.value = { id, status, type };
  },
});

function restore(id) {
  try {
    const state = JSON.parse(localStorage.getItem(key(id)));
    if (state && Number.isFinite(state.next)) {
      bottleStates.set(id, state);
      if (state.deadline != null) bottleDeadlines.set(id, state.deadline);
    }
  } catch {
    /* Re-query the server for a damaged snapshot. */
  }
}
export const retryBottle = (id) => monitor.retry(id);

export function useBottleMonitor() {
  const store = useTokenStore();
  const accounts = computed(() =>
    store.gameTokens.filter((t) => bottleIds.value.includes(t.id)),
  );
  const unsubscribe = onBottleTime((id, stop, renewed) => {
    if (renewed) recordRenewal(id);
    bottleDeadlines.set(id, stop);
    if (bottleIds.value.includes(id)) monitor.sync(id, stop, renewed);
  });
  watch(() => store.gameTokens.map(t=>t.id), ids => {
    const current = new Set(ids);
    for (const id of Object.keys(monitorStats.value)) {
      if (!current.has(id)) delete monitorStats.value[id];
    }
  }, {immediate:true});
  let active = false;
  let timer;
  async function inspect(account, run, enabled) {
    const { id } = account;
    let owned;
    if (store.getWebSocketStatus(id) !== "connected") {
      const client = await store.createWebSocketConnection(
        id,
        account.token,
        account.wsUrl,
        store.wsConnections[id] ?? null,
      );
      if (!client || toRaw(store.getWebSocketClient(id)) !== toRaw(client))
        throw new Error("connection unavailable");
      owned = store.wsConnections[id];
    }
    try {
      const until = Date.now() + 10000;
      while (
        store.getWebSocketStatus(id) === "connecting" &&
        Date.now() < until &&
        enabled()
      )
        await sleep(250);
      if (!enabled()) return;
      if (store.getWebSocketStatus(id) !== "connected")
        throw new Error("offline");
      await run((cmd) => store.sendMessageWithPromise(id, cmd, {}, 8000));
    } finally {
      if (owned && store.selectedToken?.id !== id)
        await store.closeWebSocketConnection(id, owned);
    }
  }
  async function tick() {
    bottleTime.value = now();
    if (!active || !navigator.onLine) return;
    for (const account of accounts.value) {
      const { id } = account;
      const enabled = () =>
        active &&
        !bottlePaused.value.has(id) &&
        navigator.onLine &&
        accounts.value.some((t) => t.id === id);
      if (
        !enabled() ||
        !monitor.due(id) ||
        store.getWebSocketStatus(id) === "connecting"
      )
        continue;
      // Do not let a slow/offline account hold up the other accounts.
      withBottleLock(
        id,
        () => monitor.check(id, (fn) => inspect(account, fn, enabled), enabled),
        true,
      ).catch(() => {
        /* The next tick will retry a failed browser lock. */
      });
    }
  }
  watch(
    accounts,
    (list, old = []) => {
      for (const t of old)
        if (!list.some((a) => a.id === t.id)) monitor.forget(t.id);
      for (const t of list) if (!bottleStates.has(t.id)) restore(t.id);
      tick();
    },
    { immediate: true },
  );
  // Other tabs may have completed a check while holding the account lock.
  function syncState(event) {
    const account = accounts.value.find((t) => key(t.id) === event.key);
    if (account && event.newValue) restore(account.id);
  }
  const events = ["online", "pageshow", "focus"];
  onMounted(() => {
    active = true;
    window.addEventListener("storage", syncState);
    timer = setInterval(tick, 1000);
    for (const event of events) window.addEventListener(event, tick);
    document.addEventListener("visibilitychange", tick);
    tick();
  });
  onBeforeUnmount(() => {
    active = false;
    unsubscribe();
    window.removeEventListener("storage", syncState);
    clearInterval(timer);
    for (const event of events) window.removeEventListener(event, tick);
    document.removeEventListener("visibilitychange", tick);
  });
}
