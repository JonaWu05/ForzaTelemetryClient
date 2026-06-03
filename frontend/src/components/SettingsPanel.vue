//設定頁面，包含 UDP 連線設定、面板顯示選項等

<script lang="ts" setup>
import { reactive, ref, watch, computed } from 'vue'

export interface HudSettings {
  udpIp: string
  udpPort: string
  showGauge: boolean
  gaugeStyle: string
  bottomPanels: (string | null)[]
  chartFps: number
}

const props = defineProps<{ settings: HudSettings }>()
const emit = defineEmits<{
  'update:showGauge':    [boolean]
  'update:gaugeStyle':   [string]
  'update:bottomPanels': [(string | null)[]]
  'update:chartFps':     [number]
  'apply-udp':           [{ ip: string; port: string }]
  'open-guide':          []
}>()

const local = reactive({
  udpIp:  props.settings.udpIp,
  udpPort: props.settings.udpPort,
})

const showGauge  = ref(props.settings.showGauge)
const gaugeStyle = ref(props.settings.gaugeStyle ?? 'linear')
const chartFps   = ref(props.settings.chartFps ?? 30)

// Always store 4 slots internally; emit 2 or 4 depending on gauge state
const allSlots = ref<(string | null)[]>(
  Array.from({ length: 4 }, (_, i) => props.settings.bottomPanels[i] ?? null)
)

const activeCount   = computed(() => showGauge.value ? 2 : 4)
const visibleSlots  = computed(() => allSlots.value.slice(0, activeCount.value))

watch(showGauge, (v) => {
  emit('update:showGauge', v)
  emit('update:bottomPanels', allSlots.value.slice(0, v ? 2 : 4))
})

watch(gaugeStyle, (v) => emit('update:gaugeStyle', v))
watch(chartFps,   (v) => emit('update:chartFps', v))

function updateSlot(index: number, value: string | null) {
  if (value) {
    for (let i = 0; i < 4; i++) {
      if (i !== index && allSlots.value[i] === value) allSlots.value[i] = null
    }
  }
  allSlots.value[index] = value
  emit('update:bottomPanels', allSlots.value.slice(0, activeCount.value))
}

const GAUGE_STYLES = [
  { id: 'linear',   label: '橫條  Linear Bar',    desc: '水平 RPM 條 + 大速度數字' },
  { id: 'analog',   label: '指針  Analog Needle', desc: 'SVG 圓形儀表盤 + 旋轉指針' },
  { id: 'minimal',  label: '極簡  Minimal',       desc: '超大速度數字 + 底部細條' },
  { id: 'f1lights', label: '賽車燈 LED Bars',     desc: '15 顆燈從綠到紅，紅線時閃爍' },
]

const FPS_OPTIONS = [
  { hz: 10, label: '你有毛病嗎' },
  { hz: 20, label: '卡卡的餒'     },
  { hz: 30, label: '預設' },
  { hz: 60, label: '高刷新' },
]

const PANEL_OPTIONS = [
  { id: 'inputs',    label: '輸入',     sub: 'Throttle / Brake / Steer' },
  { id: 'engine',    label: '引擎',     sub: 'Power / Torque / Boost'   },
  { id: 'lap',       label: '圈速',     sub: 'Lap Times / Position'     },
  { id: 'tire',      label: '胎壓懸吊', sub: 'Temp / Suspension'        },
  { id: 'map',       label: '地圖',     sub: 'Track Map'                },
  { id: 'gforce',    label: 'G 值',     sub: 'G-Force Meter'            },
  { id: 'dynamics',  label: '車身動態', sub: 'Attitude + Suspension'    },
  { id: 'balance',   label: '操控平衡', sub: 'Oversteer / Understeer'   },
  { id: 'minigauge', label: '小儀表',   sub: 'Mini RPM Gauge'           },
  { id: 'trace',     label: '煞車痕跡', sub: 'Speed / Throttle / Brake' },
]

function applyUDP() {
  emit('apply-udp', { ip: local.udpIp, port: local.udpPort })
}
</script>

