//G力面板，顯示橫向、縱向和合成G力數值，並以圓形圖示表示當前G力狀態

<script lang="ts" setup>
import { computed, shallowRef, watch } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { gColor } from '../../composables/useAdi'
import { useRingBuffer } from '../../composables/useRingBuffer'
import { chartFps } from '../../composables/useChartSettings'

const props = defineProps<{ telemetry: Telemetry }>()

const latG  = computed(() => -props.telemetry.AccelerationX / 9.81)
const longG = computed(() => -props.telemetry.AccelerationZ / 9.81)
const combinedG = computed(() => Math.sqrt(latG.value ** 2 + longG.value ** 2))

const G_SCALE = 36
const G_MAX   = 2.5

const dotX = computed(() => {
  const cg = combinedG.value
  const factor = cg > G_MAX ? G_MAX / cg : 1
  return 100 + latG.value * factor * G_SCALE
})
const dotY = computed(() => {
  const cg = combinedG.value
  const factor = cg > G_MAX ? G_MAX / cg : 1
  return 100 - longG.value * factor * G_SCALE
})

const dotColor  = computed(() => gColor(combinedG.value))
const latColor  = computed(() => gColor(Math.abs(latG.value)))
const longColor = computed(() => gColor(Math.abs(longG.value)))
const isRaceOn  = computed(() => props.telemetry.IsRaceOn === 1)

const TRAIL_LEN = 40
const trail = useRingBuffer(TRAIL_LEN, () => ({ x: 100, y: 100 }))
const _trailParts = new Array<string>(TRAIL_LEN)

let _lastTrailMs = 0
const trailPoints = shallowRef('')

watch([dotX, dotY], ([x, y]) => {
  if (document.hidden) return
  const now = performance.now()
  if (now - _lastTrailMs < 1000 / chartFps.value) return
  _lastTrailMs = now
  trail.push({ x, y })
  const ordered = trail.readOrdered()
  for (let i = 0; i < TRAIL_LEN; i++) {
    _trailParts[i] = `${ordered[i].x.toFixed(1)},${ordered[i].y.toFixed(1)}`
  }
  trailPoints.value = _trailParts.join(' ')
})
</script>

<template>
  <div class="panel flex-panel">
    <div class="panel-title">G-FORCE</div>
    <div class="g-layout">
      <div class="g-circle-wrap">
        <svg viewBox="0 0 200 200" class="g-svg">
          <circle cx="100" cy="100" r="90" fill="#060d18" stroke="#1a2535" stroke-width="1.5" />
          <circle cx="100" cy="100" r="36" fill="none" stroke="#1e2d3e" stroke-width="1.5" />
          <circle cx="100" cy="100" r="72" fill="none" stroke="#131e2a" stroke-width="1" stroke-dasharray="3 4" />
          <text x="140" y="97" fill="#253748" font-size="9" font-family="Consolas">1G</text>
          <text x="176" y="97" fill="#1a2a38" font-size="9" font-family="Consolas">2G</text>
          <line x1="100" y1="10" x2="100" y2="190" stroke="#111e2b" stroke-width="1" />
          <line x1="10"  y1="100" x2="190" y2="100" stroke="#111e2b" stroke-width="1" />
          <text x="100" y="16"  text-anchor="middle" fill="#3a5568" font-size="9" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif">ACCEL</text>
          <text x="100" y="196" text-anchor="middle" fill="#3a5568" font-size="9" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif">BRAKE</text>
          <text x="14"  y="103" text-anchor="middle" fill="#3a5568" font-size="9" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif">L</text>
          <text x="186" y="103" text-anchor="middle" fill="#3a5568" font-size="9" font-weight="700" font-family="Microsoft JhengHei,Segoe UI,sans-serif">R</text>
          <polyline :points="trailPoints"
            fill="none" stroke-width="6" stroke-linecap="round"
            :stroke="dotColor" opacity="0.25" />
          <circle :cx="dotX" :cy="dotY" r="12" :fill="dotColor" class="g-glow"
            :style="{ animationPlayState: isRaceOn ? 'running' : 'paused' }" />
          <circle :cx="dotX" :cy="dotY" r="6"  :fill="dotColor" />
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
</template>

<style scoped>
.g-layout {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 20px;
  min-height: 0;
}

.g-circle-wrap {
  flex: 0 0 auto;
  height: 100%;
  aspect-ratio: 1;
  max-width: 56%;
}

.g-svg { width: 100%; height: 100%; }

.g-glow {
  opacity: 0.18;
  animation: gGlow 1s ease-in-out infinite;
}

@keyframes gGlow {
  0%, 100% { opacity: 0.12; }
  50%       { opacity: 0.28; }
}

.g-stats {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.g-stat-block { display: flex; flex-direction: column; gap: 1px; }

.g-stat-lbl {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 1.5px;
  color: #4e6b82;
}

.g-stat-val { font-size: 24px; font-weight: 800; line-height: 1; }
.g-combined { font-size: 30px; }

.g-stat-dir {
  font-size: 9px;
  font-weight: 700;
  color: #4a6475;
  letter-spacing: 0.5px;
}

.g-divider { border-top: 1px solid #1a2535; margin: 2px 0; }
</style>
