// 煞車痕跡面板：速度 + 油門 + 煞車三線疊圖，用於分析進出彎技術

<script lang="ts" setup>
import { computed, ref, watch, onUnmounted } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { chartFps } from '../../composables/useChartSettings'

const props = defineProps<{ telemetry: Telemetry }>()

const speedKph = computed(() => props.telemetry.SpeedMps * 3.6)
const throttle = computed(() => Math.min(Math.round(props.telemetry.Accel / 255 * 100), 100))
const brake    = computed(() => Math.min(Math.round(props.telemetry.Brake / 255 * 100), 100))

// ── SVG 線圖 ──────────────────────────────────────────────────────────────
const CHART_LEN = 120
const CW = 200
const CH = 60
const STEP_W = CW / (CHART_LEN - 1)

const spdArr = ref<number[]>(Array(CHART_LEN + 1).fill(0))
const thrArr = ref<number[]>(Array(CHART_LEN + 1).fill(0))
const brkArr = ref<number[]>(Array(CHART_LEN + 1).fill(0))
const spdMax = ref(1)

function makePoints(arr: number[], max: number, h: number): string {
  const m = max || 1
  return arr.map((v, i) => `${((i - 1) * STEP_W).toFixed(1)},${(h - (v / m) * (h - 2)).toFixed(1)}`).join(' ')
}

const spdPoints = computed(() => makePoints(spdArr.value, spdMax.value, CH))
const thrPoints = computed(() => makePoints(thrArr.value, 100, CH))
const brkPoints = computed(() => makePoints(brkArr.value, 100, CH))

const chartGroup = ref<SVGGElement | null>(null)
let _rafId = 0
let _animStart = 0
let _intervalMs = 33
let _lastPushMs = 0

function animFrame() {
  const elapsed = performance.now() - _animStart
  const t = Math.min(elapsed / _intervalMs, 1)
  const x = STEP_W * (1 - t)
  if (chartGroup.value) {
    if (x > 0.01) chartGroup.value.setAttribute('transform', `translate(${x.toFixed(2)},0)`)
    else chartGroup.value.removeAttribute('transform')
  }
  if (t < 1) { _rafId = requestAnimationFrame(animFrame) } else { _rafId = 0 }
}

watch(
  () => props.telemetry.TimestampMS,
  () => {
    const now = performance.now()
    if (now - _lastPushMs < 1000 / chartFps.value) return
    _intervalMs = _lastPushMs > 0 ? Math.max(now - _lastPushMs, 16) : _intervalMs
    _lastPushMs = now

    const spd = speedKph.value
    if (spd > spdMax.value) spdMax.value = spd
    spdArr.value = [...spdArr.value.slice(1), spd]
    thrArr.value = [...thrArr.value.slice(1), throttle.value]
    brkArr.value = [...brkArr.value.slice(1), brake.value]

    if (_rafId) cancelAnimationFrame(_rafId)
    _animStart = now
    _rafId = requestAnimationFrame(animFrame)
  }
)

onUnmounted(() => { if (_rafId) cancelAnimationFrame(_rafId) })

const showSpd = ref(true)
const showThr = ref(true)
const showBrk = ref(true)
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
      <svg :viewBox="`0 0 ${CW} ${CH}`" preserveAspectRatio="none" style="width:100%;height:100%;display:block">
        <defs>
          <clipPath id="trc-clip">
            <rect :x="0" :y="0" :width="CW" :height="CH" />
          </clipPath>
        </defs>
        <line v-for="yf in [0.25, 0.5, 0.75]" :key="yf"
          x1="0" :y1="CH * yf" :x2="CW" :y2="CH * yf"
          stroke="#0d1a26" stroke-width="0.5"/>
        <g ref="chartGroup" clip-path="url(#trc-clip)">
          <polyline v-if="showBrk" :points="brkPoints" fill="none" stroke="#ff4757" stroke-width="1" opacity="0.9"/>
          <polyline v-if="showThr" :points="thrPoints" fill="none" stroke="#2ed573" stroke-width="1" opacity="0.9"/>
          <polyline v-if="showSpd" :points="spdPoints" fill="none" stroke="#60a5fa" stroke-width="1.2"/>
        </g>
      </svg>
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
</style>
