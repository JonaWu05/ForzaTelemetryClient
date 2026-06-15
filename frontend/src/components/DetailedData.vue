//詳細資料頁面

<script lang="ts" setup>
import { THEME } from '../theme'
import { computed, getCurrentInstance, shallowRef, watch } from 'vue'
import type { Telemetry } from '../types/telemetry'
import { useAdi, suspColor, gColor, tempCol, slipCol, PITCH_LINES, BANK_TICKS } from '../composables/useAdi'
import { useRingBuffer } from '../composables/useRingBuffer'
import { getCarClassInfo } from '../utils/carClass'

const props = defineProps<{ telemetry: Telemetry }>()

// ── Vehicle ─────────────────────────────────────────────────────────────
const classInfo  = computed(() => getCarClassInfo(props.telemetry.CarPerformanceIndex))
const drivetrain = computed(() => ['FWD','RWD','AWD'][props.telemetry.DrivetrainType] ?? '?')
function gearLabel(g: number): string {
  if (g === 0)  return 'R'
  if (g === 11) return 'N'
  return String(g)
}

// ── Engine ──────────────────────────────────────────────────────────────
const powerHP  = computed(() => props.telemetry.Power / 745.7)
const rpmPct   = computed(() => {
  const idle = props.telemetry.EngineIdleRpm
  const max  = props.telemetry.EngineMaxRpm
  if (max <= idle) return 0
  return Math.min((props.telemetry.CurrentEngineRpm - idle) / (max - idle) * 100, 100)
})
const rpmColor = computed(() => {
  if (rpmPct.value > 90) return THEME.danger
  if (rpmPct.value > 75) return THEME.warn
  return THEME.accent
})
const boostBar = computed(() => props.telemetry.Boost / 14.503)
const boostPct = computed(() => Math.min(Math.max(boostBar.value / 3.0, 0), 1) * 100)
const fuelPct  = computed(() => props.telemetry.Fuel * 100)

// ── Inputs ──────────────────────────────────────────────────────────────
function pct(val: number): number { return Math.min(Math.round(val / 255 * 100), 100) }
const steerPct  = computed(() => Math.abs(props.telemetry.Steer) / 127 * 50)
const steerLeft = computed(() => props.telemetry.Steer < 0)

// ── Lap ─────────────────────────────────────────────────────────────────
function formatLap(sec: number): string {
  if (!isFinite(sec) || sec <= 0) return '--:--.---'
  // 先量化到整數毫秒再拆分，避免 toFixed 二次進位產生 "1:60.000"
  const total = Math.round(sec * 1000)
  const m = Math.floor(total / 60000)
  const s = (total - m * 60000) / 1000
  return `${m}:${s.toFixed(3).padStart(6, '0')}`
}

// ── G-Force ─────────────────────────────────────────────────────────────
const latG      = computed(() => -props.telemetry.AccelerationX / 9.81)
const longG     = computed(() => -props.telemetry.AccelerationZ / 9.81)
const combinedG = computed(() => Math.sqrt(latG.value ** 2 + longG.value ** 2))

const G_SCALE = 60, G_MAX = 1.5
const dotX = computed(() => {
  const f = combinedG.value > G_MAX ? G_MAX / combinedG.value : 1
  return 100 + latG.value * f * G_SCALE
})
const dotY = computed(() => {
  const f = combinedG.value > G_MAX ? G_MAX / combinedG.value : 1
  return 100 - longG.value * f * G_SCALE
})
const dotColor  = computed(() => gColor(combinedG.value))
const latColor  = computed(() => gColor(Math.abs(latG.value)))
const longColor = computed(() => gColor(Math.abs(longG.value)))

const TRAIL_LEN = 40
const trail = useRingBuffer(TRAIL_LEN, () => ({ x: 100, y: 100 }))

let _lastTrailMs = 0
const trailPoints = shallowRef('')

watch([dotX, dotY], ([x, y]) => {
  if (document.hidden) return
  const now = performance.now()
  if (now - _lastTrailMs < 1000 / 30) return
  _lastTrailMs = now
  trail.push({ x, y })
  const ordered = trail.readOrdered()
  const parts = new Array<string>(TRAIL_LEN)
  for (let i = 0; i < TRAIL_LEN; i++) {
    parts[i] = `${ordered[i].x.toFixed(1)},${ordered[i].y.toFixed(1)}`
  }
  trailPoints.value = parts.join(' ')
})

