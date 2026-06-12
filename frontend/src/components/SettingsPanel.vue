//設定頁面，包含 UDP 連線設定、面板顯示選項等

<script lang="ts" setup>
import { reactive, ref, watch, computed, onMounted } from 'vue'
import { t } from '../composables/useI18n'

export interface HudSettings {
  udpIp: string
  udpPort: string
  showGauge: boolean
  gaugeStyle: string
  bottomPanels: (string | null)[]
  recDir: string
  disableGpu: boolean
  language: string
}

const props = defineProps<{ settings: HudSettings }>()
const emit = defineEmits<{
  'update:showGauge':    [boolean]
  'update:gaugeStyle':   [string]
  'update:bottomPanels': [(string | null)[]]
  'update:recDir':       [string]
  'update:disableGpu':   [boolean]
  'update:language':     [string]
  'apply-udp':           [{ ip: string; port: string }]
  'open-guide':          []
}>()

const local = reactive({
  udpIp:  props.settings.udpIp,
  udpPort: props.settings.udpPort,
})

const showGauge  = ref(props.settings.showGauge)
const gaugeStyle = ref(props.settings.gaugeStyle ?? 'linear')

const language = ref(props.settings.language ?? 'zh-TW')
watch(language, (v) => emit('update:language', v))

// 語言名稱以各自母語顯示，不隨介面語言翻譯
const LANGUAGES = [
  { id: 'zh-TW', label: '繁體中文' },
  { id: 'en',    label: 'English' },
]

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

const GAUGE_STYLES = computed(() => [
  { id: 'linear',   label: t('gaugeStyle.linear.label'),   desc: t('gaugeStyle.linear.desc') },
  { id: 'analog',   label: t('gaugeStyle.analog.label'),   desc: t('gaugeStyle.analog.desc') },
  { id: 'minimal',  label: t('gaugeStyle.minimal.label'),  desc: t('gaugeStyle.minimal.desc') },
  { id: 'f1lights', label: t('gaugeStyle.f1lights.label'), desc: t('gaugeStyle.f1lights.desc') },
])

const PANEL_OPTIONS = computed(() => [
  { id: 'inputs',    label: t('panel.inputs'),    sub: 'Throttle / Brake / Steer' },
  { id: 'engine',    label: t('panel.engine'),    sub: 'Power / Torque / Boost'   },
  { id: 'lap',       label: t('panel.lap'),       sub: 'Lap Times / Position'     },
  { id: 'tire',      label: t('panel.tire'),      sub: 'Temp / Suspension'        },
  { id: 'map',       label: t('panel.map'),       sub: 'GPS Track Map'            },
  { id: 'gforce',    label: t('panel.gforce'),    sub: 'G-Force Meter'            },
  { id: 'dynamics',  label: t('panel.dynamics'),  sub: 'Attitude + Suspension'    },
  { id: 'balance',   label: t('panel.balance'),   sub: 'Oversteer / Understeer'   },
  { id: 'minigauge', label: t('panel.minigauge'), sub: 'Mini RPM Gauge'           },
  { id: 'trace',     label: t('panel.trace'),     sub: 'Speed / Thr / Brk / HP' },
])

const recDir    = ref(props.settings.recDir ?? '')
const defaultRecDir = ref('')
const appVersion = ref('')

