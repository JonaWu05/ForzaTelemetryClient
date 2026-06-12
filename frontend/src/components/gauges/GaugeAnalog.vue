// 類比圓形儀錶：SVG 繪製轉速弧線（8 點鐘起點、240° 掃描），顯示車速、擋位與換檔提示
<script lang="ts" setup>
import { THEME } from '../../theme'
import { computed } from 'vue'
import type { Telemetry } from '../../types/telemetry'

const props = defineProps<{ telemetry: Telemetry }>()

// ── SVG layout constants ────────────────────────────────────────────────────
const CX = 250, CY = 188
const R_OUTER = 158, R_INNER = 122
const START_DEG = 150        // 8 o'clock
const SWEEP = 240            // degrees total

// ── Reactive values ─────────────────────────────────────────────────────────
const speedKmh   = computed(() => props.telemetry.SpeedMps * 3.6)
const maxRpm     = computed(() => props.telemetry.EngineMaxRpm || 9500)
const currentRpm = computed(() => props.telemetry.CurrentEngineRpm)
const rpmFrac    = computed(() => Math.min(currentRpm.value / maxRpm.value, 1))

const gearStr = computed(() => {
  if (props.telemetry.Gear === 0) return 'R'
  if (props.telemetry.Gear === 11) return 'N'
  return String(props.telemetry.Gear)
})
const rpmColor = computed(() => {
  const f = rpmFrac.value
  if (f >= 0.90) return THEME.danger
  if (f >= 0.75) return THEME.warn
  return THEME.accent
})
const isHandbrakeActive = computed(() => props.telemetry.HandBrake > 0)

// ── Geometry helpers ─────────────────────────────────────────────────────────
function polar(deg: number, r: number): [number, number] {
  const rad = (deg * Math.PI) / 180
  return [CX + r * Math.cos(rad), CY + r * Math.sin(rad)]
}

function arcPath(startDeg: number, sweepDeg: number, rOut: number, rIn: number): string {
  if (sweepDeg < 0.5) return ''
  const endDeg = startDeg + sweepDeg
  const [x1, y1] = polar(startDeg, rOut)
  const [x2, y2] = polar(endDeg,   rOut)
  const [x3, y3] = polar(endDeg,   rIn)
  const [x4, y4] = polar(startDeg, rIn)
  const large = sweepDeg > 180 ? 1 : 0
  return [
    `M ${x1} ${y1}`,
    `A ${rOut} ${rOut} 0 ${large} 1 ${x2} ${y2}`,
    `L ${x3} ${y3}`,
    `A ${rIn} ${rIn} 0 ${large} 0 ${x4} ${y4}`,
    'Z'
  ].join(' ')
}

// ── Arc paths ────────────────────────────────────────────────────────────────
const bgArc       = computed(() => arcPath(START_DEG, SWEEP, R_OUTER, R_INNER))
const fillArc     = computed(() => arcPath(START_DEG, rpmFrac.value * SWEEP, R_OUTER + 2, R_INNER - 2))
const redlineArc  = computed(() => arcPath(START_DEG + SWEEP * 0.88, SWEEP * 0.12, R_OUTER, R_INNER))

// ── Tick marks ───────────────────────────────────────────────────────────────
const ticks = computed(() => {
  const max = maxRpm.value
  const result: { x1: number; y1: number; x2: number; y2: number; isMajor: boolean }[] = []
  for (let rpm = 0; rpm <= max; rpm += 500) {
    const angle = START_DEG + (rpm / max) * SWEEP
    const isMajor = rpm % 1000 === 0
    const [x1, y1] = polar(angle, R_OUTER + 3)
    const [x2, y2] = polar(angle, isMajor ? R_OUTER + 16 : R_OUTER + 9)
    result.push({ x1, y1, x2, y2, isMajor })
  }
  return result
})

// ── Labels every 2000 RPM ────────────────────────────────────────────────────
const labels = computed(() => {
  const max = maxRpm.value
  const result: { x: number; y: number; text: string }[] = []
  for (let rpm = 0; rpm <= max; rpm += 2000) {
    const angle = START_DEG + (rpm / max) * SWEEP
    const [x, y] = polar(angle, R_OUTER + 34)
    result.push({ x, y, text: String(rpm / 1000) })
  }
  return result
})

