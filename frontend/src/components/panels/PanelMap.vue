//賽道地圖面板，顯示賽道位置、賽道圖、賽道上車輛位置等資訊
//引用 TrackMap.vue 來顯示賽道地圖，並將 telemetry 資料傳遞給 TrackMap.vue 以顯示車輛位置等資訊

<script lang="ts" setup>
import TrackMap from '../TrackMap.vue'
import type { Telemetry } from '../../types/telemetry'
defineProps<{ telemetry: Telemetry }>()
</script>

<template>
  <TrackMap :telemetry="telemetry" />
</template>