// ── Motion ──────────────────────────────────────────────────────────────
const speedKmh = computed(() => props.telemetry.SpeedMps * 3.6)

const adiClipId = `adi-clip-${getCurrentInstance()!.uid}`

// ── Attitude & Suspension ────────────────────────────────────────────────
const telRef = { get value() { return props.telemetry } }
const { rollDeg, pitchDeg, pitchOffset, suspLeft, suspRight } = useAdi(telRef)
const pitchLines = PITCH_LINES
const bankTicks  = BANK_TICKS

// ── Tires ───────────────────────────────────────────────────────────────
function fToC(f: number): number { return (f - 32) * 5 / 9 }
function combCol(v: number): string {
  if (v >= 2.0) return THEME.danger
  if (v >= 1.0) return THEME.warn
  return THEME.live
}

const tyres = computed(() => [
  { id: 'FL', temp: props.telemetry.TireTempFL,  slipR: props.telemetry.TireSlipRatioFL,  slipA: props.telemetry.TireSlipAngleFL,  comb: props.telemetry.TireCombinedSlipFL,  suspM: props.telemetry.SuspTravelMetersFL,  normS: props.telemetry.NormSuspTravelFL,  wSpd: props.telemetry.WheelRotationSpeedFL  },
  { id: 'FR', temp: props.telemetry.TireTempFR,  slipR: props.telemetry.TireSlipRatioFR,  slipA: props.telemetry.TireSlipAngleFR,  comb: props.telemetry.TireCombinedSlipFR,  suspM: props.telemetry.SuspTravelMetersFR,  normS: props.telemetry.NormSuspTravelFR,  wSpd: props.telemetry.WheelRotationSpeedFR  },
  { id: 'RL', temp: props.telemetry.TireTempRL,  slipR: props.telemetry.TireSlipRatioRL,  slipA: props.telemetry.TireSlipAngleRL,  comb: props.telemetry.TireCombinedSlipRL,  suspM: props.telemetry.SuspTravelMetersRL,  normS: props.telemetry.NormSuspTravelRL,  wSpd: props.telemetry.WheelRotationSpeedRL  },
  { id: 'RR', temp: props.telemetry.TireTempRR,  slipR: props.telemetry.TireSlipRatioRR,  slipA: props.telemetry.TireSlipAngleRR,  comb: props.telemetry.TireCombinedSlipRR,  suspM: props.telemetry.SuspTravelMetersRR,  normS: props.telemetry.NormSuspTravelRR,  wSpd: props.telemetry.WheelRotationSpeedRR  },
])
</script>

