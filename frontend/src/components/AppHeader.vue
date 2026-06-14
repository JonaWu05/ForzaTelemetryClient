//主選單與分頁切換

<script lang="ts" setup>
import { computed } from 'vue'
import { getCarClassInfo } from '../utils/carClass'
import { t } from '../composables/useI18n'

export type TabId = 'gauge' | 'data' | 'map' | 'analysis' | 'settings' | 'guide'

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
        Telemetry<span style="color: var(--c-accent);"> Client</span>
        <span style="font-size: 10px; color: #4a6475; margin-left: 8px; font-weight: 400;">// FH6 TELEMETRY</span>
      </span>
      <div class="tabs">
        <button :class="{ active: activeTab === 'gauge' }" @click="emit('update:activeTab', 'gauge')">Gauge</button>
        <button :class="{ active: activeTab === 'data' }" @click="emit('update:activeTab', 'data')">Data</button>
        <button :class="{ active: activeTab === 'map' }" @click="emit('update:activeTab', 'map')">Map</button>
        <button :class="{ active: activeTab === 'analysis' }" @click="emit('update:activeTab', 'analysis')">Analysis</button>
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
        @click="emit('update:activeTab', activeTab === 'settings' ? 'gauge' : 'settings')" :title="t('header.settings')">⚙</button>
    </div>
  </div>
</template>

<style scoped>
.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid var(--c-border);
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
  color: var(--c-text-bright);
}

.tabs {
  display: flex;
  gap: 4px;
  background: var(--c-bg-deep);
  padding: 3px;
  border-radius: 6px;
}

.tabs button {
  background: transparent;
  border: none;
  color: var(--c-text-muted);
  font-weight: 700;
  font-size: 11px;
  padding: 6px 16px;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s;
}

.tabs button.active {
  background: var(--c-border);
  color: var(--c-accent);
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
  color: var(--c-live);
  text-shadow: 0 0 8px var(--c-live);
}

.dot.idle {
  color: #3a4a5a;
}

.settings-btn {
  background: transparent;
  border: none;
  color: var(--c-text-muted);
  font-size: 16px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
  line-height: 1;
  transition: all 0.2s;
}

.settings-btn:hover {
  color: var(--c-text-primary);
}

.settings-btn.active {
  color: var(--c-accent);
}

.vehicle-name {
  font-size: 11px;
  font-weight: 700;
  color: var(--c-text-primary);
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
