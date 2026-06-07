// 操控平衡面板，顯示轉向過度/不足的即時狀態
// 計算方式：前軸平均滑移角 − 後軸平均滑移角
// 正值 = 前輪滑多 → 轉向不足 (UNDERSTEER)
// 負值 = 後輪滑多 → 轉向過度 (OVERSTEER)

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { useRingBuffer } from '../../composables/useRingBuffer'
import { useChartCanvas } from '../../composables/useChartCanvas'
import { chartFps } from '../../composables/useChartSettings'

const props = defineProps<{ telemetry: Telemetry }>()

const frontSlip = computed(() =>
  (Math.abs(props.telemetry.TireSlipAngleFL) + Math.abs(props.telemetry.TireSlipAngleFR)) / 2
)
const rearSlip = computed(() =>
  (Math.abs(props.telemetry.TireSlipAngleRL) + Math.abs(props.telemetry.TireSlipAngleRR)) / 2
)

const balance = computed(() => frontSlip.value - rearSlip.value)
const SCALE = 5

const balLabel = computed(() => {
  const b = balance.value
  if (Math.abs(b) < 0.3) return 'NEUTRAL'
  return b > 0 ? 'UNDERSTEER' : 'OVERSTEER'
})

const balColor = computed(() => {
  const b = balance.value
  if (Math.abs(b) < 0.3) return '#00dfa8'
  return b > 0 ? '#60a5fa' : '#f97316'
})

const peakOver  = ref(0)
const peakUnder = ref(0)

// Arc gauge: centre (200, 8), semicircle opening downward
// balance < 0 (OVER) → needle swings left  → angle → 180°
// balance = 0        → neutral              → angle = 90° (down)
// balance > 0 (UNDER)→ needle swings right → angle → 0°
const CX = 200, CY = 8, R_NEEDLE = 112

const needleAngle = computed(() => {
  const c = Math.max(-SCALE, Math.min(SCALE, balance.value))
  return 90 - (c / SCALE) * 90
})

const needleTip = computed((): [number, number] => {
  const rad = needleAngle.value * Math.PI / 180
  return [CX + R_NEEDLE * Math.cos(rad), CY + R_NEEDLE * Math.sin(rad)]
})

// Rolling history chart
const CHART_LEN = 120
const CW = 200, CH = 50
const STEP_W = CW / (CHART_LEN - 1)

const balRing = useRingBuffer(CHART_LEN, () => 0)

let _lastPushMs = 0
let _intervalMs = 1000 / 30
watch(balance, (b) => {
  if (-b > peakOver.value)  peakOver.value  = -b
  if ( b > peakUnder.value) peakUnder.value =  b
  const now = performance.now()
  if (now - _lastPushMs < 1000 / chartFps.value) return
  _intervalMs = _lastPushMs > 0 ? Math.max(now - _lastPushMs, 16) : _intervalMs
  _lastPushMs = now
  balRing.push(b)
})

function getScrollOffset(): number | null {
  if (_lastPushMs === 0) return null
  const elapsed = performance.now() - _lastPushMs
  if (elapsed >= _intervalMs) return null
  return STEP_W * (1 - elapsed / _intervalMs)
}

const canvasEl = ref<HTMLCanvasElement | null>(null)
const preX = Array.from({ length: CHART_LEN }, (_, i) => Math.round((i / (CHART_LEN - 1)) * CW))

function drawChart(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const balBuf = balRing.buffer
  const wi = balRing.writeIdx

  ctx.globalAlpha = 1

  // quarter grid lines
  ctx.lineWidth = 0.5
  ctx.strokeStyle = '#0d1a26'
  for (const yf of [0.25, 0.75]) {
    ctx.beginPath(); ctx.moveTo(0, h * yf); ctx.lineTo(w, h * yf); ctx.stroke()
  }

  // center line
  ctx.lineWidth = 1
  ctx.strokeStyle = '#1a2535'
  ctx.beginPath(); ctx.moveTo(0, h * 0.5); ctx.lineTo(w, h * 0.5); ctx.stroke()

  // balance line
  ctx.lineWidth = 1.5
  ctx.strokeStyle = '#00dfa8'
  ctx.beginPath()
  for (let i = 0; i < CHART_LEN; i++) {
    const y = Math.max(2, Math.min(h - 2, h / 2 - (balBuf[(wi + i) % CHART_LEN] / SCALE) * (h / 2 - 4)))
    i === 0 ? ctx.moveTo(preX[i], y) : ctx.lineTo(preX[i], y)
  }
  ctx.stroke()
}

useChartCanvas(canvasEl, CW, CH, drawChart, () => balRing.version.value, getScrollOffset)

const fmt = (v: number) => v.toFixed(1)
</script>

