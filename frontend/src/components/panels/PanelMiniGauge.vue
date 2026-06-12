// 迷你儀錶面板：可切換 bar / arc 兩種樣式顯示轉速、車速與擋位，樣式選擇存入 localStorage

<script lang="ts" setup>
import { THEME } from '../../theme'
import { computed, ref, watch, onMounted } from 'vue'
import type { Telemetry } from '../../types/telemetry'

const props = defineProps<{ telemetry: Telemetry }>()

const STYLE_KEY = 'minigauge-style'
const style = ref<'bar' | 'arc'>('bar')

onMounted(() => {
  const saved = localStorage.getItem(STYLE_KEY)
  if (saved === 'arc' || saved === 'bar') style.value = saved
})

watch(style, (v) => localStorage.setItem(STYLE_KEY, v))

const maxRpm     = computed(() => props.telemetry.EngineMaxRpm  || 9500)
const currentRpm = computed(() => props.telemetry.CurrentEngineRpm)
const rpmFrac    = computed(() => Math.min(currentRpm.value / maxRpm.value, 1))
const rpmPct     = computed(() => rpmFrac.value * 100)
const speedKph   = computed(() => Math.round(props.telemetry.SpeedMps * 3.6))
const isHandbrake = computed(() => props.telemetry.HandBrake > 0)

const rpmColor = computed(() => {
  if (rpmPct.value >= 90) return THEME.danger
  if (rpmPct.value >= 75) return THEME.warn
  return THEME.accent
})

const gearDisplay = computed(() => {
  const g = props.telemetry.Gear
  if (g === 0)  return 'R'
  if (g === 11) return 'N'
  return String(g)
})

// ── Analog arc constants ─────────────────────────────────────────────────────
const CX = 100, CY = 86
const R_OUTER = 84, R_INNER = 64
const START_DEG = 150, SWEEP = 240

function polar(deg: number, r: number): [number, number] {
  const rad = (deg * Math.PI) / 180
  return [CX + r * Math.cos(rad), CY + r * Math.sin(rad)]
}

function arcPath(s: number, sw: number, ro: number, ri: number): string {
  if (sw < 0.5) return ''
  const e = s + sw
  const [x1, y1] = polar(s, ro);  const [x2, y2] = polar(e, ro)
  const [x3, y3] = polar(e, ri);  const [x4, y4] = polar(s, ri)
  const lg = sw > 180 ? 1 : 0
  return `M${x1} ${y1} A${ro} ${ro} 0 ${lg} 1 ${x2} ${y2} L${x3} ${y3} A${ri} ${ri} 0 ${lg} 0 ${x4} ${y4}Z`
}

// Static zone arcs
const greenZoneArc = arcPath(START_DEG, SWEEP * 0.75, R_OUTER, R_INNER)
const amberZoneArc = arcPath(START_DEG + SWEEP * 0.75, SWEEP * 0.13, R_OUTER, R_INNER)
const redZoneArc   = arcPath(START_DEG + SWEEP * 0.88, SWEEP * 0.12, R_OUTER, R_INNER)

const bgArc   = arcPath(START_DEG, SWEEP, R_OUTER, R_INNER)
const fillArc = computed(() => arcPath(START_DEG, rpmFrac.value * SWEEP, R_OUTER + 1, R_INNER - 1))

// Tick marks for arc display
const miniTicks = computed(() => {
  const max = maxRpm.value
  const result: { x1: number; y1: number; x2: number; y2: number; isMajor: boolean; color: string }[] = []
  for (let rpm = 0; rpm <= max; rpm += 1000) {
    const frac = rpm / max
    const angle = START_DEG + frac * SWEEP
    const isMajor = rpm % 2000 === 0
    const [x1, y1] = polar(angle, R_OUTER + 2)
    const [x2, y2] = polar(angle, isMajor ? R_OUTER + 9 : R_OUTER + 5)
    const color = frac >= 0.88 ? (isMajor ? '#6e1a1a' : '#3e1010')
                : frac >= 0.75 ? (isMajor ? '#5e3a00' : '#362200')
                :                (isMajor ? '#184030' : '#0e2820')
    result.push({ x1, y1, x2, y2, isMajor, color })
  }
  return result
})