onMounted(async () => {
  const go = (window as any).go
  if (go?.main?.App?.GetDefaultRecDir) {
    defaultRecDir.value = await go.main.App.GetDefaultRecDir()
  }
  if (go?.main?.App?.GetVersion) {
    appVersion.value = await go.main.App.GetVersion()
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

      <!-- Language -->
      <section class="cfg-section">
        <div class="section-title">{{ t('settings.sectionLang') }}</div>
        <div class="gauge-style-row">
          <label class="field-label">{{ t('settings.langLabel') }}</label>
          <div class="select-wrapper">
            <select v-model="language" class="style-select">
              <option v-for="l in LANGUAGES" :key="l.id" :value="l.id">{{ l.label }}</option>
            </select>
            <span class="select-arrow">▾</span>
          </div>
        </div>
      </section>

      <!-- Gauge toggle + style -->
      <section class="cfg-section">
        <div class="section-title">{{ t('settings.sectionTop') }}</div>
        <label class="toggle-row">
          <div class="toggle-info">
            <span class="toggle-label-text">{{ t('settings.gaugeToggle') }}</span>
            <span class="toggle-desc dim">GaugePanel</span>
          </div>
          <div class="toggle-switch" :class="{ on: showGauge }" @click="showGauge = !showGauge">
            <div class="toggle-thumb"></div>
          </div>
        </label>

        <div class="gauge-style-row">
          <label class="field-label">{{ t('settings.gaugeStyle') }}</label>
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
        <div class="section-title">{{ t('settings.sectionPerf') }}</div>
        <label class="toggle-row">
          <div class="toggle-info">
            <span class="toggle-label-text">{{ t('settings.hwAccel') }}</span>
            <span class="toggle-desc dim">{{ hwAccel ? t('settings.hwAccelOn') : t('settings.hwAccelOff') }}</span>
          </div>
          <div class="toggle-switch" :class="{ on: hwAccel }" @click="hwAccel = !hwAccel">
            <div class="toggle-thumb"></div>
          </div>
        </label>
        <p class="hint dim" v-html="t('settings.hwAccelHint')"></p>
      </section>

      <!-- Bottom panel layout picker -->
      <section class="cfg-section">
        <div class="section-title">{{ t('settings.sectionLayout') }}</div>

        <div class="layout-diagram">
          <!-- Gauge area indicator -->
          <div class="diagram-gauge" :class="{ 'is-on': showGauge }">
            {{ showGauge ? t('settings.gaugeOn') : t('settings.gaugeOff') }}
          </div>

          <!-- Slot grid -->
          <div class="diagram-slots" :class="{ 'two-rows': !showGauge }">
            <div v-for="(slot, i) in visibleSlots" :key="i" class="diagram-cell">
              <div class="cell-index dim">{{ t('settings.slot', { n: i + 1 }) }}</div>
              <div class="select-wrapper">
                <select
                  :value="slot ?? ''"
                  @change="updateSlot(i, ($event.target as HTMLSelectElement).value || null)"
                  class="style-select cell-select"
                >
                  <option value="">{{ t('settings.empty') }}</option>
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
                {{ PANEL_OPTIONS.find(p => p.id === slot)?.sub ?? t('settings.notSelected') }}
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Recording dir -->
      <section class="cfg-section">
        <div class="section-title">{{ t('settings.sectionRec') }}</div>
        <div class="section-desc dim">{{ t('settings.recDirDesc') }}</div>
        <div class="rec-dir-row">
          <div class="rec-dir-display" :title="recDir || defaultRecDir">
            <span class="rec-dir-path mono">{{ recDir || defaultRecDir || t('settings.loading') }}</span>
            <span v-if="!recDir" class="rec-dir-badge dim">{{ t('settings.default') }}</span>
          </div>
          <div class="rec-dir-actions">
            <button class="apply-btn" @click="browseRecDir">{{ t('settings.browse') }}</button>
            <button v-if="recDir" class="reset-dir-btn dim" @click="resetRecDir" :title="t('settings.resetDir')">✕</button>
          </div>
        </div>
      </section>

      <!-- UDP config -->
      <section class="cfg-section">
        <div class="section-title">{{ t('settings.sectionUdp') }}</div>
        <div class="section-desc dim">{{ t('settings.udpDesc') }}</div>
        <div class="udp-fields">
          <div class="field-group">
            <label class="field-label">{{ t('settings.listenIp') }}</label>
            <input v-model="local.udpIp" class="field-input" placeholder="0.0.0.0" spellcheck="false" />
          </div>
          <div class="field-group field-group-port">
            <label class="field-label">{{ t('settings.port') }}</label>
            <input v-model="local.udpPort" class="field-input" placeholder="20066" spellcheck="false" />
          </div>
        </div>
        <button class="apply-btn" @click="applyUDP">{{ t('settings.applyUdp') }}</button>
        <p class="hint dim">{{ t('settings.udpHint') }}</p>
      </section>

      <!-- Guide link -->
      <button class="guide-link-btn" @click="emit('open-guide')">
        <span class="guide-link-icon">◎</span>
        <span class="guide-link-text">
          <span class="guide-link-title">{{ t('settings.guideTitle') }}</span>
          <span class="guide-link-sub dim">{{ t('settings.guideSub') }}</span>
        </span>
        <span class="guide-link-arrow">→</span>
      </button>

      <div v-if="appVersion" class="version-line dim mono">ForzaTelemetryClient v{{ appVersion }}</div>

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
  background: var(--c-bg-panel);
  border: 1px solid var(--c-border);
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
  color: var(--c-title);
  border-left: 2px solid var(--c-accent);
  padding-left: 6px;
}

.section-desc { font-size: 11px; margin-top: -8px; }

/* ── Gauge toggle ── */
.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  background: var(--c-bg-deep);
  border: 1px solid #151e29;
  border-radius: 6px;
  cursor: pointer;
  transition: border-color 0.2s;
}
.toggle-row:hover { border-color: var(--c-border-strong); }

.toggle-info { display: flex; flex-direction: column; gap: 2px; }
.toggle-label-text { font-size: 13px; font-weight: 600; color: var(--c-text-primary); }
.toggle-desc { font-size: 10px; font-family: 'Consolas', monospace; }

.toggle-switch {
  width: 40px;
  height: 22px;
  background: var(--c-border);
  border: 1px solid var(--c-border-strong);
  border-radius: 11px;
  position: relative;
  transition: all 0.2s;
  flex-shrink: 0;
}
.toggle-switch.on { background: rgba(var(--c-accent-rgb), 0.15); border-color: rgba(var(--c-accent-rgb), 0.4); }

.toggle-thumb {
  position: absolute;
  width: 16px;
  height: 16px;
  top: 2px;
  left: 2px;
  background: var(--c-dim);
  border-radius: 50%;
  transition: all 0.2s;
}
.toggle-switch.on .toggle-thumb { left: 20px; background: var(--c-accent); box-shadow: 0 0 6px rgba(var(--c-accent-rgb), 0.5); }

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
  background: var(--c-bg-deep);
  border: 1px solid var(--c-border-light);
  border-radius: 6px;
  color: var(--c-text-primary);
  font-family: 'Consolas', monospace;
  font-size: 13px;
  padding: 8px 32px 8px 12px;
  outline: none;
  appearance: none;
  cursor: pointer;
  transition: border-color 0.2s;
}
.style-select:focus { border-color: rgba(var(--c-accent-rgb), 0.4); }
.style-select:hover { border-color: var(--c-border-strong); }

