// 根元件：管理分頁切換（儀錶/資料/地圖/設定/說明）、UDP 遙測資料接收與 shallowReactive 狀態，以及下方 Panel 的顯示配置
<script lang="ts" setup>
import { shallowReactive, reactive, onMounted, ref, computed, watch, type Component } from 'vue'
import type { Telemetry } from './types/telemetry'
import { getVehicleName } from './data/carOrdinals'
import TrackMap from './components/TrackMap.vue'
import DetailedData from './components/DetailedData.vue'
import AppHeader, { type TabId } from './components/AppHeader.vue'
import ReplayBar from './components/ReplayBar.vue'
import { useReplay } from './composables/useReplay'
import GaugePanel from './components/gauges/GaugePanel.vue'
import SettingsPanel, { type HudSettings } from './components/SettingsPanel.vue'
import PanelTire from './components/panels/PanelTire.vue'
import PanelInputs from './components/panels/PanelInputs.vue'
import PanelEngine from './components/panels/PanelEngine.vue'
import PanelLap from './components/panels/PanelLap.vue'
import PanelMap from './components/panels/PanelMap.vue'
import PanelGForce from './components/panels/PanelGForce.vue'
import PanelDynamics from './components/panels/PanelDynamics.vue'
import PanelBalance from './components/panels/PanelBalance.vue'
import PanelMiniGauge from './components/panels/PanelMiniGauge.vue'
import PanelTrace from './components/panels/PanelTrace.vue'
import PanelGuide from './components/panels/PanelGuide.vue'

const PANEL_COMPONENTS: Record<string, Component> = {
  tire: PanelTire,
  inputs: PanelInputs,
  engine: PanelEngine,
  lap: PanelLap,
  map: PanelMap,
  gforce: PanelGForce,
  dynamics: PanelDynamics,
  balance: PanelBalance,
  minigauge: PanelMiniGauge,
  trace: PanelTrace,
}

const activeTab = ref<TabId>('gauge')
const replay = useReplay()
const activeTelemetry = computed<Telemetry>(() =>
  replay.mode.value === 'replay' && replay.currentFrame.value !== null
    ? replay.currentFrame.value
    : t
)
const pps = ref(0)
let _pktsBuf = 0
setInterval(() => { pps.value = _pktsBuf; _pktsBuf = 0 }, 1000)

const t = shallowReactive<Telemetry>({
  // ── Sled ──────────────────────────────────────────────────────────────
  IsRaceOn: 0, TimestampMS: 0,
  EngineMaxRpm: 9500, EngineIdleRpm: 800, CurrentEngineRpm: 0,
  AccelerationX: 0, AccelerationY: 0, AccelerationZ: 0,
  VelocityX: 0, VelocityY: 0, VelocityZ: 0,
  AngularVelocityX: 0, AngularVelocityY: 0, AngularVelocityZ: 0,
  Yaw: 0, Pitch: 0, Roll: 0,
  NormSuspTravelFL: 0, NormSuspTravelFR: 0, NormSuspTravelRL: 0, NormSuspTravelRR: 0,
  TireSlipRatioFL: 0, TireSlipRatioFR: 0, TireSlipRatioRL: 0, TireSlipRatioRR: 0,
  TireSlipAngleFL: 0, TireSlipAngleFR: 0, TireSlipAngleRL: 0, TireSlipAngleRR: 0,
  TireCombinedSlipFL: 0, TireCombinedSlipFR: 0, TireCombinedSlipRL: 0, TireCombinedSlipRR: 0,
  WheelRotationSpeedFL: 0, WheelRotationSpeedFR: 0, WheelRotationSpeedRL: 0, WheelRotationSpeedRR: 0,
  SuspTravelMetersFL: 0, SuspTravelMetersFR: 0, SuspTravelMetersRL: 0, SuspTravelMetersRR: 0,
  CarOrdinal: 0, CarClass: -1, CarPerformanceIndex: 0, DrivetrainType: -1, NumCylinders: 0,
  // ── Dash ──────────────────────────────────────────────────────────────
  PositionX: 0, PositionY: 0, PositionZ: 0,
  SpeedMps: 0, Power: 0, Torque: 0,
  TireTempFL: 25, TireTempFR: 25, TireTempRL: 25, TireTempRR: 25,
  Boost: 0, Fuel: 1, DistanceTraveled: 0,
  BestLap: 0, LastLap: 0, CurrentLap: 0, CurrentRaceTime: 0,
  LapNumber: 0, RacePosition: 0,
  Accel: 0, Brake: 0, Clutch: 0, HandBrake: 0, Gear: 11, Steer: 0,
  VehicleName: '',
})

// ── Settings ──────────────────────────────────────────────────────────────

