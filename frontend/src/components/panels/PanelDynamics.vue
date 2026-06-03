// 車身動態面板：以 ADI（人工地平線）SVG 顯示車身俯仰角與滾轉角，下方顯示左右懸吊行程百分比
<script lang="ts" setup>
import { getCurrentInstance } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { useAdi, suspColor, PITCH_LINES, BANK_TICKS } from '../../composables/useAdi'

const props = defineProps<{ telemetry: Telemetry }>()

const clipId = `adi-clip-${getCurrentInstance()!.uid}`

const telRef = { get value() { return props.telemetry } }
const { rollDeg, pitchDeg, pitchOffset, suspLeft, suspRight } = useAdi(telRef)

const pitchLines = PITCH_LINES
const bankTicks  = BANK_TICKS
</script>

<template>
  <div class="panel dynamics-panel flex-panel">
    <div class="panel-title">車身動態</div>

    <div class="dynamics-body">

      <!-- Left suspension column: FL (top) + RL (bottom) -->
      <div class="susp-col">
        <div v-for="c in suspLeft" :key="c.id" class="susp-corner">
          <div class="corner-id" :style="{ color: suspColor(c.v) }">{{ c.id }}</div>
          <div class="susp-track">
            <div class="susp-fill" :style="{ height: (c.v * 100) + '%', background: suspColor(c.v) }"/>
          </div>
          <div class="corner-pct mono dim">{{ (c.v * 100).toFixed(0) }}</div>
        </div>
      </div>

      <!-- Center: Attitude Indicator -->
      <div class="adi-center">
        <svg viewBox="0 0 200 200" class="adi-svg">
          <defs>
            <clipPath :id="clipId">
              <circle cx="100" cy="100" r="84"/>
            </clipPath>
          </defs>

          <g :clip-path="`url(#${clipId})`">
            <g :transform="`rotate(${rollDeg}, 100, 100) translate(0, ${pitchOffset})`">
              <rect x="-500" y="-500" width="1200" height="605" fill="#0d2845"/>
              <rect x="-500" y="100"  width="1200" height="600" fill="#3b1f08"/>
              <line x1="-500" y1="100" x2="700" y2="100" stroke="#c8dae8" stroke-width="1.5"/>
              <g v-for="pl in pitchLines" :key="pl.deg">
                <line :x1="100 - pl.halfW" :y1="pl.y" :x2="100 + pl.halfW" :y2="pl.y"
                  stroke="white" stroke-width="0.8" opacity="0.5"/>
                <text :x="100 + pl.halfW + 3" :y="pl.y + 3"
                  fill="white" font-size="6.5" opacity="0.4" font-family="Consolas, monospace"
                >{{ pl.label }}</text>
              </g>
            </g>
          </g>

          <circle cx="100" cy="100" r="93" fill="none" stroke="#0a0d11" stroke-width="10"/>
          <circle cx="100" cy="100" r="86" fill="none" stroke="#1e2a35" stroke-width="1"/>

          <line v-for="(tick, i) in bankTicks" :key="i"
            :x1="tick.x1" :y1="tick.y1" :x2="tick.x2" :y2="tick.y2"
            stroke="#3a5268" stroke-width="1"/>
          <polygon points="100,14 96.5,22 103.5,22" fill="#3a5268"/>

          <g :transform="`rotate(${rollDeg}, 100, 100)`">
            <polygon points="100,16 97,24 103,24" fill="#ffd700" opacity="0.85"/>
          </g>

          <line x1="56"  y1="100" x2="84"  y2="100" stroke="#ffd700" stroke-width="2.5" stroke-linecap="round"/>
          <line x1="116" y1="100" x2="144" y2="100" stroke="#ffd700" stroke-width="2.5" stroke-linecap="round"/>
          <line x1="100" y1="95"  x2="100" y2="105" stroke="#ffd700" stroke-width="2"   stroke-linecap="round"/>
          <circle cx="100" cy="100" r="3.5" fill="#ffd700"/>
        </svg>

        <div class="adi-readout">
          <span>
            <span class="dim">R </span>
            <span class="mono" :style="{ color: Math.abs(rollDeg) > 20 ? '#ffa502' : '#c8dae8' }">
              {{ rollDeg >= 0 ? '+' : '' }}{{ rollDeg.toFixed(1) }}°
            </span>
          </span>
          <span>
            <span class="dim">P </span>
            <span class="mono" :style="{ color: Math.abs(pitchDeg) > 10 ? '#ffa502' : '#c8dae8' }">
              {{ pitchDeg >= 0 ? '+' : '' }}{{ pitchDeg.toFixed(1) }}°
            </span>
          </span>
        </div>
      </div>

      <!-- Right suspension column: FR (top) + RR (bottom) -->
      <div class="susp-col">
        <div v-for="c in suspRight" :key="c.id" class="susp-corner">
          <div class="corner-id" :style="{ color: suspColor(c.v) }">{{ c.id }}</div>
          <div class="susp-track">
            <div class="susp-fill" :style="{ height: (c.v * 100) + '%', background: suspColor(c.v) }"/>
          </div>
          <div class="corner-pct mono dim">{{ (c.v * 100).toFixed(0) }}</div>
        </div>
      </div>

    </div>
  </div>
</template>

<style scoped>
.dynamics-panel {
  height: 100%;
  min-height: 0;
}

.dynamics-body {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 10px;
  align-items: stretch;
}

/* ── Suspension side columns ── */
.susp-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 44px;
  flex-shrink: 0;
}

.susp-corner {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  min-height: 0;
}

.corner-id {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.5px;
  font-family: 'Consolas', monospace;
  transition: color 0.1s;
}

.susp-track {
  flex: 1;
  width: 22px;
  min-height: 0;
  background: #0d1520;
  border: 1px solid #1a2535;
  border-radius: 3px;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  overflow: hidden;
}

.susp-fill {
  width: 100%;
  transition: height 0.05s ease-out, background 0.1s;
}

.corner-pct {
  font-size: 9px;
  font-weight: 600;
}

/* ── Attitude Indicator ── */
.adi-center {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.adi-svg {
  flex: 1;
  min-height: 0;
  max-height: 200px;
  width: auto;
  aspect-ratio: 1 / 1;
}

.adi-readout {
  display: flex;
  gap: 14px;
  font-size: 12px;
  font-weight: 600;
}
</style>
