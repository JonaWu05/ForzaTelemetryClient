//主選單與分頁切換

<script lang="ts" setup>
import { computed } from 'vue'
import { getCarClassInfo } from '../utils/carClass'

export type TabId = 'gauge' | 'data' | 'map' | 'settings' | 'guide'

const props = defineProps<{
  activeTab: TabId
  isRaceOn: number
  pps: number
  vehicleName: string
  carPi: number
}>()

const classInfo = computed(() => getCarClassInfo(props.carPi))

const emit = defineEmits<{
  (e: 'update:activeTab', val: TabId): void
}>()
</script>

<template>
  <div class="header">
    <div class="nav-left">
      <span class="title">
        Telemetry<span style="color: #00dfa8;"> Client</span>
        <span style="font-size: 10px; color: #4a6475; margin-left: 8px; font-weight: 400;">// FH6 TELEMETRY</span>
      </span>
      <div class="tabs">
        <button :class="{ active: activeTab === 'gauge' }" @click="emit('update:activeTab', 'gauge')">Gauge</button>
        <button :class="{ active: activeTab === 'data' }" @click="emit('update:activeTab', 'data')">Data</button>
        <button :class="{ active: activeTab === 'map' }" @click="emit('update:activeTab', 'map')">Map</button>
      </div>
    </div>
    <div class="hdr-right">
      <span v-if="vehicleName" class="car-badge">
        <span class="badge-class"
          :style="{ background: classInfo.bg, color: classInfo.fg }">{{ classInfo.label }}</span>
        <span class="badge-pi mono">{{ carPi }}</span>
      </span>
      <span v-if="vehicleName" class="vehicle-name">{{ vehicleName }}</span>
      <span class="dim separator">|</span>
      <span :class="['dot', isRaceOn ? 'live' : 'idle']">●</span>
      <span class="dim">{{ isRaceOn ? 'LIVE' : 'IDLE' }}</span>
      <span class="dim separator">|</span>
      <span class="dim mono">{{ pps }} PPS</span>
      <span class="dim separator">|</span>
      <button :class="['settings-btn', { active: activeTab === 'settings' }]"
        @click="emit('update:activeTab', activeTab === 'settings' ? 'gauge' : 'settings')" title="設定">⚙</button>
    </div>
  </div>
</template>

<style scoped>
.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #1a2535;
  padding-bottom: 10px;
  flex: 0 0 auto;
}

.nav-left {
  display: flex;
  align-items: center;
  gap: 24px;
}

.title {
  font-weight: 800;
  font-size: 18px;
  letter-spacing: 1px;
  color: #ffffff;
}

.tabs {
  display: flex;
  gap: 4px;
  background: #070a0e;
  padding: 3px;
  border-radius: 6px;
}

.tabs button {
  background: transparent;
  border: none;
  color: #5a7a90;
  font-weight: 700;
  font-size: 11px;
  padding: 6px 16px;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s;
}

.tabs button.active {
  background: #1a2535;
  color: #00dfa8;
}

.hdr-right {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  text-transform: uppercase;
}

.separator {
  margin: 0 4px;
  color: #223145;
}

.dot {
  font-size: 10px;
}

.dot.live {
  color: #2ed573;
  text-shadow: 0 0 8px #2ed573;
}

.dot.idle {
  color: #3a4a5a;
}

.settings-btn {
  background: transparent;
  border: none;
  color: #5a7a90;
  font-size: 16px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
  line-height: 1;
  transition: all 0.2s;
}

.settings-btn:hover {
  color: #c8dae8;
}

.settings-btn.active {
  color: #00dfa8;
}

.vehicle-name {
  font-size: 11px;
  font-weight: 700;
  color: #c8dae8;
  letter-spacing: 0.5px;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.car-badge {
  display: inline-flex;
  align-items: stretch;
  border-radius: 4px;
  overflow: hidden;
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.5px;
  flex-shrink: 0;
  line-height: 1;
}

.badge-class {
  padding: 2px 5px;
  font-family: 'Consolas', monospace;
  font-weight: 900;
  font-size: 11px;
}

.badge-pi {
  background: #111;
  color: #e8e8e8;
  padding: 2px 5px;
  font-size: 11px;
  font-weight: 700;
}
</style>