<template>
  <div class="panel flex-panel">
    <div class="panel-title">HANDLING BALANCE</div>
    <div class="hb-content">

      <!-- Arc gauge -->
      <div class="arc-wrap">
        <svg viewBox="0 0 400 192" class="arc-svg" preserveAspectRatio="xMidYMid meet">
          <defs>
            <linearGradient id="bal-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%"   stop-color="#f97316" stop-opacity="0.65"/>
              <stop offset="38%"  stop-color="#0c1620"/>
              <stop offset="62%"  stop-color="#0c1620"/>
              <stop offset="100%" stop-color="#60a5fa" stop-opacity="0.65"/>
            </linearGradient>
          </defs>

          <!-- Track base (dark shadow) -->
          <path d="M 48 8 A 152 152 0 0 1 352 8"
            fill="none" stroke="#060c14" stroke-width="30" stroke-linecap="butt"/>
          <!-- Track with zone gradient -->
          <path d="M 48 8 A 152 152 0 0 1 352 8"
            fill="none" stroke="url(#bal-grad)" stroke-width="26" stroke-linecap="butt"/>
          <!-- Track inner edge -->
          <path d="M 48 8 A 152 152 0 0 1 352 8"
            fill="none" stroke="#0e1c2e" stroke-width="1" stroke-linecap="butt"/>

          <!-- Neutral center tick on track -->
          <line x1="200" y1="152" x2="200" y2="168"
            stroke="#1e3048" stroke-width="2" stroke-linecap="round"/>

          <!-- OVER / UNDER end labels -->
          <text x="34"  y="44" text-anchor="middle"
            fill="#f97316cc" font-size="11" font-family="Consolas" font-weight="700">OVER</text>
          <text x="366" y="44" text-anchor="middle"
            fill="#60a5facc" font-size="11" font-family="Consolas" font-weight="700">UNDER</text>

          <!-- Needle shadow -->
          <line x1="200" y1="8" :x2="needleTip[0]" :y2="needleTip[1]"
            stroke="rgba(0,0,0,0.7)" stroke-width="7" stroke-linecap="round"/>
          <!-- Needle solid -->
          <line x1="200" y1="8" :x2="needleTip[0]" :y2="needleTip[1]"
            :stroke="balColor" stroke-width="3.5" stroke-linecap="round"/>

          <!-- Pivot cap -->
          <circle cx="200" cy="8" r="14" fill="#060c14" stroke="#192535" stroke-width="2"/>
          <circle cx="200" cy="8" r="8"  :fill="balColor" opacity="0.9"/>
          <circle cx="200" cy="8" r="3"  fill="rgba(0,0,0,0.45)"/>

          <!-- Balance value -->
          <text x="200" y="152" text-anchor="middle" :fill="balColor"
            font-size="42" font-weight="900" font-family="Consolas, monospace">
            {{ balance >= 0 ? '+' : '' }}{{ fmt(balance) }}°
          </text>
          <text x="200" y="173" text-anchor="middle" :fill="balColor"
            font-size="10" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif"
            letter-spacing="3" opacity="0.8">{{ balLabel }}</text>

          <!-- Front slip (bottom-left) -->
          <text x="8" y="148" fill="#3a5470" font-size="8"
            font-family="Consolas" font-weight="700">FRONT</text>
          <text x="8" y="164" fill="#8aa8be" font-size="16"
            font-family="Consolas" font-weight="800">{{ fmt(frontSlip) }}°</text>
          <text x="8" y="178" fill="#243848" font-size="8"
            font-family="Consolas">PK {{ fmt(peakOver) }}°</text>

          <!-- Rear slip (bottom-right) -->
          <text x="392" y="148" text-anchor="end" fill="#3a5470" font-size="8"
            font-family="Consolas" font-weight="700">REAR</text>
          <text x="392" y="164" text-anchor="end" fill="#8aa8be" font-size="16"
            font-family="Consolas" font-weight="800">{{ fmt(rearSlip) }}°</text>
          <text x="392" y="178" text-anchor="end" fill="#243848" font-size="8"
            font-family="Consolas">PK {{ fmt(peakUnder) }}°</text>
        </svg>
      </div>

      <!-- Rolling balance history -->
      <div class="hb-chart-section">
        <div class="hb-chart-header">
          <span class="under-col">▲ UNDER</span>
          <span class="dim">± {{ SCALE }}° = 頂/底端</span>
          <span class="over-col">▼ OVER</span>
        </div>
        <div class="hb-chart">
          <canvas ref="canvasEl" class="hb-chart-svg" />
        </div>
      </div>

    </div>
  </div>
</template>

<style scoped>
.hb-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}

.arc-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.arc-svg { width: 100%; height: 100%; display: block; }

.hb-chart-section {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.hb-chart-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 9px;
  font-family: 'Consolas', monospace;
  font-weight: 700;
}

.under-col { color: #60a5fa99; }
.over-col  { color: #f9731699; }

.hb-chart {
  height: 44px;
  background: #060a0f;
  border: 1px solid #141e2b;
  border-radius: 6px;
  overflow: hidden;
}
.hb-chart-svg { width: 100%; height: 100%; display: block; }
</style>