.select-arrow {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--c-faint);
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
  background: var(--c-bg-deep);
  border: 1px solid #151e29;
  border-radius: 8px;
  padding: 12px;
}

.diagram-gauge {
  padding: 8px 14px;
  border-radius: 6px;
  border: 1px solid var(--c-border);
  background: var(--c-bg-app);
  font-size: 11px;
  font-weight: 700;
  color: var(--c-faint);
  text-align: center;
  transition: all 0.25s;
  font-family: 'Consolas', monospace;
  letter-spacing: 0.5px;
}
.diagram-gauge.is-on {
  border-color: rgba(var(--c-accent-rgb), 0.2);
  color: rgba(var(--c-accent-rgb), 0.6);
  background: rgba(var(--c-accent-rgb), 0.03);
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
  background: var(--c-bg-app);
  border: 1px solid var(--c-border);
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
  color: var(--c-dim);
  text-transform: uppercase;
}

.field-input {
  background: var(--c-bg-deep);
  border: 1px solid var(--c-border-light);
  border-radius: 6px;
  color: var(--c-text-primary);
  font-family: 'Consolas', monospace;
  font-size: 14px;
  padding: 8px 12px;
  outline: none;
  transition: border-color 0.2s;
  width: 100%;
}
.field-input:focus { border-color: rgba(var(--c-accent-rgb), 0.4); }

.apply-btn {
  align-self: flex-start;
  background: rgba(var(--c-accent-rgb), 0.09);
  border: 1px solid rgba(var(--c-accent-rgb), 0.27);
  border-radius: 6px;
  color: var(--c-accent);
  font-weight: 700;
  font-size: 12px;
  letter-spacing: 0.5px;
  padding: 8px 20px;
  cursor: pointer;
  transition: all 0.2s;
}
.apply-btn:hover { background: rgba(var(--c-accent-rgb), 0.16); border-color: rgba(var(--c-accent-rgb), 0.53); }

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
  background: var(--c-bg-deep);
  border: 1px solid var(--c-border-light);
  border-radius: 6px;
  padding: 8px 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  overflow: hidden;
}

.rec-dir-path {
  font-size: 11px;
  color: var(--c-text-primary);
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
  border: 1px solid var(--c-border-light);
  border-radius: 4px;
  font-size: 11px;
  padding: 6px 8px;
  cursor: pointer;
  transition: all 0.2s;
  line-height: 1;
}
.reset-dir-btn:hover { border-color: rgba(var(--c-danger-rgb), 0.27); color: var(--c-danger); }

/* ── Guide link ── */
.guide-link-btn {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  background: var(--c-bg-panel);
  border: 1px solid var(--c-border);
  border-radius: 8px;
  padding: 14px 18px;
  cursor: pointer;
  text-align: left;
  transition: border-color 0.2s, background 0.2s;
}
.guide-link-btn:hover {
  border-color: rgba(var(--c-accent-rgb), 0.27);
  background: rgba(var(--c-accent-rgb), 0.03);
}

.guide-link-icon {
  font-size: 18px;
  color: var(--c-accent);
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
  color: var(--c-text-primary);
}

.guide-link-sub {
  font-size: 10px;
  letter-spacing: 0.5px;
}

.guide-link-arrow {
  font-size: 16px;
  color: var(--c-faint);
  flex-shrink: 0;
  transition: color 0.2s;
}
.guide-link-btn:hover .guide-link-arrow { color: var(--c-accent); }

.version-line {
  text-align: center;
  font-size: 10px;
  letter-spacing: 0.5px;
  padding: 2px 0 6px;
}
</style>