const DEFAULT_SETTINGS: HudSettings = {
  udpIp: '0.0.0.0',
  udpPort: '20066',
  showGauge: true,
  gaugeStyle: 'linear',
  bottomPanels: ['inputs', 'tire'] as (string | null)[],
  recDir: '',
}

function parseSettings(s: any): HudSettings {
  return {
    udpIp: s.udpIp ?? DEFAULT_SETTINGS.udpIp,
    udpPort: s.udpPort ?? DEFAULT_SETTINGS.udpPort,
    showGauge: s.showGauge ?? s.panels?.gauge ?? true,
    gaugeStyle: s.gaugeStyle ?? DEFAULT_SETTINGS.gaugeStyle,
    bottomPanels: s.bottomPanels ?? DEFAULT_SETTINGS.bottomPanels,
    recDir: s.recDir ?? DEFAULT_SETTINGS.recDir,
  }
}

const settings = reactive<HudSettings>({ ...DEFAULT_SETTINGS })

async function loadSettings() {
  const go = (window as any).go
  if (go?.main?.App?.LoadSettings) {
    const raw: string = await go.main.App.LoadSettings()
    if (raw) {
      try { Object.assign(settings, parseSettings(JSON.parse(raw))); return } catch { }
    }
    // Migrate from localStorage on first run
    const lsRaw = localStorage.getItem('forzahud-settings')
    if (lsRaw) {
      try {
        Object.assign(settings, parseSettings(JSON.parse(lsRaw)))
        await go.main.App.SaveSettings(JSON.stringify({ ...settings }))
        localStorage.removeItem('forzahud-settings')
      } catch { }
    }
  } else {
    // Dev / browser fallback
    const raw = localStorage.getItem('forzahud-settings')
    if (raw) {
      try { Object.assign(settings, parseSettings(JSON.parse(raw))) } catch { }
    }
  }
}

async function saveSettings() {
  const go = (window as any).go
  if (go?.main?.App?.SaveSettings) {
    go.main.App.SaveSettings(JSON.stringify({ ...settings }))
  } else {
    localStorage.setItem('forzahud-settings', JSON.stringify({ ...settings }))
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
function saveSettingsDebounced() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(saveSettings, 300)
}

function onShowGauge(val: boolean) {
  settings.showGauge = val
  saveSettingsDebounced()
}

function onGaugeStyle(style: string) {
  settings.gaugeStyle = style
  saveSettingsDebounced()
}

function onBottomPanels(panels: (string | null)[]) {
  settings.bottomPanels = panels
  saveSettingsDebounced()
}

function onRecDir(dir: string) {
  settings.recDir = dir
  saveSettingsDebounced()
}

async function onApplyUDP(cfg: { ip: string; port: string }) {
  settings.udpIp = cfg.ip
  settings.udpPort = cfg.port
  saveSettings()
  const go = (window as any).go
  if (go?.main?.App?.SetUDPConfig) {
    await go.main.App.SetUDPConfig(cfg.ip, cfg.port)
  }
}

const activePanels = computed(() =>
  settings.bottomPanels.filter((p: string | null): p is string => !!p)
)

const subGridCols = computed(() =>
  activePanels.value.length <= 1 ? '1fr' : '1fr 1fr'
)

onMounted(async () => {
  (document.body.style as any).zoom = '100%'

  if ('PerformanceObserver' in window) {
    const obs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        console.warn(`[perf] long task ${e.duration.toFixed(1)}ms @ ${e.startTime.toFixed(0)}ms`, e)
      }
    })
    obs.observe({ type: 'longtask', buffered: true })
  }

  await loadSettings()

  const go = (window as any).go
  if (go?.main?.App?.SetUDPConfig) {
    const { udpIp, udpPort } = settings
    if (udpIp !== DEFAULT_SETTINGS.udpIp || udpPort !== DEFAULT_SETTINGS.udpPort) {
      await go.main.App.SetUDPConfig(udpIp, udpPort)
    }
  }

  const rt = (window as any).runtime
  if (rt) {
    let _cachedOrdinal = -1, _cachedVehicleName = ''
    rt.EventsOn('forza-data', (data: any) => {
      if (data.CarOrdinal !== _cachedOrdinal) {
        _cachedOrdinal = data.CarOrdinal
        _cachedVehicleName = getVehicleName(data.CarOrdinal)
      }
      data.VehicleName = _cachedVehicleName
      Object.assign(t, data)
      _pktsBuf++
    })
  }
})
</script>

