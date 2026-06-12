// 操控平衡面板，顯示轉向過度/不足的即時狀態
// 計算方式：前軸平均滑移角 − 後軸平均滑移角
// 正值 = 前輪滑多 → 轉向不足 (UNDERSTEER)
// 負值 = 後輪滑多 → 轉向過度 (OVERSTEER)

<script lang="ts" setup>
import { THEME } from '../../theme'
import { computed, ref, watch } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { createBuf, BUF_LEN, useCanvasChart } from '../../composables/useCanvasChart'
import { t } from '../../composables/useI18n'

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
  if (Math.abs(b) < 0.3) return THEME.accent
  return b > 0 ? THEME.info : '#f97316'
})

const peakOver  = ref(0)
const peakUnder = ref(0)

const CX = 200, CY = 8, R_NEEDLE = 112

const needleAngle = computed(() => {
  const c = Math.max(-SCALE, Math.min(SCALE, balance.value))
  return 90 - (c / SCALE) * 90
})

const needleTip = computed((): [number, number] => {
  const rad = needleAngle.value * Math.PI / 180
  return [CX + R_NEEDLE * Math.cos(rad), CY + R_NEEDLE * Math.sin(rad)]
})

// ── Canvas history chart ─────────────────────────────────────────────────
const balBuf = createBuf()
let head = 0

const canvasEl = ref<HTMLCanvasElement | null>(null)

const series = [
  {
    buf: balBuf, head: () => head, color: THEME.accent, lineWidth: 1.5,
    mapY: (v: number, ch: number) => Math.max(2, Math.min(ch - 2, ch / 2 - (v / SCALE) * (ch / 2 - 4))),
  },
]

const { tryPush } = useCanvasChart(canvasEl, series, {
  gridLines: [
    { yFraction: 0.25 },
    { yFraction: 0.5, color: THEME.border, lineWidth: 1 },
    { yFraction: 0.75 },
  ],
})

watch(balance, (b) => {
  if (-b > peakOver.value)  peakOver.value  = -b
  if ( b > peakUnder.value) peakUnder.value =  b
  const now = performance.now()
  if (!tryPush(now)) return
  head = (head + 1) % BUF_LEN
  balBuf[head] = b
})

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

          <path d="M 48 8 A 152 152 0 0 1 352 8"
            fill="none" stroke="#060c14" stroke-width="30" stroke-linecap="butt"/>
          <path d="M 48 8 A 152 152 0 0 1 352 8"
            fill="none" stroke="url(#bal-grad)" stroke-width="26" stroke-linecap="butt"/>
          <path d="M 48 8 A 152 152 0 0 1 352 8"
            fill="none" stroke="#0e1c2e" stroke-width="1" stroke-linecap="butt"/>

          <line x1="200" y1="152" x2="200" y2="168"
            stroke="#1e3048" stroke-width="2" stroke-linecap="round"/>

          <text x="34"  y="44" text-anchor="middle"
            fill="#f97316cc" font-size="11" font-family="Consolas" font-weight="700">OVER</text>
          <text x="366" y="44" text-anchor="middle"
            fill="#60a5facc" font-size="11" font-family="Consolas" font-weight="700">UNDER</text>

          <line x1="200" y1="8" :x2="needleTip[0]" :y2="needleTip[1]"
            stroke="rgba(0,0,0,0.7)" stroke-width="7" stroke-linecap="round"/>
          <line x1="200" y1="8" :x2="needleTip[0]" :y2="needleTip[1]"
            :stroke="balColor" stroke-width="3.5" stroke-linecap="round"/>

          <circle cx="200" cy="8" r="14" fill="#060c14" stroke="#192535" stroke-width="2"/>
          <circle cx="200" cy="8" r="8"  :fill="balColor" opacity="0.9"/>
          <circle cx="200" cy="8" r="3"  fill="rgba(0,0,0,0.45)"/>

          <text x="200" y="152" text-anchor="middle" :fill="balColor"
            font-size="42" font-weight="900" font-family="Consolas, monospace">
            {{ balance >= 0 ? '+' : '' }}{{ fmt(balance) }}°
          </text>
          <text x="200" y="173" text-anchor="middle" :fill="balColor"
            font-size="10" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif"
            letter-spacing="3" opacity="0.8">{{ balLabel }}</text>

          <text x="8" y="148" fill="#3a5470" font-size="8"
            font-family="Consolas" font-weight="700">FRONT</text>
          <text x="8" y="164" fill="#8aa8be" font-size="16"
            font-family="Consolas" font-weight="800">{{ fmt(frontSlip) }}°</text>
          <text x="8" y="178" fill="#243848" font-size="8"
            font-family="Consolas">PK {{ fmt(peakOver) }}°</text>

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
          <span class="dim">{{ t('balance.scaleHint', { scale: SCALE }) }}</span>
          <span class="over-col">▼ OVER</span>
        </div>
        <div class="hb-chart">
          <canvas ref="canvasEl" style="width:100%;height:100%;display:block" />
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

.under-col { color: rgba(var(--c-info-rgb), 0.6); }
.over-col  { color: #f9731699; }

.hb-chart {
  height: 44px;
  background: #060a0f;
  border: 1px solid #141e2b;
  border-radius: 6px;
  overflow: hidden;
}
</style>
