//設定頁面，包含 UDP 連線設定、面板顯示選項等

<script lang="ts" setup>
import { reactive, ref, watch, computed, onMounted } from 'vue'

export interface HudSettings {
  udpIp: string
  udpPort: string
  showGauge: boolean
  gaugeStyle: string
  bottomPanels: (string | null)[]
  recDir: string
  disableGpu: boolean
}

const props = defineProps<{ settings: HudSettings }>()
const emit = defineEmits<{
  'update:showGauge':    [boolean]
  'update:gaugeStyle':   [string]
  'update:bottomPanels': [(string | null)[]]
  'update:recDir':       [string]
  'update:disableGpu':   [boolean]
  'apply-udp':           [{ ip: string; port: string }]
  'open-guide':          []
}>()

const local = reactive({
  udpIp:  props.settings.udpIp,
  udpPort: props.settings.udpPort,
})

const showGauge  = ref(props.settings.showGauge)
const gaugeStyle = ref(props.settings.gaugeStyle ?? 'linear')

// Hardware acceleration: UI shows the positive ("GPU 硬體加速 開啟"),
// stored as the inverse `disableGpu`. Takes effect only after an app restart.
const hwAccel = computed({
  get: () => !(props.settings.disableGpu ?? true),
  set: (v) => emit('update:disableGpu', !v),
})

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

const PANEL_OPTIONS = [
  { id: 'inputs',    label: '輸入',     sub: 'Throttle / Brake / Steer' },
  { id: 'engine',    label: '引擎',     sub: 'Power / Torque / Boost'   },
  { id: 'lap',       label: '圈速',     sub: 'Lap Times / Position'     },
  { id: 'tire',      label: '輪胎',     sub: 'Temp / Suspension'        },
  { id: 'map',       label: '地圖',     sub: 'GPS Track Map'            },
  { id: 'gforce',    label: 'G 值',     sub: 'G-Force Meter'            },
  { id: 'dynamics',  label: '車身動態', sub: 'Attitude + Suspension'    },
  { id: 'balance',   label: '操控平衡', sub: 'Oversteer / Understeer'   },
  { id: 'minigauge', label: '小儀表',   sub: 'Mini RPM Gauge'           },
  { id: 'trace',     label: '煞車痕跡', sub: 'Speed / Throttle / Brake' },
]

const recDir    = ref(props.settings.recDir ?? '')
const defaultRecDir = ref('')

onMounted(async () => {
  const go = (window as any).go
  if (go?.main?.App?.GetDefaultRecDir) {
    defaultRecDir.value = await go.main.App.GetDefaultRecDir()
  }
})

async function browseRecDir() {
  const go = (window as any).go
  if (!go?.main?.App?.OpenFolderDialog) return
  const chosen: string = await go.main.App.OpenFolderDialog(recDir.value || defaultRecDir.value)
  if (chosen) {
    recDir.value = chosen
    emit('update:recDir', chosen)
  }
}

function resetRecDir() {
  recDir.value = ''
  emit('update:recDir', '')
}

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

      <!-- Performance -->
      <section class="cfg-section">
        <div class="section-title">效能</div>
        <label class="toggle-row">
          <div class="toggle-info">
            <span class="toggle-label-text">GPU 硬體加速</span>
            <span class="toggle-desc dim">{{ hwAccel ? '由 GPU 渲染介面（省 CPU，但與遊戲搶 GPU）' : '軟體渲染（不碰 GPU，改用 CPU）' }}</span>
          </div>
          <div class="toggle-switch" :class="{ on: hwAccel }" @click="hwAccel = !hwAccel">
            <div class="toggle-thumb"></div>
          </div>
        </label>
        <p class="hint dim">遊戲掉幀時可兩種都試：GPU 已被遊戲吃滿 → 建議「關閉」走軟體渲染；GPU 有餘裕但 CPU 吃緊 → 改「開啟」。變更後需<strong>重新啟動程式</strong>才生效。</p>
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

      <!-- Recording dir -->
      <section class="cfg-section">
        <div class="section-title">錄製設定</div>
        <div class="section-desc dim">儲存對話框預設開啟的資料夾</div>
        <div class="rec-dir-row">
          <div class="rec-dir-display" :title="recDir || defaultRecDir">
            <span class="rec-dir-path mono">{{ recDir || defaultRecDir || '載入中…' }}</span>
            <span v-if="!recDir" class="rec-dir-badge dim">預設</span>
          </div>
          <div class="rec-dir-actions">
            <button class="apply-btn" @click="browseRecDir">瀏覽…</button>
            <button v-if="recDir" class="reset-dir-btn dim" @click="resetRecDir" title="還原預設路徑">✕</button>
          </div>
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

/* ── Recording dir ── */
.rec-dir-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.rec-dir-display {
  flex: 1;
  min-width: 0;
  background: #070a0e;
  border: 1px solid #1e2a35;
  border-radius: 6px;
  padding: 8px 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  overflow: hidden;
}

.rec-dir-path {
  font-size: 11px;
  color: #c8dae8;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.rec-dir-badge {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.5px;
  flex-shrink: 0;
}

.rec-dir-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.reset-dir-btn {
  background: transparent;
  border: 1px solid #1e2a35;
  border-radius: 4px;
  font-size: 11px;
  padding: 6px 8px;
  cursor: pointer;
  transition: all 0.2s;
  line-height: 1;
}
.reset-dir-btn:hover { border-color: #ff475744; color: #ff4757; }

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