<template>
  <div class="root">
    <AppHeader v-model:activeTab="activeTab" :isRaceOn="t.IsRaceOn" :pps="pps" :vehicleName="activeTelemetry.VehicleName" :carPi="activeTelemetry.CarPerformanceIndex" />

    <div class="content-area">
      <div v-if="activeTab === 'gauge'" class="tab-gauge-layout">
        <GaugePanel v-if="settings.showGauge" :telemetry="activeTelemetry" :gauge-style="settings.gaugeStyle" />
        <div v-if="activePanels.length > 0" class="gauge-sub-grid"
          :style="{ gridTemplateColumns: subGridCols, gridTemplateRows: activePanels.length > 2 ? '1fr 1fr' : '1fr' }">
          <component v-for="panelId in activePanels" :key="panelId" :is="PANEL_COMPONENTS[panelId]" :telemetry="activeTelemetry" />
        </div>
      </div>

      <div v-if="activeTab === 'data'" style="height: 100%;">
        <DetailedData :telemetry="activeTelemetry" />
      </div>

      <div v-if="activeTab === 'map'" style="height: 100%;">
        <TrackMap :telemetry="activeTelemetry" />
      </div>

      <div v-if="activeTab === 'settings'" style="height: 100%;">
        <SettingsPanel :settings="settings" @update:showGauge="onShowGauge" @update:gaugeStyle="onGaugeStyle"
          @update:bottomPanels="onBottomPanels"
          @update:recDir="onRecDir"
          @apply-udp="onApplyUDP" @open-guide="activeTab = 'guide'" />
      </div>

      <div v-if="activeTab === 'guide'" style="height: 100%; overflow-y: auto;">
        <PanelGuide @back="activeTab = 'settings'" />
      </div>
    </div>

    <ReplayBar
      :mode="replay.mode.value"
      :playing="replay.playing.value"
      :head="replay.head.value"
      :frameCount="replay.frames.value.length"
      :fileName="replay.fileName.value"
      :playbackRate="replay.playbackRate.value"
      :currentSeconds="replay.currentSeconds.value"
      :totalSeconds="replay.totalSeconds.value"
      :recDir="settings.recDir"
      :carName="activeTelemetry.VehicleName"
      @load="replay.loadFile($event)"
      @toggle-play="replay.togglePlay()"
      @seek="replay.seek($event)"
      @set-rate="replay.setRate($event)"
      @set-mode="replay.setMode($event)"
    />
  </div>
</template>

<style>
/* ── Mini-map: 覆蓋 TrackMap 在小尺寸下多餘的 panel chrome ── */
.mini-map-wrapper {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  margin: -14px;
  width: calc(100% + 28px);
}

.mini-map-wrapper .track-map-container {
  flex: 1;
  min-height: 0;
  height: auto;
}

.mini-map-wrapper .map-panel {
  padding: 0;
  border: none;
  background: transparent;
  border-radius: 0;
  gap: 0;
}

.mini-map-wrapper .panel-header {
  padding: 5px 8px;
  margin-bottom: 0;
}

.mini-map-wrapper .panel-title {
  display: none;
}

.mini-map-wrapper .reset-btn {
  font-size: 10px;
  padding: 2px 8px;
}

.mini-map-wrapper .map-viewport {
  border-radius: 0;
  border-left: none;
  border-right: none;
  border-bottom: none;
}

*,
*::before,
*::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html,
body,
#app {
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #0a0d11;
}

/* ── 共用工具類（供各 component 使用）── */
.dim {
  color: #4a6475;
}

.mono {
  font-family: 'Consolas', monospace;
  font-variant-numeric: tabular-nums;
}

/* ── Panel 框架（各 Panel* component 共用）── */
.panel {
  background: linear-gradient(170deg, #121e2e 0%, #0b1420 100%);
  border: 1px solid #1a2535;
  border-top-color: #263c52;
  border-radius: 8px;
  padding: 14px;
  overflow: hidden;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.05),
    inset 0 -3px 10px rgba(0, 0, 0, 0.35),
    0 4px 20px rgba(0, 0, 0, 0.55);
}

.panel-title {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 2px;
  color: #4e6b82;
  margin-bottom: 12px;
  border-left: 2px solid #00dfa8;
  padding-left: 6px;
}

.flex-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

/* ── 全域滾動條樣式 ── */
::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
::-webkit-scrollbar-track {
  background: #070a0e;
  border-radius: 3px;
}
::-webkit-scrollbar-thumb {
  background: #1e3048;
  border-radius: 3px;
}
::-webkit-scrollbar-thumb:hover {
  background: #2a4460;
}
::-webkit-scrollbar-corner {
  background: #070a0e;
}
</style>

<style scoped>
.root {
  display: flex;
  flex-direction: column;
  height: 100vh;
  padding: 16px;
  gap: 12px;
  background: #0a0d11;
  color: #d0dce8;
  font-family: 'Microsoft JhengHei', 'Segoe UI', system-ui, sans-serif;
  overflow: hidden;
  user-select: none;
  -webkit-font-smoothing: antialiased;
}

.content-area {
  flex: 1;
  min-height: 0;
}

.tab-gauge-layout {
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 12px;
}

.gauge-sub-grid {
  flex: 1;
  display: grid;
  gap: 12px;
  min-height: 0;
}
</style>
