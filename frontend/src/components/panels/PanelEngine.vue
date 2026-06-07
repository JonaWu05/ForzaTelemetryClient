//引擎面板，顯示動力、扭矩、增壓和燃油狀態

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { useRingBuffer } from '../../composables/useRingBuffer'
import { useChartCanvas } from '../../composables/useChartCanvas'
import { chartFps } from '../../composables/useChartSettings'

const props = defineProps<{ telemetry: Telemetry }>()

const powerHP  = computed(() => props.telemetry.Power / 745.7)
const torqueNm = computed(() => props.telemetry.Torque)
const fuelPct  = computed(() => props.telemetry.Fuel * 100)
const boostBar = computed(() => props.telemetry.Boost / 14.503)

const peakHP = ref(0)
const peakNm = ref(0)

// ── Rolling chart ─────────────────────────────────────────────────────────
const CHART_LEN = 120
const CW = 200
const CH = 50
const STEP_W = CW / (CHART_LEN - 1)

const hpRing = useRingBuffer(CHART_LEN, () => 0)
const nmRing = useRingBuffer(CHART_LEN, () => 0)
const hpMax = ref(1)
const nmMax = ref(1)

let _lastPushMs = 0
let _intervalMs = 1000 / 30
watch(
  () => props.telemetry.TimestampMS,
  () => {
    const hp = powerHP.value
    const nm = torqueNm.value
    if (hp > peakHP.value) peakHP.value = hp
    if (nm > peakNm.value) peakNm.value = nm
    const now = performance.now()
    if (now - _lastPushMs < 1000 / chartFps.value) return
    _intervalMs = _lastPushMs > 0 ? Math.max(now - _lastPushMs, 16) : _intervalMs
    _lastPushMs = now
    if (hp > hpMax.value) hpMax.value = hp
    if (nm > nmMax.value) nmMax.value = nm
    hpRing.push(hp)
    nmRing.push(nm)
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

function drawChart(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const hpBuf = hpRing.buffer
  const nmBuf = nmRing.buffer
  const wi = hpRing.writeIdx
  const mxHp = hpMax.value || 1
  const mxNm = nmMax.value || 1
  const margin = 4

  ctx.globalAlpha = 1

  // grid
  ctx.lineWidth = 0.5
  ctx.strokeStyle = '#0d1a26'
  for (const yf of [0.25, 0.5, 0.75]) {
    ctx.beginPath(); ctx.moveTo(0, h * yf); ctx.lineTo(w, h * yf); ctx.stroke()
  }

  // HP line
  ctx.lineWidth = 0.8
  ctx.strokeStyle = '#00dfa8'
  ctx.beginPath()
  for (let i = 0; i < CHART_LEN; i++) {
    const y = h - (hpBuf[(wi + i) % CHART_LEN] / mxHp) * (h - margin)
    i === 0 ? ctx.moveTo(preX[i], y) : ctx.lineTo(preX[i], y)
  }
  ctx.stroke()

  // Nm line
  ctx.globalAlpha = 0.8
  ctx.strokeStyle = '#a78bfa'
  ctx.beginPath()
  for (let i = 0; i < CHART_LEN; i++) {
    const y = h - (nmBuf[(wi + i) % CHART_LEN] / mxNm) * (h - margin)
    i === 0 ? ctx.moveTo(preX[i], y) : ctx.lineTo(preX[i], y)
  }
  ctx.stroke()
  ctx.globalAlpha = 1
}

useChartCanvas(canvasEl, CW, CH, drawChart, () => hpRing.version.value + nmRing.version.value, getScrollOffset)

const showChart = ref(true)
</script>

<template>
  <div class="panel flex-panel">
    <div class="panel-title">ENGINE</div>
    <div class="engine-content">

      <div class="engine-main-stats">
        <div class="eng-box">
          <div class="eng-lbl">POWER</div>
          <div class="eng-val mono">{{ powerHP.toFixed(0) }} <span class="eng-unit">HP</span></div>
          <div class="eng-peak dim">▲ {{ peakHP.toFixed(0) }} HP</div>
        </div>
        <div class="eng-box">
          <div class="eng-lbl">TORQUE</div>
          <div class="eng-val mono">{{ torqueNm.toFixed(0) }} <span class="eng-unit">Nm</span></div>
          <div class="eng-peak dim">▲ {{ peakNm.toFixed(0) }} Nm</div>
        </div>
      </div>

      <div class="chart-section" :class="{ collapsed: !showChart }">
        <div class="chart-header">
          <div class="chart-scales">
            <span class="leg-hp">— {{ hpMax.toFixed(0) }} HP</span>
            <span class="leg-nm">--- {{ nmMax.toFixed(0) }} Nm</span>
            <span class="chart-scale-hint dim">（峰值 = 頂端）</span>
          </div>
          <button class="chart-toggle-btn" @click="showChart = !showChart">{{ showChart ? '▲' : '▼' }}</button>
        </div>
        <div v-if="showChart" class="chart-wrap">
          <canvas ref="canvasEl" class="chart-svg" />
        </div>
      </div>

      <div class="engine-bars">
        <div class="bar-row">
          <span class="bar-lbl">BOOST</span>
          <div class="bar-track">
            <div class="bar-fill boost-fill"
              :style="{ width: Math.min((boostBar / 3.0) * 100, 100) + '%' }"></div>
          </div>
          <span class="bar-val mono">{{ boostBar.toFixed(2) }} bar</span>
        </div>
        <div class="bar-row">
          <span class="bar-lbl">FUEL</span>
          <div class="bar-track">
            <div class="bar-fill fuel-fill" :style="{ width: fuelPct + '%' }"></div>
          </div>
          <span class="bar-val mono">{{ fuelPct.toFixed(0) }}%</span>
        </div>
      </div>

    </div>
  </div>
</template>

<style scoped>
.engine-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
}

.engine-main-stats { display: flex; gap: 12px; flex: 0 0 auto; }

.eng-box {
  flex: 1;
  background: #070a0e;
  border: 1px solid #151e29;
  padding: 8px 12px;
  border-radius: 6px;
}

.eng-lbl { font-size: 9px; color: #4a6475; font-weight: 700; letter-spacing: 0.5px; }
.eng-val { font-size: 22px; font-weight: 800; color: #ffffff; }
.eng-unit { font-size: 11px; color: #4a6475; font-weight: 600; }
.eng-peak { font-size: 10px; font-family: 'Consolas', monospace; margin-top: 2px; }

.chart-section {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.chart-section.collapsed {
  flex: 0 0 auto;
}

.chart-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: 0 0 auto;
}

.chart-scales {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 9px;
  font-family: 'Consolas', monospace;
  font-weight: 700;
}

.chart-scale-hint { font-size: 8px; font-weight: 400; }

.chart-toggle-btn {
  background: #0a1118;
  border: 1px solid #1e2d3d;
  border-radius: 4px;
  color: #3a5268;
  font-size: 9px;
  padding: 2px 6px;
  cursor: pointer;
  transition: all 0.15s;
  line-height: 1;
}
.chart-toggle-btn:hover { border-color: #2a3f55; color: #6a8a9a; }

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

.leg-hp { color: #00dfa8; }
.leg-nm { color: #a78bfa; }

.engine-bars { display: flex; flex-direction: column; gap: 8px; flex: 0 0 auto; }

.bar-row { display: flex; align-items: center; gap: 10px; }

.bar-lbl { font-size: 10px; font-weight: 800; color: #5a7a90; width: 40px; }

.bar-track {
  flex: 1;
  height: 12px;
  background: #070a0e;
  border-radius: 4px;
  overflow: hidden;
  border: 1px solid #151e29;
}

.bar-fill { height: 100%; border-radius: 3px; transition: width 0.05s ease-out; }
.boost-fill { background: #a855f7; box-shadow: 0 0 8px rgba(168, 85, 247, 0.3); }
.fuel-fill  { background: linear-gradient(90deg, #ff6b35, #ffa502); }

.bar-val { font-size: 11px; color: #5a7a90; width: 38px; text-align: right; }
</style>