const rpmLabels = computed(() => {
  const max = maxRpm.value
  const result: { x: number; y: number; label: string; anchor: string }[] = []
  for (let rpm = 0; rpm < max; rpm += 2000) {
    const frac = rpm / max
    const angle = START_DEG + frac * SWEEP
    const [x, y] = polar(angle, R_OUTER + 20)
    const label = rpm === 0 ? '0' : `${rpm / 1000}K`
    const anchor = x < CX - 8 ? 'end' : x > CX + 8 ? 'start' : 'middle'
    result.push({ x, y, label, anchor })
  }
  const [ex, ey] = polar(START_DEG + SWEEP, R_OUTER + 20)
  const k = max / 1000
  const maxLbl = Number.isInteger(k) ? `${k}K` : `${k.toFixed(1)}K`
  const eanchor = ex < CX - 8 ? 'end' : ex > CX + 8 ? 'start' : 'middle'
  result.push({ x: ex, y: ey, label: maxLbl, anchor: eanchor })
  return result
})

const needlePoints = computed(() => {
  const angle = START_DEG + rpmFrac.value * SWEEP
  const [tx, ty] = polar(angle, R_OUTER - 5)
  const [lx, ly] = polar(angle + 90, 4)
  const [bx, by] = polar(angle + 180, 12)
  const [rx, ry] = polar(angle - 90, 4)
  return `${tx},${ty} ${lx},${ly} ${bx},${by} ${rx},${ry}`
})
</script>

<template>
  <div class="panel flex-panel">

    <!-- Header: title + style tabs + handbrake -->
    <div class="mg-header">
      <div class="panel-title" style="margin-bottom:0">MINI GAUGE</div>
      <div class="mg-style-tabs">
        <button :class="{ active: style === 'arc' }" @click="style = 'arc'">ARC</button>
        <button :class="{ active: style === 'bar' }" @click="style = 'bar'">BAR</button>
      </div>
      <div class="mg-hb" :class="{ active: isHandbrake }" title="Handbrake">
        <span>P</span>
      </div>
    </div>

    <!-- ARC style -->
    <div v-if="style === 'arc'" class="mg-content mg-arc-wrap">
      <svg viewBox="-14 -32 228 210" class="mg-arc-svg" preserveAspectRatio="xMidYMid meet">
        <defs>
          <radialGradient id="mg-pivot" cx="97" cy="83" r="10" gradientUnits="userSpaceOnUse">
            <stop offset="0%"   stop-color="#1a2a3d"/>
            <stop offset="100%" stop-color="#050810"/>
          </radialGradient>
        </defs>

        <!-- Arc track -->
        <path :d="bgArc" fill="#060c14" stroke="#0e1c2a" stroke-width="1.2"/>

        <!-- Zone overlays -->
        <path :d="greenZoneArc" fill="rgba(0,255,187,0.04)"/>
        <path :d="amberZoneArc" style="fill: rgba(var(--c-warn-rgb), 0.07)"/>
        <path :d="redZoneArc"   style="fill: rgba(var(--c-danger-rgb), 0.13)"/>

        <!-- Fill arc -->
        <path v-if="fillArc" :d="fillArc" :fill="rpmColor" opacity="0.88"/>

        <!-- Tick marks -->
        <line v-for="(tick, i) in miniTicks" :key="i"
          :x1="tick.x1" :y1="tick.y1" :x2="tick.x2" :y2="tick.y2"
          :stroke="tick.color" :stroke-width="tick.isMajor ? 1.5 : 1"
          stroke-linecap="round"/>

        <!-- Inner ring -->
        <circle :cx="CX" :cy="CY" :r="R_INNER - 4" fill="none" stroke="#0d1822" stroke-width="0.8"/>

        <!-- Needle -->
        <polygon :points="needlePoints" fill="#ddeeff" opacity="0.9"/>

        <!-- Pivot cap -->
        <circle :cx="CX" :cy="CY" r="12" fill="#06080f" stroke="#0f1e2e" stroke-width="1"/>
        <circle :cx="CX" :cy="CY" r="8"  fill="url(#mg-pivot)" stroke="#14243a" stroke-width="0.8"/>
        <circle :cx="CX" :cy="CY" r="4"  :fill="rpmColor" opacity="0.9"/>
        <circle :cx="CX" :cy="CY" r="1.8" fill="rgba(255,255,255,0.15)"/>

        <!-- RPM tick labels -->
        <text v-for="(lbl, i) in rpmLabels" :key="i"
          :x="lbl.x" :y="lbl.y" :text-anchor="lbl.anchor"
          fill="#2a4055" font-size="8" font-weight="700" font-family="Consolas,monospace">{{ lbl.label }}</text>

        <!-- Gear (center, above divider) -->
        <text :x="CX" :y="CY+34" text-anchor="middle" fill="white"
          font-size="22" font-weight="900" font-family="Consolas,monospace">{{ gearDisplay }}</text>

        <!-- Horizontal separator below gear -->
        <line :x1="CX-34" :y1="CY+41" :x2="CX+34" :y2="CY+41"
          stroke="#1a2d40" stroke-width="0.8"/>

        <!-- Vertical divider between RPM and Speed -->
        <line :x1="CX" :y1="CY+44" :x2="CX" :y2="CY+66"
          stroke="#1a2d40" stroke-width="0.8"/>

        <!-- RPM value (left column) -->
        <text :x="CX-24" :y="CY+57" text-anchor="middle" :fill="rpmColor"
          font-size="14" font-weight="700" font-family="Consolas,monospace">{{ Math.round(currentRpm) }}</text>
        <text :x="CX-24" :y="CY+67" text-anchor="middle" fill="#3a5568"
          font-size="7" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif" letter-spacing="1.5">RPM</text>

        <!-- Speed value (right column) -->
        <text :x="CX+24" :y="CY+57" text-anchor="middle" fill="white"
          font-size="14" font-weight="700" font-family="Consolas,monospace">{{ speedKph }}</text>
        <text :x="CX+24" :y="CY+67" text-anchor="middle" fill="#3a5568"
          font-size="7" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif" letter-spacing="1.5">KM/H</text>
      </svg>
    </div>

    <!-- BAR style -->
    <div v-if="style === 'bar'" class="mg-content">
      <div class="mg-top">
        <div class="mg-speed mono">{{ speedKph }}<span class="mg-unit">km/h</span></div>
        <div class="mg-gear mono" :style="{ color: rpmColor }">{{ gearDisplay }}</div>
      </div>
      <div class="mg-bar-track">
        <div class="mg-bar-fill" :style="{ transform: `scaleX(${rpmPct / 100})`, background: rpmColor }"></div>
        <div class="mg-redline-mark"></div>
      </div>
      <div class="mg-rpm-row">
        <span class="dim" style="font-size:10px;font-weight:700;letter-spacing:1px">RPM</span>
        <span class="mono" style="font-size:17px;font-weight:700" :style="{ color: rpmColor }">
          {{ Math.round(currentRpm).toLocaleString() }}
        </span>
        <span class="dim" style="font-size:10px;font-family:'Consolas',monospace">
          / {{ Math.round(maxRpm).toLocaleString() }}
        </span>
      </div>
    </div>

  </div>