<template>
  <div class="tab-data-layout">
    <div class="data-grid">

      <!-- ── Row 1: Vehicle | Engine | Inputs ── -->
      <div class="panel">
        <div class="panel-title">VEHICLE</div>
        <div v-if="telemetry.VehicleName" class="vehicle-name-row">
          <span class="car-badge">
            <span class="badge-class" :style="{ background: classInfo.bg, color: classInfo.fg }">{{ classInfo.label }}</span>
            <span class="badge-pi mono">{{ telemetry.CarPerformanceIndex }}</span>
          </span>
          <span class="vehicle-name-text">{{ telemetry.VehicleName }}</span>
        </div>
        <div class="kv-list">
          <div class="kv-row">
            <span class="kv-lbl">Drivetrain</span>
            <span class="kv-val">{{ drivetrain }}</span>
          </div>
          <div class="kv-row">
            <span class="kv-lbl">Cylinders</span>
            <span class="kv-val">{{ telemetry.NumCylinders }} cyl</span>
          </div>
          <div class="kv-row">
            <span class="kv-lbl">Ordinal</span>
            <span class="kv-val mono dim">#{{ telemetry.CarOrdinal }}</span>
          </div>
          <div class="kv-row">
            <span class="kv-lbl">Gear</span>
            <span class="kv-val mono" style="font-size:20px;font-weight:900;color:#ffffff">{{ gearLabel(telemetry.Gear) }}</span>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-title">ENGINE</div>
        <div class="rpm-row">
          <span class="mono rpm-num" :style="{ color: rpmColor }">{{ Math.round(telemetry.CurrentEngineRpm) }}</span>
          <span class="dim rpm-max">/ {{ Math.round(telemetry.EngineMaxRpm) }} rpm</span>
        </div>
        <div class="h-bar-track">
          <div class="h-bar-fill" :style="{ width: rpmPct + '%', background: rpmColor }"></div>
        </div>
        <div class="kv-list mt10">
          <div class="kv-row">
            <span class="kv-lbl">Power</span>
            <span class="kv-val mono">{{ powerHP.toFixed(0) }} HP</span>
          </div>
          <div class="kv-row">
            <span class="kv-lbl">Torque</span>
            <span class="kv-val mono">{{ telemetry.Torque.toFixed(0) }} Nm</span>
          </div>
          <div class="kv-row">
            <span class="kv-lbl">Boost</span>
            <span class="kv-val mono">{{ boostBar.toFixed(2) }} bar</span>
          </div>
        </div>
        <div class="h-bar-track mt4">
          <div class="h-bar-fill" style="background:linear-gradient(90deg,#2563eb,#60a5fa)"
            :style="{ width: boostPct + '%' }"></div>
        </div>
        <div class="kv-row mt6">
          <span class="kv-lbl">Fuel</span>
          <span class="kv-val mono">{{ fuelPct.toFixed(1) }}%</span>
        </div>
        <div class="h-bar-track mt4">
          <div class="h-bar-fill" style="background:linear-gradient(90deg,#b45309,var(--c-warn))"
            :style="{ width: fuelPct + '%' }"></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-title">DRIVER INPUTS</div>
        <div class="inp-list">
          <div class="inp-row">
            <span class="inp-lbl">THR</span>
            <div class="inp-track"><div class="inp-fill" style="background:#2ed573" :style="{ width: pct(telemetry.Accel) + '%' }"></div></div>
            <span class="inp-num mono">{{ pct(telemetry.Accel) }}%</span>
          </div>
          <div class="inp-row">
            <span class="inp-lbl">BRK</span>
            <div class="inp-track"><div class="inp-fill" style="background:var(--c-danger)" :style="{ width: pct(telemetry.Brake) + '%' }"></div></div>
            <span class="inp-num mono">{{ pct(telemetry.Brake) }}%</span>
          </div>
          <div class="inp-row">
            <span class="inp-lbl">CLT</span>
            <div class="inp-track"><div class="inp-fill" style="background:#60a5fa" :style="{ width: pct(telemetry.Clutch) + '%' }"></div></div>
            <span class="inp-num mono">{{ pct(telemetry.Clutch) }}%</span>
          </div>
          <div class="inp-row">
            <span class="inp-lbl">HBK</span>
            <div class="inp-track"><div class="inp-fill" style="background:var(--c-warn)" :style="{ width: pct(telemetry.HandBrake) + '%' }"></div></div>
            <span class="inp-num mono">{{ pct(telemetry.HandBrake) }}%</span>
          </div>
          <div class="inp-row mt6">
            <span class="inp-lbl">STR</span>
            <div class="inp-track steer-track">
              <div class="steer-fill" :style="{
                width: steerPct + '%',
                left: steerLeft ? (50 - steerPct) + '%' : '50%'
              }"></div>
              <div class="steer-mid"></div>
            </div>
            <span class="inp-num mono" :style="{ color: Math.abs(telemetry.Steer) > 10 ? '#60a5fa' : '#4a6475' }">
              {{ (telemetry.Steer / 127).toFixed(2) }}
            </span>
          </div>
        </div>
      </div>

      <!-- ── Row 2: Lap | G-Force ── -->
      <div class="panel">
        <div class="panel-title">LAP & RACE</div>
        <div class="lap-list">
          <div class="lap-row">
            <span class="lap-lbl">CURRENT</span>
            <span class="lap-time mono" style="color:var(--c-accent)">{{ formatLap(telemetry.CurrentLap) }}</span>
          </div>
          <div class="lap-row">
            <span class="lap-lbl">BEST</span>
            <span class="lap-time mono" style="color:#c084fc">{{ formatLap(telemetry.BestLap) }}</span>
          </div>
          <div class="lap-row">
            <span class="lap-lbl">LAST</span>
            <span class="lap-time mono dim">{{ formatLap(telemetry.LastLap) }}</span>
          </div>
          <div class="lap-row">
            <span class="lap-lbl">RACE</span>
            <span class="lap-time mono dim">{{ formatLap(telemetry.CurrentRaceTime) }}</span>
          </div>
        </div>
        <div class="lap-meta">
          <div class="meta-chip">
            <span class="kv-lbl">LAP</span>
            <span class="meta-val mono">{{ telemetry.LapNumber }}</span>
          </div>
          <div class="meta-chip">
            <span class="kv-lbl">POS</span>
            <span class="meta-val mono">{{ telemetry.RacePosition }}</span>
          </div>
          <div class="meta-chip">
            <span class="kv-lbl">DIST</span>
            <span class="meta-val mono">{{ (telemetry.DistanceTraveled / 1000).toFixed(1) }}km</span>
          </div>
        </div>
      </div>

      <div class="panel span-2">
        <div class="panel-title">G-FORCE</div>
        <div class="g-layout">
          <div class="g-circle-wrap">
            <svg viewBox="0 0 200 200" class="g-svg">
              <circle cx="100" cy="100" r="90" fill="#060d18" stroke="#1a2535" stroke-width="1.5"/>
              <circle cx="100" cy="100" r="30" fill="none" stroke="#1a2535" stroke-width="1" stroke-dasharray="4 3"/>
              <circle cx="100" cy="100" r="60" fill="none" stroke="#1e2d3e" stroke-width="1.5"/>
              <text x="130" y="97" fill="#253748" font-size="9" font-family="Consolas">1G</text>
              <text x="105" y="97" fill="#1e2d3e" font-size="9" font-family="Consolas">0.5</text>
              <line x1="100" y1="10" x2="100" y2="190" stroke="#111e2b" stroke-width="1"/>
              <line x1="10"  y1="100" x2="190" y2="100" stroke="#111e2b" stroke-width="1"/>
              <text x="100" y="16"  text-anchor="middle" fill="#3a5568" font-size="9" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif">ACCEL</text>
              <text x="100" y="196" text-anchor="middle" fill="#3a5568" font-size="9" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif">BRAKE</text>
              <text x="14"  y="103" fill="#3a5568" font-size="9" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif">L</text>
              <text x="182" y="103" fill="#3a5568" font-size="9" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif">R</text>
              <polyline :points="trailPoints"
                fill="none" stroke-width="6" stroke-linecap="round"
                :stroke="dotColor" opacity="0.25"/>
              <circle :cx="dotX" :cy="dotY" r="12" :fill="dotColor" class="g-glow"/>
              <circle :cx="dotX" :cy="dotY" r="6"  :fill="dotColor"/>
            </svg>
          </div>
          <div class="g-stats">
            <div class="g-stat-block">
              <div class="g-stat-lbl">LATERAL</div>
              <div class="g-stat-val mono" :style="{ color: latColor }">{{ Math.abs(latG).toFixed(2) }}G</div>
              <div class="g-stat-dir">{{ latG > 0.05 ? '→ RIGHT' : latG < -0.05 ? '← LEFT' : '—' }}</div>
            </div>
            <div class="g-stat-block">
              <div class="g-stat-lbl">LONGITUDINAL</div>
              <div class="g-stat-val mono" :style="{ color: longColor }">{{ Math.abs(longG).toFixed(2) }}G</div>
              <div class="g-stat-dir">{{ longG > 0.05 ? '▲ ACCEL' : longG < -0.05 ? '▼ BRAKE' : '—' }}</div>
            </div>
            <div class="g-divider"></div>
            <div class="g-stat-block">
              <div class="g-stat-lbl">COMBINED</div>
              <div class="g-stat-val g-combined mono" :style="{ color: dotColor }">{{ combinedG.toFixed(2) }}G</div>
            </div>
          </div>
        </div>
      </div>

      <!-- ── Row 3: Motion ── -->
      <div class="panel span-3">
        <div class="panel-title">MOTION</div>
        <div class="motion-grid">
          <div class="motion-group">
            <div class="motion-lbl">SPEED</div>
            <div class="motion-big mono">{{ speedKmh.toFixed(1) }}<span class="motion-unit"> km/h</span></div>
          </div>
          <div class="motion-group">
            <div class="motion-lbl">VELOCITY (m/s)</div>
            <div class="xyz-list">
              <div class="xyz-row"><span class="xyz-axis">X</span><span class="mono">{{ telemetry.VelocityX.toFixed(2) }}</span></div>
              <div class="xyz-row"><span class="xyz-axis">Y</span><span class="mono">{{ telemetry.VelocityY.toFixed(2) }}</span></div>
              <div class="xyz-row"><span class="xyz-axis">Z</span><span class="mono">{{ telemetry.VelocityZ.toFixed(2) }}</span></div>
            </div>
          </div>
          <div class="motion-group">
            <div class="motion-lbl">ANGULAR VEL (rad/s)</div>
            <div class="xyz-list">
              <div class="xyz-row"><span class="xyz-axis">X</span><span class="mono">{{ telemetry.AngularVelocityX.toFixed(3) }}</span></div>
              <div class="xyz-row"><span class="xyz-axis">Y</span><span class="mono">{{ telemetry.AngularVelocityY.toFixed(3) }}</span></div>
              <div class="xyz-row"><span class="xyz-axis">Z</span><span class="mono">{{ telemetry.AngularVelocityZ.toFixed(3) }}</span></div>
            </div>
          </div>
          <div class="motion-group">
            <div class="motion-lbl">ORIENTATION (rad)</div>
            <div class="xyz-list">
              <div class="xyz-row"><span class="xyz-axis">YAW</span><span class="mono">{{ telemetry.Yaw.toFixed(3) }}</span></div>
              <div class="xyz-row"><span class="xyz-axis">PCH</span><span class="mono">{{ telemetry.Pitch.toFixed(3) }}</span></div>
              <div class="xyz-row"><span class="xyz-axis">RLL</span><span class="mono">{{ telemetry.Roll.toFixed(3) }}</span></div>
            </div>
          </div>
          <div class="motion-group">
            <div class="motion-lbl">POSITION (m)</div>
            <div class="xyz-list">
              <div class="xyz-row"><span class="xyz-axis">X</span><span class="mono dim">{{ telemetry.PositionX.toFixed(1) }}</span></div>
              <div class="xyz-row"><span class="xyz-axis">Y</span><span class="mono dim">{{ telemetry.PositionY.toFixed(1) }}</span></div>
              <div class="xyz-row"><span class="xyz-axis">Z</span><span class="mono dim">{{ telemetry.PositionZ.toFixed(1) }}</span></div>
            </div>
          </div>
        </div>
      </div>

      <!-- ── Row 4: Attitude + Suspension ── -->
      <div class="panel span-3">
        <div class="panel-title">ATTITUDE & SUSPENSION</div>
        <div class="att-layout">

          <!-- Suspension left col: FL (top) + RL (bottom) -->
          <div class="att-susp-col">
            <div v-for="c in suspLeft" :key="c.id" class="susp-cell">
              <div class="susp-cell-id" :style="{ color: suspColor(c.v) }">{{ c.id }}</div>
              <div class="susp-cell-track">
                <div class="susp-cell-fill" :style="{ height: (c.v * 100) + '%', background: suspColor(c.v) }"/>
              </div>
              <div class="mono dim" style="font-size:10px">{{ (c.v * 100).toFixed(0) }}</div>
            </div>
          </div>

          <!-- ADI -->
          <svg viewBox="0 0 200 200" class="att-svg">
            <defs>
              <clipPath :id="adiClipId">
                <circle cx="100" cy="100" r="84"/>
              </clipPath>
            </defs>
            <g :clip-path="`url(#${adiClipId})`">
              <g :transform="`rotate(${rollDeg}, 100, 100) translate(0, ${pitchOffset})`">
                <rect x="-500" y="-500" width="1200" height="605" fill="#0d2845"/>
                <rect x="-500" y="100"  width="1200" height="600" fill="#3b1f08"/>
                <line x1="-500" y1="100" x2="700" y2="100" stroke="#c8dae8" stroke-width="1.5"/>
                <g v-for="pl in pitchLines" :key="pl.deg">
                  <line :x1="100 - pl.halfW" :y1="pl.y" :x2="100 + pl.halfW" :y2="pl.y"
                    stroke="white" stroke-width="0.8" opacity="0.5"/>
                  <text :x="100 + pl.halfW + 3" :y="pl.y + 3"
                    fill="white" font-size="6.5" opacity="0.4" font-family="Consolas, monospace"
                  >{{ pl.label }}</text>
                </g>
              </g>
            </g>
            <circle cx="100" cy="100" r="93" fill="none" stroke="#0a0d11" stroke-width="10"/>
            <circle cx="100" cy="100" r="86" fill="none" stroke="#1e2a35" stroke-width="1"/>
            <line v-for="(tick, i) in bankTicks" :key="i"
              :x1="tick.x1" :y1="tick.y1" :x2="tick.x2" :y2="tick.y2"
              stroke="#3a5268" stroke-width="1"/>
            <polygon points="100,14 96.5,22 103.5,22" fill="#3a5268"/>
            <g :transform="`rotate(${rollDeg}, 100, 100)`">
              <polygon points="100,16 97,24 103,24" fill="#ffd700" opacity="0.85"/>
            </g>
            <line x1="56"  y1="100" x2="84"  y2="100" stroke="#ffd700" stroke-width="2.5" stroke-linecap="round"/>
            <line x1="116" y1="100" x2="144" y2="100" stroke="#ffd700" stroke-width="2.5" stroke-linecap="round"/>
            <line x1="100" y1="95"  x2="100" y2="105" stroke="#ffd700" stroke-width="2"   stroke-linecap="round"/>
            <circle cx="100" cy="100" r="3.5" fill="#ffd700"/>
          </svg>

          <!-- Attitude readout -->
          <div class="att-stats">
            <div class="att-row">
              <span class="att-lbl">ROLL</span>
              <span class="mono att-val" :style="{ color: Math.abs(rollDeg) > 20 ? 'var(--c-warn)' : 'var(--c-text-primary)' }">
                {{ rollDeg >= 0 ? '+' : '' }}{{ rollDeg.toFixed(2) }}°
              </span>
            </div>
            <div class="att-row">
              <span class="att-lbl">PITCH</span>
              <span class="mono att-val" :style="{ color: Math.abs(pitchDeg) > 10 ? 'var(--c-warn)' : 'var(--c-text-primary)' }">
                {{ pitchDeg >= 0 ? '+' : '' }}{{ pitchDeg.toFixed(2) }}°
              </span>
            </div>
            <div class="att-row">
              <span class="att-lbl">YAW</span>
              <span class="mono att-val dim">{{ telemetry.Yaw.toFixed(3) }} rad</span>
            </div>
          </div>

          <!-- Suspension right col: FR (top) + RR (bottom) -->
          <div class="att-susp-col">
            <div v-for="c in suspRight" :key="c.id" class="susp-cell">
              <div class="susp-cell-id" :style="{ color: suspColor(c.v) }">{{ c.id }}</div>
              <div class="susp-cell-track">
                <div class="susp-cell-fill" :style="{ height: (c.v * 100) + '%', background: suspColor(c.v) }"/>
              </div>
              <div class="mono dim" style="font-size:10px">{{ (c.v * 100).toFixed(0) }}</div>
            </div>
          </div>

        </div>
      </div>

      <!-- ── Row 5: Tyre Telemetry ── -->
      <div class="panel span-3">
        <div class="panel-title">TIRE TELEMETRY</div>
        <div class="tyre-grid">
          <div v-for="tw in tyres" :key="tw.id" class="tyre-col">
            <div class="tyre-id">{{ tw.id }}</div>
            <div class="tyre-row">
              <span class="tyre-lbl">Temp</span>
              <span class="mono fw" :style="{ color: tempCol(fToC(tw.temp)) }">{{ fToC(tw.temp).toFixed(1) }}°C</span>
            </div>
            <div class="tyre-row">
              <span class="tyre-lbl">Slip Ratio</span>
              <span class="mono" :style="{ color: slipCol(tw.slipR) }">{{ tw.slipR > 0 ? '+' : '' }}{{ tw.slipR.toFixed(3) }}</span>
            </div>
            <div class="tyre-row">
              <span class="tyre-lbl">Slip Angle</span>
              <span class="mono dim">{{ tw.slipA.toFixed(1) }}°</span>
            </div>
            <div class="tyre-row">
              <span class="tyre-lbl">Combined</span>
              <span class="mono" :style="{ color: combCol(tw.comb) }">{{ tw.comb.toFixed(2) }}</span>
            </div>
            <div class="tyre-row">
              <span class="tyre-lbl">Susp (m)</span>
              <span class="mono dim">{{ tw.suspM.toFixed(3) }}</span>
            </div>
            <div class="tyre-row">
              <span class="tyre-lbl">Susp Norm</span>
              <span class="mono dim">{{ Math.round(tw.normS * 100) }}%</span>
            </div>
            <div class="tyre-row">
              <span class="tyre-lbl">Wheel ω</span>
              <span class="mono dim">{{ tw.wSpd.toFixed(1) }} r/s</span>
            </div>
            <div class="tyre-susp-bar mt4">
              <div class="tyre-susp-fill" :style="{ width: Math.min(tw.normS * 100, 100) + '%' }"></div>
            </div>
          </div>
        </div>
      </div>

    </div>
  </div>
