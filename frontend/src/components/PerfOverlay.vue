// 效能量測浮層（按 F8 開關）。用於 A/B 比較：開/關某個 panel（例如地圖）時，
// 觀察 FPS、最差幀間隔、主執行緒長任務時間的變化，判斷該元件到底耗不耗。
// 注意：軟體渲染下「貼圖/合成」成本部分發生在非主執行緒，純 JS 量測會低估；
// FPS 與 frame-max 因為會反映 present 回壓，是比較全面的指標。完整 CPU 請搭配外部工具。

<script lang="ts" setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { t } from '../composables/useI18n'

const fps        = ref(0)   // rAF 實際幀率
const frameMax   = ref(0)   // 過去 1 秒最差幀間隔 (ms)
const longTaskMs = ref(0)   // 過去 1 秒主執行緒長任務總時間 (ms)

let rafId = 0, last = 0, frames = 0, maxDt = 0, windowStart = 0, ltAccum = 0
let obs: PerformanceObserver | null = null

function loop(ts: number) {
  if (last) {
    const dt = ts - last
    frames++
    if (dt > maxDt) maxDt = dt
  } else {
    windowStart = ts
  }
  last = ts
  if (ts - windowStart >= 1000) {
    const secs = (ts - windowStart) / 1000
    fps.value = Math.round(frames / secs)
    frameMax.value = Math.round(maxDt)
    longTaskMs.value = Math.round(ltAccum)
    frames = 0; maxDt = 0; ltAccum = 0; windowStart = ts
  }
  rafId = requestAnimationFrame(loop)
}

onMounted(() => {
  rafId = requestAnimationFrame(loop)
  if ('PerformanceObserver' in window) {
    try {
      obs = new PerformanceObserver((l) => {
        for (const e of l.getEntries()) ltAccum += e.duration
      })
      obs.observe({ type: 'longtask', buffered: false })
    } catch { /* longtask 不支援時略過 */ }
  }
})

onUnmounted(() => {
  if (rafId) cancelAnimationFrame(rafId)
  obs?.disconnect()
})
</script>

<template>
  <div class="perf-overlay mono">
    <div class="perf-title">PERF</div>
    <div class="perf-row"><span>FPS</span><b :class="{ warn: fps > 0 && fps < 50 }">{{ fps }}</b></div>
    <div class="perf-row"><span>frame max</span><b :class="{ warn: frameMax > 24 }">{{ frameMax }}<i>ms</i></b></div>
    <div class="perf-row"><span>longtask/s</span><b :class="{ warn: longTaskMs > 50 }">{{ longTaskMs }}<i>ms</i></b></div>
    <div class="perf-hint">{{ t('perf.close') }}</div>
  </div>
</template>

<style scoped>
.perf-overlay {
  position: fixed;
  top: 10px;
  right: 10px;
  z-index: 9999;
  background: rgba(6, 10, 15, 0.88);
  border: 1px solid #1e3048;
  border-radius: 6px;
  padding: 8px 10px;
  min-width: 128px;
  font-size: 11px;
  color: #9fb8cc;
  pointer-events: none;
}
.perf-title {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 2px;
  color: var(--c-title);
  margin-bottom: 6px;
}
.perf-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  line-height: 1.6;
}
.perf-row span { color: var(--c-dim); }
.perf-row b { color: var(--c-accent); font-weight: 700; }
.perf-row b.warn { color: var(--c-danger); }
.perf-row i { font-size: 9px; color: var(--c-dim); font-style: normal; margin-left: 1px; }
.perf-hint {
  margin-top: 6px;
  font-size: 9px;
  color: #3a4a5a;
  text-align: right;
}
</style>
