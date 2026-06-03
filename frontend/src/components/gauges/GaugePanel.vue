// 儀錶樣式的切換容器，根據 gaugeStyle prop 動態渲染 linear / analog / minimal / f1lights 其中一種儀錶
<script lang="ts" setup>
import { computed, type Component } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import GaugeLinear  from './GaugeLinear.vue'
import GaugeAnalog  from './GaugeAnalog.vue'
import GaugeMinimal from './GaugeMinimal.vue'
import GaugeF1      from './GaugeF1.vue'

const GAUGE_MAP: Record<string, Component> = {
  linear:   GaugeLinear,
  analog:   GaugeAnalog,
  minimal:  GaugeMinimal,
  f1lights: GaugeF1,
}

const props = defineProps<{ telemetry: Telemetry; gaugeStyle?: string }>()
const activeGauge = computed(() => GAUGE_MAP[props.gaugeStyle ?? 'linear'] ?? GaugeLinear)
</script>

<template>
  <component :is="activeGauge" :telemetry="telemetry" />
</template>
