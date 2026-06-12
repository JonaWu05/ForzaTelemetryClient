// 極簡儀錶：僅顯示車速、擋位和轉速顏色圓點，適合螢幕空間不足時使用
<script lang="ts" setup>
import { THEME } from '../../theme'
import { computed } from 'vue'
import type { Telemetry } from '../../types/telemetry'

const props = defineProps<{ telemetry: Telemetry }>()

const speedKmh = computed(() => props.telemetry.SpeedMps * 3.6)
const maxRpm   = computed(() => props.telemetry.EngineMaxRpm || 9500)
const rpmFrac  = computed(() => Math.min(props.telemetry.CurrentEngineRpm / maxRpm.value, 1))

const gearStr = computed(() => {
  if (props.telemetry.Gear === 0)  return 'R'
  if (props.telemetry.Gear === 11) return 'N'
  return String(props.telemetry.Gear)
})

const rpmColor = computed(() => {
  const f = rpmFrac.value
  if (f >= 0.90) return THEME.danger
  if (f >= 0.75) return THEME.warn
  return THEME.accent
})

const isHandbrakeActive = computed(() => props.telemetry.HandBrake > 0)
</script>

<template>
  <div class="gauge-minimal-panel">

    <!-- Gear top-left -->
    <div class="gear-box" :style="{ borderColor: rpmColor + '55', color: rpmColor }">
      {{ gearStr }}
    </div>

    <!-- Handbrake top-right -->
    <div :class="['hb-dot', { active: isHandbrakeActive }]">(P)</div>

    <!-- Speed center -->
    <div class="speed-center">
      <span class="speed-num mono">{{ speedKmh.toFixed(0) }}</span>
      <span class="speed-unit">km/h</span>
    </div>

    <!-- RPM label + bar at bottom -->
    <div class="rpm-area">
      <div class="rpm-label-row">
        <span class="mono" :style="{ color: rpmColor }">
          {{ telemetry.CurrentEngineRpm.toFixed(0) }} RPM
        </span>
        <span class="mono dim">/ {{ maxRpm.toFixed(0) }}</span>
      </div>
      <div class="rpm-thin-track">
        <div class="rpm-thin-fill"
          :style="{ transform: `scaleX(${rpmFrac})`, background: rpmColor }">
        </div>
        <div class="rpm-thin-redzone"></div>
      </div>
    </div>

  </div>
</template>

<style scoped>
.gauge-minimal-panel {
  flex: 1.2;
  background: var(--c-bg-panel);
  border: 1px solid var(--c-border);
  border-radius: 8px;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 16px 20px 12px;
  overflow: hidden;
}

.gear-box {
  position: absolute;
  top: 14px;
  left: 18px;
  font-size: 36px;
  font-weight: 900;
  font-family: 'Consolas', monospace;
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid;
  border-radius: 8px;
  background: var(--c-bg-deep);
  transition: color 0.1s, border-color 0.1s;
}

.hb-dot {
  position: absolute;
  top: 16px;
  right: 18px;
  font-size: 20px;
  font-weight: 900;
  color: var(--c-danger);
  opacity: 0.12;
  transition: opacity 0.2s;
}
.hb-dot.active {
  opacity: 1;
  text-shadow: 0 0 12px rgba(var(--c-danger-rgb),0.8);
}

.speed-center {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.speed-num {
  font-size: 110px;
  font-weight: 800;
  color: var(--c-text-bright);
  line-height: 1;
  letter-spacing: -2px;
}
.speed-unit {
  font-size: 18px;
  font-weight: 700;
  color: var(--c-dim);
  text-transform: uppercase;
  letter-spacing: 2px;
}

.rpm-area {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding: 0 0 0;
}

.rpm-label-row {
  display: flex;
  justify-content: center;
  align-items: baseline;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  padding: 0 16px 5px;
}

.rpm-thin-track {
  position: relative;
  height: 5px;
  background: #0d1520;
  border-top: 1px solid var(--c-border);
  overflow: hidden;
}
.rpm-thin-fill {
  position: absolute;
  left: 0; top: 0; bottom: 0;
  width: 100%;
  transform-origin: left center;
}
.rpm-thin-redzone {
  position: absolute;
  right: 0; top: 0; bottom: 0;
  width: 12%;
  background: rgba(var(--c-danger-rgb),0.15);
  border-left: 1px solid rgba(var(--c-danger-rgb),0.3);
}
</style>
