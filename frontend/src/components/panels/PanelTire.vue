//主頁-輪胎懸吊面板
//顯示四個輪胎的溫度、滑移率、懸吊行程百分比等資訊

<script lang="ts" setup>
import type { Telemetry } from '../../types/telemetry'
const props = defineProps<{ telemetry: Telemetry }>()

const wheels = [
  { id: 'LF', name: 'Front L', tempKey: 'TireTempFL', suspKey: 'NormSuspTravelFL', slipRatioKey: 'TireSlipRatioFL' },
  { id: 'RF', name: 'Front R', tempKey: 'TireTempFR', suspKey: 'NormSuspTravelFR', slipRatioKey: 'TireSlipRatioFR' },
  { id: 'LR', name: 'Rear L',  tempKey: 'TireTempRL', suspKey: 'NormSuspTravelRL', slipRatioKey: 'TireSlipRatioRL' },
  { id: 'RR', name: 'Rear R',  tempKey: 'TireTempRR', suspKey: 'NormSuspTravelRR', slipRatioKey: 'TireSlipRatioRR' },
] as const

function fToC(f: number): number { return (f - 32) * 5 / 9 }

function tempCol(temp: number): string {
  if (temp > 120) return '#ff4757'
  if (temp > 90)  return '#ffa502'
  if (temp > 50)  return '#2ed573'
  return '#74b9ff'
}

function suspPctText(val: number): string {
  return `${Math.min(Math.round(val * 100), 100)}%`
}

// ── Slip Ratio (center-origin) ──────────────────────────────────────────
const SLIP_MAX = 1.0

function slipBarStyle(val: number): Record<string, string> {
  const pct = Math.min(Math.abs(val) / SLIP_MAX, 1) * 50
  if (val >= 0) {
    return { left: '50%', right: 'auto', width: pct + '%', background: '#ffa502' }
  }
  return { right: '50%', left: 'auto', width: pct + '%', background: '#74b9ff' }
}

function slipRatioLabel(val: number): string {
  const s = val.toFixed(2)
  return val > 0 ? '+' + s : s
}

function slipRatioColor(val: number): string {
  if (Math.abs(val) < 0.05) return '#4a6475'
  return val > 0 ? '#ffa502' : '#74b9ff'
}

</script>

<template>
  <div class="panel flex-panel">
    <div class="panel-title">Tire</div>
    <div class="vertical-tire-grid">
      <div v-for="w in wheels" :key="w.id" class="tire-v-cell">

        <div class="v-cell-header">
          <span>{{ w.id }} <span class="dim">{{ w.name }}</span></span>
          <span class="susp-pct mono">{{ suspPctText(props.telemetry[w.suspKey]) }}</span>
        </div>

        <!-- Temp + Slip（左欄）+ Susp bar（右欄）-->
        <div class="v-cell-content-box">
          <div class="v-cell-stats">
            <span class="tire-temp-small"
              :style="{ color: tempCol(fToC(props.telemetry[w.tempKey])) }">
              {{ fToC(props.telemetry[w.tempKey]).toFixed(0) }}°C
            </span>
            <div class="slip-row">
              <span class="slip-lbl">SLIP</span>
              <div class="bar-track center-track">
                <div class="center-marker"></div>
                <div class="bar-fill center-fill"
                  :style="slipBarStyle(props.telemetry[w.slipRatioKey])"
                ></div>
              </div>
              <span class="slip-val mono"
                :style="{ color: slipRatioColor(props.telemetry[w.slipRatioKey]) }">
                {{ slipRatioLabel(props.telemetry[w.slipRatioKey]) }}
              </span>
            </div>
          </div>
          <div class="susp-v-track">
            <div class="susp-v-fill"
              :style="{ height: Math.min(props.telemetry[w.suspKey] * 100, 100) + '%' }"></div>
            <div class="spring-overlay"></div>
          </div>
        </div>

      </div>
    </div>
  </div>
</template>

<style scoped>
.vertical-tire-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  flex: 1;
  min-height: 0;
}

.tire-v-cell {
  background: #070a0e;
  border: 1px solid #1a2535;
  border-radius: 6px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
}

.v-cell-header {
  font-size: 11px;
  font-weight: 800;
  color: #00dfa8;
  flex: 0 0 auto;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

.susp-pct {
  font-size: 10px;
  font-weight: 700;
  color: #4a7a9a;
}

.v-cell-content-box {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  flex: 1;
  min-height: 0;
  gap: 10px;
}

.v-cell-stats {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  flex: 1;
  min-height: 0;
}

.tire-temp-small { font-size: 24px; font-weight: 800; line-height: 1; }


.susp-v-track {
  width: 18px;
  height: 100%;
  background: #111822;
  border-radius: 4px;
  position: relative;
  overflow: hidden;
  border: 2px solid #2d3f55;
  flex: 0 0 18px;
}

.susp-v-fill {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  background: linear-gradient(180deg, #3b82f640, #1d4ed840);
  border-radius: 2px;
  transition: height 0.05s ease-out;
}
.susp-v-fill::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: #93c5fd;
  border-radius: 2px;
  box-shadow: 0 0 6px #60a5fa, 0 0 12px #3b82f688;
}

.spring-overlay {
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(180deg, transparent, transparent 5px, #070a0e 5px, #070a0e 7px);
  z-index: 3;
  pointer-events: none;
}

.slip-row {
  display: flex;
  align-items: center;
  gap: 5px;
}

.slip-lbl {
  font-size: 8px;
  font-weight: 800;
  letter-spacing: 0.5px;
  color: #3a5268;
  width: 24px;
  flex: 0 0 24px;
}

.bar-track {
  flex: 1;
  height: 5px;
  background: #111822;
  border-radius: 3px;
  overflow: hidden;
  position: relative;
}

.bar-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  border-radius: 3px;
  transition: width 0.05s ease-out, background 0.1s;
}

/* center-origin track */
.center-track { overflow: visible; }

.center-marker {
  position: absolute;
  left: 50%;
  top: -1px;
  bottom: -1px;
  width: 1px;
  background: #2d3f55;
  z-index: 2;
}

.center-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 2px;
  transition: width 0.05s ease-out;
}


.slip-val {
  font-size: 9px;
  font-weight: 700;
  width: 34px;
  flex: 0 0 34px;
  text-align: right;
  transition: color 0.1s;
}
</style>
