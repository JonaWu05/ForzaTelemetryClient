//引擎面板，顯示動力、扭矩、增壓和燃油狀態

<script lang="ts" setup>
import { THEME } from '../../theme'
import { computed, ref, watch } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { createBuf, BUF_LEN, useCanvasChart, type CanvasSeries } from '../../composables/useCanvasChart'
import { t } from '../../composables/useI18n'

const props = defineProps<{ telemetry: Telemetry }>()

const powerHP  = computed(() => props.telemetry.Power / 745.7)
const torqueNm = computed(() => props.telemetry.Torque)
const fuelPct  = computed(() => props.telemetry.Fuel * 100)
const boostBar = computed(() => props.telemetry.Boost / 14.503)

const peakHP = ref(0), peakNm = ref(0)

const hpBuf = createBuf(), nmBuf = createBuf()
let head = 0
const hpMax = ref(1), nmMax = ref(1)

const showChart = ref(true)
const canvasEl = ref<HTMLCanvasElement | null>(null)

const margin = 4
const series: CanvasSeries[] = [
  {
    buf: nmBuf, head: () => head, color: THEME.purple, lineWidth: 0.8, opacity: 0.8,
    mapY: (v, ch) => ch - (v / nmMax.value) * (ch - margin),
  },
  {
    buf: hpBuf, head: () => head, color: THEME.accent, lineWidth: 0.8,
    mapY: (v, ch) => ch - (v / hpMax.value) * (ch - margin),
  },
]

const { tryPush } = useCanvasChart(canvasEl, series)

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
})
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
            <span class="chart-scale-hint dim">{{ t('engine.peakHint') }}</span>
          </div>
          <button class="chart-toggle-btn" @click="showChart = !showChart">{{ showChart ? '▲' : '▼' }}</button>
        </div>
        <div v-if="showChart" class="chart-wrap">
          <canvas ref="canvasEl" style="width:100%;height:100%;display:block" />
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
  background: var(--c-bg-deep);
  border: 1px solid #151e29;
  padding: 8px 12px;
  border-radius: 6px;
}

.eng-lbl { font-size: 9px; color: var(--c-dim); font-weight: 700; letter-spacing: 0.5px; }
.eng-val { font-size: 22px; font-weight: 800; color: var(--c-text-bright); }
.eng-unit { font-size: 11px; color: var(--c-dim); font-weight: 600; }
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
  color: var(--c-faint);
  font-size: 9px;
  padding: 2px 6px;
  cursor: pointer;
  transition: all 0.15s;
  line-height: 1;
}
.chart-toggle-btn:hover { border-color: var(--c-border-strong); color: #6a8a9a; }

.chart-wrap {
  flex: 1;
  min-height: 0;
  position: relative;
  background: #060a0f;
  border: 1px solid #141e2b;
  border-radius: 6px;
  overflow: hidden;
}

.leg-hp { color: var(--c-accent); }
.leg-nm { color: var(--c-purple); }

.engine-bars { display: flex; flex-direction: column; gap: 8px; flex: 0 0 auto; }

.bar-row { display: flex; align-items: center; gap: 10px; }

.bar-lbl { font-size: 10px; font-weight: 800; color: var(--c-text-muted); width: 40px; }

.bar-track {
  flex: 1;
  height: 12px;
  background: var(--c-bg-deep);
  border-radius: 4px;
  overflow: hidden;
  border: 1px solid #151e29;
}

.bar-fill { height: 100%; border-radius: 3px; }
.boost-fill { background: #a855f7; }
.fuel-fill  { background: linear-gradient(90deg, #ff6b35, var(--c-warn)); }

.bar-val { font-size: 11px; color: var(--c-text-muted); width: 38px; text-align: right; }
</style>
