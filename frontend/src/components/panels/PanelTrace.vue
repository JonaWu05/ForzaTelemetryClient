// 煞車痕跡面板：速度 + 油門 + 煞車三線疊圖，用於分析進出彎技術

<script lang="ts" setup>
import { THEME } from '../../theme'
import { computed, ref, watch } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { createBuf, BUF_LEN, useCanvasChart, type CanvasSeries } from '../../composables/useCanvasChart'

const props = defineProps<{ telemetry: Telemetry }>()

const speedKph   = computed(() => props.telemetry.SpeedMps * 3.6)
const throttle   = computed(() => Math.min(Math.round(props.telemetry.Accel / 255 * 100), 100))
const brake      = computed(() => Math.min(Math.round(props.telemetry.Brake / 255 * 100), 100))
const horsePower = computed(() => Math.max(0, props.telemetry.Power * 0.00134102))

const spdBuf = createBuf(), thrBuf = createBuf(), brkBuf = createBuf(), hpBuf = createBuf()
let head = 0
const spdMax = ref(1)
const hpMax  = ref(1)

const showSpd = ref(true), showThr = ref(true), showBrk = ref(true), showHp = ref(true)
const canvasEl = ref<HTMLCanvasElement | null>(null)

const series: CanvasSeries[] = [
  {
    buf: brkBuf, head: () => head, color: THEME.danger, lineWidth: 1, opacity: 0.9,
    mapY: (v, ch) => ch - (v / 100) * (ch - 2),
    enabled: () => showBrk.value,
  },
  {
    buf: thrBuf, head: () => head, color: THEME.live, lineWidth: 1, opacity: 0.9,
    mapY: (v, ch) => ch - (v / 100) * (ch - 2),
    enabled: () => showThr.value,
  },
  {
    buf: hpBuf, head: () => head, color: '#fbbf24', lineWidth: 1, opacity: 0.85,
    mapY: (v, ch) => ch - (v / hpMax.value) * (ch - 2),
    enabled: () => showHp.value,
  },
  {
    buf: spdBuf, head: () => head, color: THEME.info, lineWidth: 1.2,
    mapY: (v, ch) => ch - (v / spdMax.value) * (ch - 2),
    enabled: () => showSpd.value,
  },
]

const { tryPush } = useCanvasChart(canvasEl, series)

watch(() => props.telemetry.TimestampMS, () => {
  const now = performance.now()
  if (!tryPush(now)) return

  head = (head + 1) % BUF_LEN

  if (showSpd.value) {
    const spd = speedKph.value
    spdBuf[head] = spd
    if (spd > spdMax.value) spdMax.value = spd
  }
  if (showThr.value) thrBuf[head] = throttle.value
  if (showBrk.value) brkBuf[head] = brake.value
  if (showHp.value) {
    const hp = horsePower.value
    hpBuf[head] = hp
    if (hp > hpMax.value) hpMax.value = hp
  }
})
</script>

<template>
  <div class="panel flex-panel">
    <div class="panel-title">DATA TRACE</div>

    <div class="stats-row">
      <div class="stat-box" :class="{ 'line-off': !showSpd }" @click="showSpd = !showSpd">
        <div class="stat-lbl spd-color">SPD</div>
        <div class="stat-val mono">{{ speedKph.toFixed(0) }}<span class="stat-unit"> km/h</span></div>
      </div>
      <div class="stat-box" :class="{ 'line-off': !showThr }" @click="showThr = !showThr">
        <div class="stat-lbl thr-color">THR</div>
        <div class="stat-val mono">{{ throttle }}<span class="stat-unit">%</span></div>
      </div>
      <div class="stat-box" :class="{ 'line-off': !showBrk }" @click="showBrk = !showBrk">
        <div class="stat-lbl brk-color">BRK</div>
        <div class="stat-val mono">{{ brake }}<span class="stat-unit">%</span></div>
      </div>
      <div class="stat-box" :class="{ 'line-off': !showHp }" @click="showHp = !showHp">
        <div class="stat-lbl hp-color">HP</div>
        <div class="stat-val mono">{{ horsePower.toFixed(0) }}<span class="stat-unit"> hp</span></div>
      </div>
    </div>

    <div class="chart-legend">
      <span class="leg-spd" :class="{ 'line-off': !showSpd }">— SPD <span class="dim">max {{ spdMax.toFixed(0) }} km/h</span></span>
      <span class="leg-thr" :class="{ 'line-off': !showThr }">— THR</span>
      <span class="leg-brk" :class="{ 'line-off': !showBrk }">— BRK</span>
      <span class="leg-hp"  :class="{ 'line-off': !showHp  }">— HP <span class="dim">max {{ hpMax.toFixed(0) }} hp</span></span>
    </div>

    <div class="chart-wrap">
      <canvas ref="canvasEl" style="width:100%;height:100%;display:block" />
    </div>
  </div>
</template>

<style scoped>
.stats-row {
  display: flex;
  gap: 8px;
  flex: 0 0 auto;
}

.stat-box {
  flex: 1;
  background: var(--c-bg-deep);
  border: 1px solid #151e29;
  border-radius: 6px;
  padding: 7px 10px;
}

.stat-lbl {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: var(--c-dim);
  margin-bottom: 2px;
}

.thr-color { color: var(--c-live); }
.brk-color { color: var(--c-danger); }

.stat-val {
  font-size: 20px;
  font-weight: 800;
  color: var(--c-text-bright);
  line-height: 1;
}

.stat-unit {
  font-size: 10px;
  color: var(--c-dim);
  font-weight: 600;
}

.chart-legend {
  display: flex;
  gap: 10px;
  font-size: 9px;
  font-family: 'Consolas', monospace;
  font-weight: 700;
  flex: 0 0 auto;
}

.spd-color { color: var(--c-info); }
.hp-color  { color: #fbbf24; }
.leg-spd { color: var(--c-info); }
.leg-thr { color: var(--c-live); }
.leg-brk { color: var(--c-danger); }
.leg-hp  { color: #fbbf24; }

.line-off { opacity: 0.3; }
.stat-box { cursor: pointer; }

.chart-wrap {
  flex: 1;
  min-height: 0;
  position: relative;
  background: #060a0f;
  border: 1px solid #141e2b;
  border-radius: 6px;
  overflow: hidden;
}
</style>
