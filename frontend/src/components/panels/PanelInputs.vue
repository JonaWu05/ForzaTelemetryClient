//輸入面板，顯示油門、煞車、離合器和轉向的百分比

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { createBuf, BUF_LEN, useCanvasChart, type CanvasSeries } from '../../composables/useCanvasChart'

const props = defineProps<{ telemetry: Telemetry }>()

function pct(val: number): number { return Math.min(Math.round(val / 255 * 100), 100) }
const accelPct  = computed(() => pct(props.telemetry.Accel))
const brakePct  = computed(() => pct(props.telemetry.Brake))
const clutchPct = computed(() => pct(props.telemetry.Clutch))
const steerRightWidth = computed(() => props.telemetry.Steer > 0 ?  props.telemetry.Steer / 127 * 50 : 0)
const steerLeftWidth  = computed(() => props.telemetry.Steer < 0 ? -props.telemetry.Steer / 127 * 50 : 0)
const steerPctText    = computed(() => Math.round(props.telemetry.Steer / 127 * 100))

const thrBuf = createBuf(), brkBuf = createBuf(), cltBuf = createBuf()
let head = 0

const showChart = ref(true)
const canvasEl = ref<HTMLCanvasElement | null>(null)

const series: CanvasSeries[] = [
  {
    buf: cltBuf, head: () => head, color: '#ffa502', lineWidth: 0.8, opacity: 0.8,
    mapY: (v, ch) => ch - (v / 100) * (ch - 2),
  },
  {
    buf: brkBuf, head: () => head, color: '#ff4757', lineWidth: 1, opacity: 0.9,
    mapY: (v, ch) => ch - (v / 100) * (ch - 2),
  },
  {
    buf: thrBuf, head: () => head, color: '#2ed573', lineWidth: 1,
    mapY: (v, ch) => ch - (v / 100) * (ch - 2),
  },
]

const { tryPush } = useCanvasChart(canvasEl, series)

watch(() => props.telemetry.TimestampMS, () => {
  const now = performance.now()
  if (!tryPush(now)) return
  head = (head + 1) % BUF_LEN
  thrBuf[head] = accelPct.value
  brkBuf[head] = brakePct.value
  cltBuf[head] = clutchPct.value
})
</script>

<template>
  <div class="panel flex-panel">
    <div class="panel-title">INPUTS</div>
    <div class="inp-container">
      <div class="inp-row">
        <span class="inp-lbl">THR</span>
        <div class="inp-track">
          <div class="inp-fill throttle" :style="{ transform: `scaleX(${accelPct / 100})` }"></div>
        </div>
        <span class="inp-val mono">{{ accelPct }}%</span>
      </div>
      <div class="inp-row">
        <span class="inp-lbl">BRK</span>
        <div class="inp-track">
          <div class="inp-fill brake" :style="{ transform: `scaleX(${brakePct / 100})` }"></div>
        </div>
        <span class="inp-val mono">{{ brakePct }}%</span>
      </div>
      <div class="inp-row">
        <span class="inp-lbl">CLT</span>
        <div class="inp-track">
          <div class="inp-fill clutch" :style="{ transform: `scaleX(${clutchPct / 100})` }"></div>
        </div>
        <span class="inp-val mono">{{ clutchPct }}%</span>
      </div>
      <div class="inp-row">
        <span class="inp-lbl">STR</span>
        <div class="inp-track steer-track">
          <div class="steer-center-line"></div>
          <div class="inp-fill steer-right" :style="{ width: steerRightWidth + '%' }"></div>
          <div class="inp-fill steer-left"  :style="{ width: steerLeftWidth + '%' }"></div>
        </div>
        <span class="inp-val mono">{{ steerPctText }}%</span>
      </div>

      <div class="chart-section" :class="{ collapsed: !showChart }">
        <div class="chart-header">
          <div class="chart-legend">
            <span class="leg-thr">— THR</span>
            <span class="leg-brk">— BRK</span>
            <span class="leg-clt">— CLT</span>
          </div>
          <button class="chart-toggle-btn" @click="showChart = !showChart">{{ showChart ? '▲' : '▼' }}</button>
        </div>
        <div v-if="showChart" class="chart-wrap">
          <canvas ref="canvasEl" style="width:100%;height:100%;display:block" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.inp-container {
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
  min-height: 0;
}

.inp-row { display: flex; align-items: center; gap: 10px; }

.inp-lbl { font-size: 11px; font-weight: 800; color: #5a7a90; width: 30px; }

.inp-track {
  flex: 1;
  height: 14px;
  background: #070a0e;
  border-radius: 4px;
  overflow: hidden;
  position: relative;
  border: 1px solid #151e29;
}

.inp-fill {
  width: 100%;
  height: 100%;
  border-radius: 3px;
  transform-origin: left center;
}

.throttle { background: #2ed573; box-shadow: 0 0 8px rgba(46, 213, 115, 0.3); }
.brake    { background: #ff4757; box-shadow: 0 0 8px rgba(255, 71, 87, 0.3); }
.clutch   { background: #ffa502; }

.inp-val { font-size: 11px; color: #5a7a90; width: 36px; text-align: right; }

.steer-track { background: #070a0e; position: relative; }

.steer-center-line {
  position: absolute;
  left: 50%;
  top: 0;
  bottom: 0;
  width: 2px;
  background: #1e2a35;
  z-index: 1;
  transform: translateX(-50%);
}

.steer-right {
  position: absolute;
  top: 0;
  left: 50%;
  height: 100%;
  background: #ffa502;
  box-shadow: 0 0 8px rgba(255, 165, 2, 0.3);
  border-radius: 0 3px 3px 0;
  z-index: 2;
}

.steer-left {
  position: absolute;
  top: 0;
  right: 50%;
  height: 100%;
  background: #ffa502;
  box-shadow: 0 0 8px rgba(255, 165, 2, 0.3);
  border-radius: 3px 0 0 3px;
  z-index: 2;
}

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

.chart-legend {
  display: flex;
  gap: 8px;
  font-size: 9px;
  font-family: 'Consolas', monospace;
  font-weight: 700;
}

.leg-thr { color: #2ed573; }
.leg-brk { color: #ff4757; }
.leg-clt { color: #ffa502; }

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
</style>
