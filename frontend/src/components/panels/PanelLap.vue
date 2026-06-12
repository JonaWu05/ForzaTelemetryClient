//賽道資訊面板，包含當前圈速、最佳圈速、上一圈速、目前圈數、賽道位置等資訊
//主有進比賽才有數據，開放世界賽道刷圈沒有數據，開放世界賽道的數據會顯示為 "--:--.---"

<script lang="ts" setup>
import type { Telemetry } from '../../types/telemetry'
defineProps<{ telemetry: Telemetry }>()

function formatLap(sec: number): string {
  if (sec <= 0) return '--:--.---'
  const m = Math.floor(sec / 60)
  const s = sec - m * 60
  return `${m}:${s.toFixed(3).padStart(6, '0')}`
}
</script>

<template>
  <div class="panel flex-panel">
    <div class="panel-title">LAP TIMES</div>
    <div class="lap-content">
      <div class="lap-row">
        <span class="lap-lbl">CURRENT</span>
        <span class="lap-time mono current-glow">{{ formatLap(telemetry.CurrentLap) }}</span>
      </div>
      <div class="lap-row">
        <span class="lap-lbl text-purple">BEST LAP</span>
        <span class="lap-time mono text-purple">{{ formatLap(telemetry.BestLap) }}</span>
      </div>
      <div class="lap-row dim-row">
        <span class="lap-lbl">LAST LAP</span>
        <span class="lap-time mono dim">{{ formatLap(telemetry.LastLap) }}</span>
      </div>
      <div class="lap-meta">
        <div class="meta-item">LAP <span class="meta-val">{{ telemetry.LapNumber }}</span></div>
        <div class="meta-item">POS <span class="meta-val">{{ telemetry.RacePosition }}</span></div>
        <div class="meta-item">TIME <span class="meta-small dim">{{ formatLap(telemetry.CurrentRaceTime).split('.')[0] }}</span></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.lap-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  justify-content: center;
}

.lap-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--c-bg-deep);
  padding: 7px 12px;
  border-radius: 6px;
  border: 1px solid #151e29;
}

.dim-row { opacity: 0.7; }

.lap-lbl  { font-size: 11px; font-weight: 800; color: var(--c-text-muted); }
.lap-time { font-size: 20px; font-weight: 700; color: var(--c-text-bright); }
.current-glow { color: var(--c-accent); }
.text-purple  { color: #c084fc; }

.lap-meta {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--c-dim);
  font-weight: bold;
  padding: 2px 4px 0;
}

.meta-val   { font-family: 'Consolas', monospace; color: var(--c-text-bright); font-size: 12px; }
.meta-small { font-family: 'Consolas', monospace; color: var(--c-text-muted); }
</style>