// ── Needle ───────────────────────────────────────────────────────────────────
const needlePoints = computed(() => {
  const angle = START_DEG + rpmFrac.value * SWEEP
  const [tx, ty] = polar(angle, R_OUTER - 8)
  const [lx, ly] = polar(angle + 90, 7)
  const [bx, by] = polar(angle + 180, 28)
  const [rx, ry] = polar(angle - 90, 7)
  return `${tx},${ty} ${lx},${ly} ${bx},${by} ${rx},${ry}`
})
const needleTip  = computed(() => polar(START_DEG + rpmFrac.value * SWEEP, R_OUTER - 8))
const needleBase = computed(() => polar(START_DEG + rpmFrac.value * SWEEP + 180, 28))
</script>

<template>
  <div class="gauge-analog-panel">
    <svg viewBox="-12 -14 524 328" class="gauge-svg" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="agl-needle"
          :x1="needleBase[0]" :y1="needleBase[1]"
          :x2="needleTip[0]"  :y2="needleTip[1]"
          gradientUnits="userSpaceOnUse">
          <stop offset="0%"   :stop-color="rpmColor"/>
          <stop offset="25%"  stop-color="#c8dff5"/>
          <stop offset="100%" stop-color="#eef6ff"/>
        </linearGradient>
      </defs>

      <!-- Background arc band -->
      <path :d="bgArc" fill="#0d1520" stroke="#1e2a35" stroke-width="1" />

      <!-- Redline zone -->
      <path :d="redlineArc" style="fill: rgba(var(--c-danger-rgb), 0.18)" />

      <!-- Fill arc (current RPM) -->
      <path v-if="fillArc" :d="fillArc" :fill="rpmColor" opacity="0.82" />

      <!-- Tick marks -->
      <line v-for="(tick, i) in ticks" :key="i"
        :x1="tick.x1" :y1="tick.y1" :x2="tick.x2" :y2="tick.y2"
        :stroke="tick.isMajor ? '#3a6080' : '#1e2e3e'"
        :stroke-width="tick.isMajor ? 2 : 1"
      />

      <!-- RPM labels -->
      <text v-for="(lbl, i) in labels" :key="i"
        :x="lbl.x" :y="lbl.y"
        text-anchor="middle" dominant-baseline="middle"
        fill="#2e5070" font-size="15"
        font-family="Consolas, monospace" font-weight="700"
      >{{ lbl.text }}</text>

      <!-- Needle -->
      <polygon :points="needlePoints" fill="url(#agl-needle)" opacity="0.95" />

      <!-- Pivot cap -->
      <circle :cx="CX" :cy="CY" r="16" fill="#070a0e" stroke="#1e2a35" stroke-width="2" />
      <circle :cx="CX" :cy="CY" r="7"  :fill="rpmColor" opacity="0.9" />

      <!-- Gear display -->
      <text :x="CX" :y="CY + 52"
        text-anchor="middle" dominant-baseline="middle"
        fill="white" font-size="54" font-weight="900"
        font-family="Consolas, monospace"
      >{{ gearStr }}</text>

      <!-- Speed -->
      <text :x="CX" :y="CY + 100"
        text-anchor="middle" dominant-baseline="middle"
        fill="white" font-size="38" font-weight="800"
        font-family="Consolas, monospace"
      >{{ speedKmh.toFixed(0) }}</text>
      <text :x="CX" :y="CY + 120"
        text-anchor="middle" dominant-baseline="middle"
        fill="#4a6475" font-size="12" font-weight="700"
        font-family="Microsoft JhengHei,Segoe UI,sans-serif" letter-spacing="2"
      >KM/H</text>

      <!-- RPM readout -->
      <text :x="CX" :y="CY - 52"
        text-anchor="middle" dominant-baseline="middle"
        :fill="rpmColor" font-size="16" font-weight="800"
        font-family="Consolas, monospace" opacity="0.9"
      >{{ currentRpm.toFixed(0) }} RPM</text>

    </svg>

    <!-- Handbrake indicator -->
    <div :class="['hb-indicator', { active: isHandbrakeActive }]">
      <span class="hb-icon">(P)</span>
      <span class="hb-text">HANDBRAKE</span>
    </div>
  </div>
</template>

<style scoped>
.gauge-analog-panel {
  flex: 1.2;
  background: var(--c-bg-panel);
  border: 1px solid var(--c-border);
  border-radius: 8px;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.gauge-svg {
  width: 100%;
  height: 100%;
}

.hb-indicator {
  position: absolute;
  top: 14px;
  right: 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  color: var(--c-danger);
  opacity: 0.12;
  transition: opacity 0.2s;
}
.hb-indicator.active {
  opacity: 1;
  text-shadow: 0 0 12px rgba(var(--c-danger-rgb), 0.8);
}
.hb-icon { font-size: 22px; font-weight: 900; }
.hb-text { font-size: 9px; font-weight: 700; letter-spacing: 1px; margin-top: 2px; }
</style>
