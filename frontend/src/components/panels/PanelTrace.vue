// 煞車痕跡面板：速度 + 油門 + 煞車三線疊圖，用於分析進出彎技術

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { useRingBuffer } from '../../composables/useRingBuffer'
import { useChartCanvas } from '../../composables/useChartCanvas'
import { chartFps } from '../../composables/useChartSettings'

const props = defineProps<{ telemetry: Telemetry }>()

const speedKph  = computed(() => props.telemetry.SpeedMps * 3.6)
const throttle  = computed(() => Math.min(Math.round(props.telemetry.Accel  / 255 * 100), 100))
const brake     = computed(() => Math.min(Math.round(props.telemetry.Brake  / 255 * 100), 100))

// ── Rolling chart ─────────────────────────────────────────────────────────
const CHART_LEN = 120
const CW = 200
const CH = 60
const STEP_W = CW / (CHART_LEN - 1)

const spdRing = useRingBuffer(CHART_LEN, () => 0)
const thrRing = useRingBuffer(CHART_LEN, () => 0)
const brkRing = useRingBuffer(CHART_LEN, () => 0)

const spdMax = ref(1)

let _lastPushMs = 0
let _intervalMs = 1000 / 30
watch(
  () => props.telemetry.TimestampMS,
  () => {
    const now = performance.now()
    if (now - _lastPushMs < 1000 / chartFps.value) return
    _intervalMs = _lastPushMs > 0 ? Math.max(now - _lastPushMs, 16) : _intervalMs
    _lastPushMs = now
    const spd = speedKph.value
    if (spd > spdMax.value) spdMax.value = spd
    spdRing.push(spd)
    thrRing.push(throttle.value)
    brkRing.push(brake.value)
  }
)

function getScrollOffset(): number | null {
  if (_lastPushMs === 0) return null
  const elapsed = performance.now() - _lastPushMs
  if (elapsed >= _intervalMs) return null
  return STEP_W * (1 - elapsed / _intervalMs)
}

const canvasEl = ref<HTMLCanvasElement | null>(null)
const preX = Array.from({ length: CHART_LEN }, (_, i) => Math.round((i / (CHART_LEN - 1)) * CW))

const showSpd = ref(true)
const showThr = ref(true)
const showBrk = ref(true)

// redrawKey triggers a canvas redraw when visibility toggles change
const redrawKey = ref(0)
watch([showSpd, showThr, showBrk], () => { redrawKey.value++ })

function drawChart(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.globalAlpha = 1

  // grid
  ctx.lineWidth = 0.5
  ctx.strokeStyle = '#0d1a26'
  for (const yf of [0.25, 0.5, 0.75]) {
    ctx.beginPath(); ctx.moveTo(0, h * yf); ctx.lineTo(w, h * yf); ctx.stroke()
  }

  const wi = spdRing.writeIdx

  if (showBrk.value) {
    const brkBuf = brkRing.buffer
    ctx.globalAlpha = 0.9
    ctx.lineWidth = 1
    ctx.strokeStyle = '#ff4757'
    ctx.beginPath()
    for (let i = 0; i < CHART_LEN; i++) {
      const y = h - (brkBuf[(wi + i) % CHART_LEN] / 100) * (h - 2)
      i === 0 ? ctx.moveTo(preX[i], y) : ctx.lineTo(preX[i], y)
    }
    ctx.stroke()
  }

  if (showThr.value) {
    const thrBuf = thrRing.buffer
    ctx.globalAlpha = 0.9
    ctx.lineWidth = 1
    ctx.strokeStyle = '#2ed573'
    ctx.beginPath()
    for (let i = 0; i < CHART_LEN; i++) {
      const y = h - (thrBuf[(wi + i) % CHART_LEN] / 100) * (h - 2)
      i === 0 ? ctx.moveTo(preX[i], y) : ctx.lineTo(preX[i], y)
    }
    ctx.stroke()
  }

  if (showSpd.value) {
    const spdBuf = spdRing.buffer
    const mxSpd = spdMax.value || 1
    ctx.lineWidth = 1.2
    ctx.strokeStyle = '#60a5fa'
    ctx.beginPath()
    for (let i = 0; i < CHART_LEN; i++) {
      const y = h - (spdBuf[(wi + i) % CHART_LEN] / mxSpd) * (h - 2)
      i === 0 ? ctx.moveTo(preX[i], y) : ctx.lineTo(preX[i], y)
    }
    ctx.stroke()
  }

  ctx.globalAlpha = 1
}

useChartCanvas(canvasEl, CW, CH, drawChart, () => spdRing.version.value + redrawKey.value, getScrollOffset)
</script>

<template>
  <div class="panel flex-panel">
    <div class="panel-title">BRAKE TRACE</div>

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
    </div>

    <div class="chart-legend">
      <span class="leg-spd" :class="{ 'line-off': !showSpd }">— SPD <span class="dim">max {{ spdMax.toFixed(0) }} km/h</span></span>
      <span class="leg-thr" :class="{ 'line-off': !showThr }">— THR</span>
      <span class="leg-brk" :class="{ 'line-off': !showBrk }">— BRK</span>
    </div>

    <div class="chart-wrap">
      <canvas ref="canvasEl" class="chart-svg" />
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
  background: #070a0e;
  border: 1px solid #151e29;
  border-radius: 6px;
  padding: 7px 10px;
}

.stat-lbl {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: #4a6475;
  margin-bottom: 2px;
}

.thr-color { color: #2ed573; }
.brk-color { color: #ff4757; }

.stat-val {
  font-size: 20px;
  font-weight: 800;
  color: #ffffff;
  line-height: 1;
}

.stat-unit {
  font-size: 10px;
  color: #4a6475;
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

.spd-color { color: #60a5fa; }
.leg-spd { color: #60a5fa; }
.leg-thr { color: #2ed573; }
.leg-brk { color: #ff4757; }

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

.chart-svg { width: 100%; height: 100%; display: block; }
</style>
