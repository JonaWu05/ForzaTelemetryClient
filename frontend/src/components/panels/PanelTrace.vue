// 煞車痕跡面板：速度 + 油門 + 煞車三線疊圖，用於分析進出彎技術

<script lang="ts" setup>
import { computed, ref, shallowRef, watch } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { createBuf, makeXStrings, buildPoints, useSvgAnim, CHART_LEN, BUF_LEN } from '../../composables/useChartSvg'

const props = defineProps<{ telemetry: Telemetry }>()

const speedKph = computed(() => props.telemetry.SpeedMps * 3.6)
const throttle = computed(() => Math.min(Math.round(props.telemetry.Accel / 255 * 100), 100))
const brake    = computed(() => Math.min(Math.round(props.telemetry.Brake / 255 * 100), 100))

const CW = 200, CH = 60
const STEP_W = CW / (CHART_LEN - 1)
const xStrs = makeXStrings(CW)

const spdBuf = createBuf(), thrBuf = createBuf(), brkBuf = createBuf()
let head = 0
const spdMax = ref(1)

const mapY100 = (v: number) => (CH - (v / 100) * (CH - 2)).toFixed(1)

const spdPoints = shallowRef('')
const thrPoints = shallowRef('')
const brkPoints = shallowRef('')

const chartGroup = ref<SVGGElement | null>(null)
const { tryPush } = useSvgAnim(chartGroup, STEP_W)

watch(() => props.telemetry.TimestampMS, () => {
  const now = performance.now()
  if (!tryPush(now)) return

  const spd = speedKph.value
  head = (head + 1) % BUF_LEN
  spdBuf[head] = spd
  thrBuf[head] = throttle.value
  brkBuf[head] = brake.value
  if (spd > spdMax.value) spdMax.value = spd

  const sm = spdMax.value
  spdPoints.value = buildPoints(spdBuf, head, xStrs, v => (CH - (v / sm) * (CH - 2)).toFixed(1))
  thrPoints.value = buildPoints(thrBuf, head, xStrs, mapY100)
  brkPoints.value = buildPoints(brkBuf, head, xStrs, mapY100)
})

const showSpd = ref(true), showThr = ref(true), showBrk = ref(true)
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
