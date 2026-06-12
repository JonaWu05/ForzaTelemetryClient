// F1 換檔燈風格儀錶：以 15 顆燈號顯示轉速區間（綠→黃→紅），含車速、擋位與手煞車警示
<script lang="ts" setup>
import { THEME } from '../../theme'
import { computed } from 'vue'
import type { Telemetry } from '../../types/telemetry'

const props = defineProps<{ telemetry: Telemetry }>()

const LIGHT_COUNT = 15

const speedKmh = computed(() => props.telemetry.SpeedMps * 3.6)
const maxRpm   = computed(() => props.telemetry.EngineMaxRpm || 9500)
const rpmFrac  = computed(() => Math.min(props.telemetry.CurrentEngineRpm / maxRpm.value, 1))

const gearStr = computed(() => {
  if (props.telemetry.Gear === 0)  return 'R'
  if (props.telemetry.Gear === 11) return 'N'
  return String(props.telemetry.Gear)
})

const isHandbrakeActive = computed(() => props.telemetry.HandBrake > 0)

// 0-4 = green, 5-9 = yellow, 10-14 = red
function lightColor(i: number): string {
  if (i < 5)  return THEME.accent
  if (i < 10) return THEME.warn
  return THEME.danger
}

const litCount = computed(() => Math.floor(rpmFrac.value * LIGHT_COUNT))

// Flash all when at/above 95% RPM
const isRedline = computed(() => rpmFrac.value >= 0.95)

const lights = computed(() =>
  Array.from({ length: LIGHT_COUNT }, (_, i) => ({
    active: i < litCount.value,
    color:  lightColor(i),
    flash:  isRedline.value,
  }))
)

const rpmColor = computed(() => {
  const f = rpmFrac.value
  if (f >= 0.90) return THEME.danger
  if (f >= 0.75) return THEME.warn
  return THEME.accent
})
</script>

<template>
  <div class="gauge-f1-panel">

    <!-- Shift lights row -->
    <div class="lights-row" :class="{ redline: isRedline }">
      <div v-for="(light, i) in lights" :key="i"
        class="shift-light"
        :class="{ active: light.active, flash: light.flash && light.active }"
        :style="{ '--c': light.color }"
      ></div>
    </div>

    <!-- Handbrake -->
    <div :class="['hb-dot', { active: isHandbrakeActive }]">(P)</div>

    <!-- Center info -->
    <div class="center-block">
      <div class="gear-num" :style="{ color: rpmColor }">{{ gearStr }}</div>
      <div class="speed-block">
        <span class="speed-num mono">{{ speedKmh.toFixed(0) }}</span>
        <span class="speed-unit">km/h</span>
      </div>
    </div>

    <!-- RPM row -->
    <div class="rpm-readout">
      <span class="mono" :style="{ color: rpmColor }">
        {{ telemetry.CurrentEngineRpm.toFixed(0) }}
      </span>
      <span class="mono dim"> / {{ maxRpm.toFixed(0) }} RPM</span>
    </div>

  </div>
</template>

<style scoped>
.gauge-f1-panel {
  flex: 1.2;
  background: var(--c-bg-panel);
  border: 1px solid var(--c-border);
  border-radius: 8px;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 12px 20px;
  gap: 8px;
  overflow: hidden;
}

/* ── Shift lights ── */
.lights-row {
  display: flex;
  gap: 7px;
  align-items: center;
  padding: 4px 0;
}

.shift-light {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #0d1520;
  border: 1px solid var(--c-border);
}

.shift-light.active {
  background: var(--c);
  box-shadow: 0 0 6px var(--c), 0 0 14px var(--c);
  border-color: transparent;
}

/* flash animation for redline */
@keyframes f1-flash {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0.1; }
}

.shift-light.flash {
  animation: f1-flash 0.18s step-end infinite;
}

.hb-dot {
  position: absolute;
  top: 12px;
  right: 16px;
  font-size: 18px;
  font-weight: 900;
  color: var(--c-danger);
  opacity: 0.12;
  transition: opacity 0.2s;
}
.hb-dot.active {
  opacity: 1;
  text-shadow: 0 0 12px rgba(var(--c-danger-rgb),0.8);
}

/* ── Center block ── */
.center-block {
  display: flex;
  align-items: center;
  gap: 32px;
}

.gear-num {
  font-size: 72px;
  font-weight: 900;
  font-family: 'Consolas', monospace;
  line-height: 1;
  min-width: 60px;
  text-align: center;
  transition: color 0.1s;
}

.speed-block {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.speed-num {
  font-size: 80px;
  font-weight: 800;
  color: var(--c-text-bright);
  line-height: 1;
}
.speed-unit {
  font-size: 14px;
  font-weight: 700;
  color: var(--c-dim);
  text-transform: uppercase;
  letter-spacing: 2px;
}

/* ── RPM readout ── */
.rpm-readout {
  font-size: 13px;
  font-weight: 600;
}
</style>