</template>

<style scoped>
.mg-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  flex: 0 0 auto;
  gap: 8px;
}

.mg-style-tabs {
  display: flex;
  gap: 2px;
  background: var(--c-bg-deep);
  padding: 2px;
  border-radius: 4px;
}
.mg-style-tabs button {
  background: transparent;
  border: none;
  color: var(--c-text-muted);
  font-weight: 700;
  font-size: 10px;
  padding: 3px 7px;
  border-radius: 3px;
  cursor: pointer;
  transition: all 0.15s;
  font-family: 'Consolas', monospace;
}
.mg-style-tabs button.active { background: var(--c-border); color: var(--c-accent); }

.mg-hb {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 2px solid rgba(var(--c-danger-rgb), 0.13);
  color: rgba(var(--c-danger-rgb), 0.13);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 900;
  font-family: 'Consolas', monospace;
  flex-shrink: 0;
  transition: all 0.2s;
}
.mg-hb.active {
  border-color: var(--c-danger);
  color: var(--c-danger);
  box-shadow: 0 0 8px rgba(var(--c-danger-rgb), 0.5);
}

.mg-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 12px;
  min-height: 0;
}

/* BAR */
.mg-top { display: flex; align-items: baseline; justify-content: space-between; }
.mg-speed { font-size: 38px; font-weight: 800; color: var(--c-text-bright); line-height: 1; }
.mg-unit  { font-size: 11px; color: var(--c-dim); font-weight: 600; margin-left: 3px; }
.mg-gear  { font-size: 44px; font-weight: 800; line-height: 1; }

.mg-bar-track {
  position: relative;
  height: 14px;
  background: var(--c-bg-deep);
  border-radius: 4px;
  overflow: hidden;
  border: 1px solid #151e29;
}
.mg-bar-fill {
  width: 100%;
  height: 100%;
  border-radius: 3px;
  transform-origin: left center;
}
.mg-redline-mark {
  position: absolute;
  top: 0; bottom: 0; right: 10%;
  width: 2px;
  background: rgba(var(--c-danger-rgb), 0.33);
}
.mg-rpm-row { display: flex; align-items: baseline; gap: 5px; }

/* ARC */
.mg-arc-wrap { align-items: center; }
.mg-arc-svg  { width: 100%; height: 100%; display: block; }

</style>