</template>

<style scoped>
.tab-data-layout {
  height: 100%;
  overflow-y: auto;
  padding-right: 4px;
}

.data-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  padding-bottom: 12px;
}

.span-2 { grid-column: span 2; }
.span-3 { grid-column: span 3; }

/* ── Vehicle Name ── */
.vehicle-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0 8px;
  border-bottom: 1px solid var(--c-border);
  margin-bottom: 2px;
}

.vehicle-name-text {
  font-size: 13px;
  font-weight: 700;
  color: var(--c-text-bright);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.car-badge {
  display: inline-flex;
  align-items: stretch;
  border-radius: 4px;
  overflow: hidden;
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.5px;
  flex-shrink: 0;
  line-height: 1;
}

.badge-class {
  padding: 3px 6px;
  font-family: 'Consolas', monospace;
  font-weight: 900;
  font-size: 11px;
}

.badge-pi {
  background: #111;
  color: #e8e8e8;
  padding: 3px 6px;
  font-size: 11px;
  font-weight: 700;
}

/* ── Key-Value ── */
.kv-list { display: flex; flex-direction: column; }
.kv-row  { display: flex; justify-content: space-between; align-items: center; font-size: 12px; padding: 5px 0; border-bottom: 1px solid #0d1520; }
.kv-lbl  { color: var(--c-dim); font-size: 11px; }
.kv-val  { font-weight: 600; color: var(--c-text-primary); }

/* ── Bars ── */
.h-bar-track { height: 5px; background: var(--c-bg-deep); border-radius: 3px; overflow: hidden; }
.h-bar-fill  { height: 100%; border-radius: 3px; }

/* ── RPM ── */
.rpm-row { display: flex; align-items: baseline; gap: 6px; margin-bottom: 4px; }
.rpm-num { font-size: 22px; font-weight: 800; transition: color 0.1s; }
.rpm-max { font-size: 11px; }

/* ── Inputs ── */
.inp-list { display: flex; flex-direction: column; gap: 6px; }
.inp-row  { display: flex; align-items: center; gap: 6px; }
.inp-lbl  { font-size: 9px; font-weight: 800; color: var(--c-faint); width: 26px; flex: 0 0 26px; letter-spacing: 0.5px; }
.inp-track { flex: 1; height: 6px; background: var(--c-bg-deep); border-radius: 3px; overflow: hidden; }
.inp-fill  { height: 100%; border-radius: 3px; }
.inp-num   { font-size: 10px; font-weight: 700; width: 32px; text-align: right; color: #8a9ab0; }

.steer-track { overflow: visible; position: relative; }
.steer-fill  { position: absolute; top: 0; bottom: 0; background: var(--c-info); border-radius: 3px; }
.steer-mid   { position: absolute; left: 50%; top: -1px; bottom: -1px; width: 1px; background: var(--c-border-strong); }

/* ── Lap ── */
.lap-list { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; }
.lap-row  { display: flex; justify-content: space-between; align-items: center; background: var(--c-bg-deep); border: 1px solid #0d1520; border-radius: 5px; padding: 5px 10px; }
.lap-lbl  { font-size: 10px; font-weight: 800; color: var(--c-dim); }
.lap-time { font-size: 14px; font-weight: 700; }

.lap-meta { display: flex; gap: 6px; }
.meta-chip { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 2px; background: var(--c-bg-deep); border: 1px solid #0d1520; border-radius: 5px; padding: 5px 4px; }
.meta-val  { font-size: 14px; font-weight: 800; color: var(--c-text-bright); font-family: 'Consolas', monospace; }

/* ── G-Force ── */
.g-layout     { display: flex; align-items: center; gap: 24px; }
.g-circle-wrap { flex: 0 0 160px; height: 160px; }
.g-svg        { width: 100%; height: 100%; }
.g-glow       { opacity: 0.18; animation: gGlow 1s ease-in-out infinite; }
@keyframes gGlow { 0%,100% { opacity: 0.12; } 50% { opacity: 0.28; } }
.g-stats      { display: flex; flex-direction: column; gap: 10px; flex: 1; }
.g-stat-block { display: flex; flex-direction: column; gap: 1px; }
.g-stat-lbl   { font-size: 9px; font-weight: 700; letter-spacing: 1.5px; color: var(--c-title); }
.g-stat-val   { font-size: 24px; font-weight: 800; line-height: 1; }
.g-combined   { font-size: 30px; }
.g-stat-dir   { font-size: 10px; font-weight: 700; color: var(--c-dim); }
.g-divider    { border-top: 1px solid var(--c-border); }

/* ── Motion ── */
.motion-grid  { display: flex; gap: 0 32px; flex-wrap: wrap; }
.motion-group { min-width: 100px; flex: 1; }
.motion-lbl   { font-size: 9px; font-weight: 700; letter-spacing: 1.5px; color: var(--c-title); margin-bottom: 8px; }
.motion-big   { font-size: 26px; font-weight: 800; color: var(--c-text-primary); line-height: 1; }
.motion-unit  { font-size: 11px; color: var(--c-dim); font-weight: 600; }
.xyz-list     { display: flex; flex-direction: column; gap: 4px; }
.xyz-row      { display: flex; align-items: baseline; gap: 6px; font-size: 12px; }
.xyz-axis     { font-size: 9px; font-weight: 700; color: var(--c-faint); letter-spacing: 0.5px; width: 24px; flex: 0 0 24px; }

/* ── Tyre Grid ── */
.tyre-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.tyre-col  { background: var(--c-bg-deep); border: 1px solid var(--c-border); border-radius: 6px; padding: 10px 12px; }
.tyre-id   { font-size: 13px; font-weight: 800; color: var(--c-accent); margin-bottom: 8px; padding-bottom: 5px; border-bottom: 1px solid var(--c-border); }
.tyre-row  { display: flex; justify-content: space-between; align-items: center; font-size: 11px; padding: 3px 0; border-bottom: 1px solid #0a1018; }
.tyre-lbl  { color: var(--c-dim); font-size: 10px; }
.tyre-susp-bar  { height: 4px; background: #111822; border-radius: 2px; overflow: hidden; }
.tyre-susp-fill { height: 100%; background: linear-gradient(90deg, #1d4ed8, var(--c-info)); border-radius: 2px; }

/* ── Attitude & Suspension ── */
.att-layout {
  display: flex;
  align-items: center;
  gap: 16px;
  height: 180px;
}
.att-svg     { flex: 0 0 160px; height: 160px; }
.att-stats   { display: flex; flex-direction: column; gap: 8px; min-width: 130px; }
.att-row     { display: flex; justify-content: space-between; align-items: center; gap: 12px; background: var(--c-bg-deep); border: 1px solid #0d1520; border-radius: 5px; padding: 6px 10px; }
.att-lbl     { font-size: 9px; font-weight: 800; letter-spacing: 1.5px; color: var(--c-title); }
.att-val     { font-size: 14px; font-weight: 700; }

.att-susp-col {
  width: 40px;
  flex-shrink: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.susp-cell   { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 3px; min-height: 0; }
.susp-cell-id { font-size: 11px; font-weight: 800; font-family: 'Consolas', monospace; }
.susp-cell-track {
  flex: 1;
  width: 22px;
  min-height: 0;
  background: #0d1520;
  border: 1px solid var(--c-border);
  border-radius: 3px;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  overflow: hidden;
}
.susp-cell-fill {
  width: 100%;
}

/* ── Utilities ── */
.mt4  { margin-top: 4px; }
.mt6  { margin-top: 6px; }
.mt10 { margin-top: 10px; }
.fw   { font-weight: 700; }
.dim  { color: var(--c-dim); }
</style>
