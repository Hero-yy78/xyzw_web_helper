<template><div :ref="setOutlet" class="batch-outlet"></div></template>
<script setup>
import { batchOutlet } from "@/composables/batchRuntime";
function setOutlet(el) {
  batchOutlet.value = el;
}
</script>
<style scoped>
.batch-outlet {
  display: contents;
}
</style>