<template>
  <div class="settings-root">
    <div class="settings-content">

      <!-- Gauge toggle + style -->
      <section class="cfg-section">
        <div class="section-title">頂部面板</div>
        <label class="toggle-row">
          <div class="toggle-info">
            <span class="toggle-label-text">RPM / 速度儀表</span>
            <span class="toggle-desc dim">GaugePanel</span>
          </div>
          <div class="toggle-switch" :class="{ on: showGauge }" @click="showGauge = !showGauge">
            <div class="toggle-thumb"></div>
          </div>
        </label>

        <div class="gauge-style-row">
          <label class="field-label">儀表風格</label>
          <div class="select-wrapper">
            <select v-model="gaugeStyle" class="style-select">
              <option v-for="s in GAUGE_STYLES" :key="s.id" :value="s.id">
                {{ s.label }}
              </option>
            </select>
            <span class="select-arrow">▾</span>
          </div>
          <span class="style-desc dim">{{ GAUGE_STYLES.find(s => s.id === gaugeStyle)?.desc }}</span>
        </div>
      </section>

      <!-- Bottom panel layout picker -->
      <section class="cfg-section">
        <div class="section-title">底部面板配置</div>

        <div class="layout-diagram">
          <!-- Gauge area indicator -->
          <div class="diagram-gauge" :class="{ 'is-on': showGauge }">
            {{ showGauge ? '▬  RPM / 速度儀表（開啟）' : '⊘  儀表關閉 — 可使用 4 個面板格' }}
          </div>

          <!-- Slot grid -->
          <div class="diagram-slots" :class="{ 'two-rows': !showGauge }">
            <div v-for="(slot, i) in visibleSlots" :key="i" class="diagram-cell">
              <div class="cell-index dim">格 {{ i + 1 }}</div>
              <div class="select-wrapper">
                <select
                  :value="slot ?? ''"
                  @change="updateSlot(i, ($event.target as HTMLSelectElement).value || null)"
                  class="style-select cell-select"
                >
                  <option value="">— 空白 —</option>
                  <option
                    v-for="p in PANEL_OPTIONS"
                    :key="p.id"
                    :value="p.id"
                    :disabled="visibleSlots.includes(p.id) && slot !== p.id"
                  >
                    {{ p.label }}
                  </option>
                </select>
                <span class="select-arrow">▾</span>
              </div>
              <div class="cell-sub dim">
                {{ PANEL_OPTIONS.find(p => p.id === slot)?.sub ?? '未選擇' }}
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Chart FPS -->
      <section class="cfg-section">
        <div class="section-title">圖表效能</div>
        <div class="fps-setting">
          <div class="fps-header">
            <span class="field-label">歷史曲線刷新率</span>
            <span class="fps-current dim">{{ chartFps }} Hz</span>
          </div>
          <div class="fps-pills">
            <button
              v-for="opt in FPS_OPTIONS"
              :key="opt.hz"
              class="fps-pill"
              :class="{ active: chartFps === opt.hz }"
              @click="chartFps = opt.hz"
            >
              {{ opt.hz }} Hz
              <span v-if="opt.label" class="fps-tag">{{ opt.label }}</span>
            </button>
          </div>
          <p class="hint dim">刷新率越高曲線越流暢，但 CPU 用量也越高</p>
        </div>
      </section>

      <!-- UDP config -->
      <section class="cfg-section">
        <div class="section-title">UDP 連線設定</div>
        <div class="section-desc dim">對應 Forza 遊戲中「資料輸出」的 IP 與埠號</div>
        <div class="udp-fields">
          <div class="field-group">
            <label class="field-label">監聽 IP</label>
            <input v-model="local.udpIp" class="field-input" placeholder="0.0.0.0" spellcheck="false" />
          </div>
          <div class="field-group field-group-port">
            <label class="field-label">埠號 Port</label>
            <input v-model="local.udpPort" class="field-input" placeholder="20066" spellcheck="false" />
          </div>
        </div>
        <button class="apply-btn" @click="applyUDP">套用 UDP 設定</button>
        <p class="hint dim">套用後會重啟 UDP 監聽，Forza 需設定輸出至相同埠號</p>
      </section>

      <!-- Guide link -->
      <button class="guide-link-btn" @click="emit('open-guide')">
        <span class="guide-link-icon">◎</span>
        <span class="guide-link-text">
          <span class="guide-link-title">面板說明</span>
          <span class="guide-link-sub dim">查看所有面板的數值解讀方式</span>
        </span>
        <span class="guide-link-arrow">→</span>
      </button>

    </div>
  </div>
</template>

<style scoped>
.settings-root {
  height: 100%;
  display: flex;
  justify-content: center;
  overflow-y: auto;
  padding: 8px 0;
}

