//引擎面板，顯示動力、扭矩、增壓和燃油狀態

<script lang="ts" setup>
import { computed, ref, shallowRef, watch } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { createBuf, makeXStrings, buildPoints, useSvgAnim, CHART_LEN, BUF_LEN } from '../../composables/useChartSvg'

const props = defineProps<{ telemetry: Telemetry }>()

const powerHP  = computed(() => props.telemetry.Power / 745.7)
const torqueNm = computed(() => props.telemetry.Torque)
const fuelPct  = computed(() => props.telemetry.Fuel * 100)
const boostBar = computed(() => props.telemetry.Boost / 14.503)

const peakHP = ref(0), peakNm = ref(0)

const CW = 200, CH = 50, margin = 4
const STEP_W = CW / (CHART_LEN - 1)
const xStrs = makeXStrings(CW)

const hpBuf = createBuf(), nmBuf = createBuf()
let head = 0
const hpMax = ref(1), nmMax = ref(1)

const hpPoints = shallowRef('')
const nmPoints = shallowRef('')

const chartGroup = ref<SVGGElement | null>(null)
const { tryPush } = useSvgAnim(chartGroup, STEP_W)

watch(() => props.telemetry.TimestampMS, () => {
  const hp = powerHP.value
  const tq = torqueNm.value
  if (hp > peakHP.value) peakHP.value = hp
  if (tq > peakNm.value) peakNm.value = tq

  const now = performance.now()
  if (!tryPush(now)) return

  head = (head + 1) % BUF_LEN
  hpBuf[head] = hp
  nmBuf[head] = tq
  if (hp > hpMax.value) hpMax.value = hp
  if (tq > nmMax.value) nmMax.value = tq

  const hm = hpMax.value, tm = nmMax.value
  hpPoints.value = buildPoints(hpBuf, head, xStrs, v => (CH - (v / hm) * (CH - margin)).toFixed(1))
  nmPoints.value = buildPoints(nmBuf, head, xStrs, v => (CH - (v / tm) * (CH - margin)).toFixed(1))
})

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
          <svg :viewBox="`0 0 ${CW} ${CH}`" preserveAspectRatio="none" style="width:100%;height:100%;display:block">
            <defs>
              <clipPath id="eng-clip">
                <rect :x="0" :y="0" :width="CW" :height="CH" />
              </clipPath>
            </defs>
            <line v-for="yf in [0.25, 0.5, 0.75]" :key="yf"
              x1="0" :y1="CH * yf" :x2="CW" :y2="CH * yf"
              stroke="#0d1a26" stroke-width="0.5"/>
            <g ref="chartGroup" clip-path="url(#eng-clip)">
              <polyline :points="nmPoints" fill="none" stroke="#a78bfa" stroke-width="0.8" opacity="0.8"/>
              <polyline :points="hpPoints" fill="none" stroke="#00dfa8" stroke-width="0.8"/>
            </g>
          </svg>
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

.chart-section.collapsed { flex: 0 0 auto; }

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
