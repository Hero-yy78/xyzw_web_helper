import { ref, shallowRef } from "vue";

// The app owns the scheduler; only the presentation target belongs to a route.
export const batchOutlet = shallowRef(null);
export const scheduledPlans = ref([]);
export const schedulerReady = ref(false);
export const activePlan = ref("");