.settings-content {
  width: 100%;
  max-width: 600px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.cfg-section {
  background: #0e1620;
  border: 1px solid #1a2535;
  border-radius: 8px;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.section-title {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 2px;
  color: #4e6b82;
  border-left: 2px solid #00dfa8;
  padding-left: 6px;
}

.section-desc { font-size: 11px; margin-top: -8px; }

/* ── Gauge toggle ── */
.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  background: #070a0e;
  border: 1px solid #151e29;
  border-radius: 6px;
  cursor: pointer;
  transition: border-color 0.2s;
}
.toggle-row:hover { border-color: #2a3f55; }

.toggle-info { display: flex; flex-direction: column; gap: 2px; }
.toggle-label-text { font-size: 13px; font-weight: 600; color: #c8dae8; }
.toggle-desc { font-size: 10px; font-family: 'Consolas', monospace; }

.toggle-switch {
  width: 40px;
  height: 22px;
  background: #1a2535;
  border: 1px solid #2d3f55;
  border-radius: 11px;
  position: relative;
  transition: all 0.2s;
  flex-shrink: 0;
}
.toggle-switch.on { background: rgba(0, 223, 168, 0.15); border-color: #00dfa866; }

.toggle-thumb {
  position: absolute;
  width: 16px;
  height: 16px;
  top: 2px;
  left: 2px;
  background: #4a6475;
  border-radius: 50%;
  transition: all 0.2s;
}
.toggle-switch.on .toggle-thumb { left: 20px; background: #00dfa8; box-shadow: 0 0 6px rgba(0, 223, 168, 0.5); }

/* ── Gauge style dropdown ── */
.gauge-style-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.select-wrapper {
  position: relative;
  flex: 1;
}

.style-select {
  width: 100%;
  background: #070a0e;
  border: 1px solid #1e2a35;
  border-radius: 6px;
  color: #c8dae8;
  font-family: 'Consolas', monospace;
  font-size: 13px;
  padding: 8px 32px 8px 12px;
  outline: none;
  appearance: none;
  cursor: pointer;
  transition: border-color 0.2s;
}
.style-select:focus { border-color: #00dfa866; }
.style-select:hover { border-color: #2a3f55; }

.select-arrow {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: #3a5268;
  font-size: 12px;
  pointer-events: none;
}

.style-desc {
  font-size: 10px;
  min-width: 160px;
  line-height: 1.4;
}

/* ── Layout diagram ── */
.layout-diagram {
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: #070a0e;
  border: 1px solid #151e29;
  border-radius: 8px;
  padding: 12px;
}

.diagram-gauge {
  padding: 8px 14px;
  border-radius: 6px;
  border: 1px solid #1a2535;
  background: #0a0d11;
  font-size: 11px;
  font-weight: 700;
  color: #3a5268;
  text-align: center;
  transition: all 0.25s;
  font-family: 'Consolas', monospace;
  letter-spacing: 0.5px;
}
.diagram-gauge.is-on {
  border-color: #00dfa833;
  color: #00dfa899;
  background: #00dfa808;
}

.diagram-slots {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.diagram-cell {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 10px 8px;
  background: #0a0d11;
  border: 1px solid #1a2535;
  border-radius: 6px;
}

.cell-index {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 1px;
}

.cell-select {
  font-size: 12px !important;
  padding: 6px 28px 6px 10px !important;
}

.cell-sub {
  font-size: 9px;
  font-family: 'Consolas', monospace;
  min-height: 11px;
}

/* ── Chart FPS ── */
.fps-setting {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.fps-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.fps-current {
  font-family: 'Consolas', monospace;
  font-size: 12px;
}

.fps-pills {
  display: flex;
  gap: 8px;
}

.fps-pill {
  flex: 1;
  background: #070a0e;
  border: 1px solid #1e2a35;
  border-radius: 6px;
  color: #5a7a90;
  font-family: 'Consolas', monospace;
  font-size: 12px;
  font-weight: 700;
  padding: 8px 4px;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}
.fps-pill:hover { border-color: #2a3f55; color: #8aa8be; }
.fps-pill.active {
  background: rgba(0, 223, 168, 0.08);
  border-color: #00dfa866;
  color: #00dfa8;
}

.fps-tag {
  font-size: 9px;
  font-weight: 400;
  opacity: 0.7;
  letter-spacing: 0.5px;
}

/* ── UDP fields ── */
.udp-fields { display: flex; gap: 12px; }

.field-group { display: flex; flex-direction: column; gap: 6px; flex: 1; }
.field-group-port { max-width: 140px; flex: 0 0 140px; }

.field-label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1px;
  color: #4a6475;
  text-transform: uppercase;
}

.field-input {
  background: #070a0e;
  border: 1px solid #1e2a35;
  border-radius: 6px;
  color: #c8dae8;
  font-family: 'Consolas', monospace;
  font-size: 14px;
  padding: 8px 12px;
  outline: none;
  transition: border-color 0.2s;
  width: 100%;
}
.field-input:focus { border-color: #00dfa866; }

.apply-btn {
  align-self: flex-start;
  background: #00dfa818;
  border: 1px solid #00dfa844;
  border-radius: 6px;
  color: #00dfa8;
  font-weight: 700;
  font-size: 12px;
  letter-spacing: 0.5px;
  padding: 8px 20px;
  cursor: pointer;
  transition: all 0.2s;
}
.apply-btn:hover { background: #00dfa828; border-color: #00dfa888; }

.hint { font-size: 10px; line-height: 1.5; margin-top: -6px; }

/* ── Guide link ── */
.guide-link-btn {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  background: #0e1620;
  border: 1px solid #1a2535;
  border-radius: 8px;
  padding: 14px 18px;
  cursor: pointer;
  text-align: left;
  transition: border-color 0.2s, background 0.2s;
}
.guide-link-btn:hover {
  border-color: #00dfa844;
  background: #00dfa808;
}

.guide-link-icon {
  font-size: 18px;
  color: #00dfa8;
  flex-shrink: 0;
}

.guide-link-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.guide-link-title {
  font-size: 13px;
  font-weight: 700;
  color: #c8dae8;
}

.guide-link-sub {
  font-size: 10px;
  letter-spacing: 0.5px;
}

.guide-link-arrow {
  font-size: 16px;
  color: #3a5268;
  flex-shrink: 0;
  transition: color 0.2s;
}
.guide-link-btn:hover .guide-link-arrow { color: #00dfa8; }
</style>
