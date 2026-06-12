// 線性儀錶：以水平長條顯示轉速百分比，高轉速時變色提示換檔，含車速、擋位與手煞車警示
<script lang="ts" setup>
import { THEME } from '../../theme'
import { computed } from 'vue'
import type { Telemetry } from '../../types/telemetry'

const props = defineProps<{ telemetry: Telemetry }>()

const speedKmh = computed(() => props.telemetry.SpeedMps * 3.6)
const rpmPct = computed(() =>
  Math.min((props.telemetry.CurrentEngineRpm / (props.telemetry.EngineMaxRpm || 9500)) * 100, 100)
)
const isHandbrakeActive = computed(() =>
  Math.min(Math.round(props.telemetry.HandBrake / 255 * 100), 100) > 0
)
const rpmColor = computed(() => {
  const p = rpmPct.value
  if (p >= 90) return THEME.danger
  if (p >= 75) return THEME.warn
  return THEME.accent
})
const gearStr = computed(() => {
  if (props.telemetry.Gear === 0) return 'R'
  if (props.telemetry.Gear === 11) return 'N'
  return String(props.telemetry.Gear)
})

const rpmTicks = computed(() => {
  const max = props.telemetry.EngineMaxRpm || 9500
  const ticks = []
  for (let rpm = 1000; rpm < max; rpm += 1000) {
    ticks.push({ rpm, pct: (rpm / max) * 100 })
  }
  return ticks
})
</script>

<template>
  <div class="gauge-main-panel">
    <div :class="['handbrake-indicator', { active: isHandbrakeActive }]">
      <span class="hb-icon">(P)</span>
      <span class="hb-text">Handbrake</span>
    </div>

    <div class="center-cluster">
      <div class="horizontal-rpm-block">
        <div class="rpm-bar-outer">
          <div class="rpm-bar-fill" :style="{ transform: `scaleX(${rpmPct / 100})`, background: rpmColor }"></div>
          <div class="redline-marker"></div>
          <div v-for="tick in rpmTicks" :key="tick.rpm"
            class="rpm-tick"
            :style="{ left: tick.pct + '%' }"
          ></div>
          <div class="rpm-stripes"></div>
        </div>
        <div class="rpm-sub-info">
          <span class="mono dim">{{ telemetry.EngineIdleRpm.toFixed(0) }}</span>
          <span class="rpm-numeric mono" :style="{ color: rpmColor }">
            {{ telemetry.CurrentEngineRpm.toFixed(0) }} <span class="rpm-unit">RPM</span>
          </span>
          <span class="mono dim">{{ telemetry.EngineMaxRpm.toFixed(0) }}</span>
        </div>
      </div>

      <div class="digital-display-box">
        <div class="gear-display">{{ gearStr }}</div>
        <div class="speed-display mono">
          <span class="speed-val">{{ speedKmh.toFixed(0) }}</span>
          <span class="speed-unit">km/h</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gauge-main-panel {
  flex: 1.2;
  background: var(--c-bg-panel);
  border: 1px solid var(--c-border);
  border-radius: 8px;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

.handbrake-indicator {
  position: absolute;
  top: 16px;
  right: 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  opacity: 0.15;
  transition: all 0.2s ease;
  color: var(--c-danger);
}
.handbrake-indicator.active {
  opacity: 1;
  text-shadow: 0 0 12px rgba(var(--c-danger-rgb), 0.8);
}
.hb-icon { font-size: 24px; font-weight: 900; }
.hb-text { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; font-weight: 700; margin-top: 2px; }

.center-cluster {
  width: 95%;
  max-width: 860px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: center;
}

.horizontal-rpm-block {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.rpm-bar-outer {
  height: 76px;
  background: #0d1520;
  border: 2px solid var(--c-border-light);
  position: relative;
  transform: skewX(-12deg);
  overflow: hidden;
  border-radius: 4px;
}
.rpm-bar-fill {
  width: 100%;
  height: 100%;
  transform-origin: left center;
}
.redline-marker {
  position: absolute;
  right: 0; top: 0; bottom: 0;
  width: 12%;
  background: rgba(var(--c-danger-rgb), 0.15);
  border-left: 1px dashed rgba(var(--c-danger-rgb), 0.5);
  z-index: 1;
}
.rpm-tick {
  position: absolute;
  top: 0; bottom: 0;
  width: 1px;
  background: rgba(255, 255, 255, 0.1);
  z-index: 3;
}
.rpm-stripes {
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(90deg, transparent, transparent 10px, var(--c-bg-panel) 10.5px, var(--c-bg-panel) 13px);
  z-index: 2;
  pointer-events: none;
}

.rpm-sub-info {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 11px;
  color: #0e7dc7;
  font-weight: 600;
  padding: 0 4px;
}
.rpm-numeric { font-size: 26px; font-weight: 800; }
.rpm-unit { font-size: 12px; font-weight: 600; opacity: 0.6; }

.digital-display-box {
  width: 100%;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  min-height: 86px;
}
.gear-display {
  font-size: 64px;
  font-weight: 900;
  color: var(--c-text-bright);
  line-height: 1;
  border: 3px solid var(--c-border-light);
  width: 85px; height: 85px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: var(--c-bg-deep);
  z-index: 2;
}
.speed-display {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: baseline;
  gap: 6px;
  z-index: 1;
}
.speed-val { font-size: 92px; font-weight: 800; color: var(--c-text-bright); line-height: 1; }
.speed-unit { font-size: 16px; color: var(--c-dim); font-weight: 700; text-transform: uppercase; }
</style>
