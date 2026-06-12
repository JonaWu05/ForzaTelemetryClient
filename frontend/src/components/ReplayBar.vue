<script lang="ts" setup>
import { ref, onUnmounted } from 'vue'
import type { ReplayMode } from '../composables/useReplay'
import { t } from '../composables/useI18n'

const props = defineProps<{
  mode: ReplayMode
  playing: boolean
  head: number
  frameCount: number
  fileName: string
  playbackRate: number
  currentSeconds: number
  totalSeconds: number
  recDir: string
  carName: string
}>()

const emit = defineEmits<{
  'load':        [string]
  'toggle-play': []
  'seek':        [number]
  'set-rate':    [number]
  'set-mode':    [ReplayMode]
}>()

// ── 錄製狀態（本地）────────────────────────────────────────────
const isRecording = ref(false)
const recSeconds  = ref(0)
let _recTimer: ReturnType<typeof setInterval> | null = null

async function startRec() {
  const go = (window as any).go
  if (!go?.main?.App) return
  try {
    await go.main.App.StartRecording(props.recDir, props.carName)
    isRecording.value = true
    recSeconds.value  = 0
    _recTimer = setInterval(() => recSeconds.value++, 1000)
  } catch { /* user cancelled dialog */ }
}

async function stopRec() {
  const go = (window as any).go
  if (!go?.main?.App) return
  await go.main.App.StopRecording()
  isRecording.value = false
  if (_recTimer) { clearInterval(_recTimer); _recTimer = null }
}

onUnmounted(() => { if (_recTimer) clearInterval(_recTimer) })

// ── 工具函式 ─────────────────────────────────────────────────
function fmtTime(s: number) {
  const m   = Math.floor(s / 60)
  const sec = s % 60
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

function onScrub(e: Event) {
  emit('seek', Number((e.target as HTMLInputElement).value))
}

const RATES = [0.5, 1, 2, 4]
</script>

<template>
  <div class="replay-bar" :class="{ recording: isRecording, 'replay-mode': mode === 'replay' }">

    <!-- ── LIVE 模式 ─────────────────────────────────────────── -->
    <template v-if="mode === 'live'">
      <div class="bar-left">
        <button v-if="!isRecording" class="rec-btn" @click="startRec">
          <span class="rec-dot">●</span> REC
        </button>
        <template v-else>
          <span class="rec-live">
            <span class="rec-dot pulse">●</span> {{ fmtTime(recSeconds) }}
          </span>
          <button class="stop-btn" @click="stopRec">■ STOP</button>
        </template>
      </div>
      <div class="bar-right">
        <button class="mode-btn" @click="emit('set-mode', 'replay')">REPLAY ⏵</button>
      </div>
    </template>

    <!-- ── REPLAY 模式 ────────────────────────────────────────── -->
    <template v-else>
      <button class="mode-btn live-btn" @click="emit('set-mode', 'live')">← LIVE</button>

      <!-- 無檔案 -->
      <template v-if="!frameCount">
        <button class="load-btn" @click="emit('load', props.recDir)">📂 {{ t('replay.load') }}</button>
      </template>

      <!-- 已載入 -->
      <template v-else>
        <div class="pb-controls">
          <button class="pb-btn" :title="t('replay.toStart')" @click="emit('seek', 0)">◀◀</button>
          <button class="pb-btn play-btn" @click="emit('toggle-play')">{{ playing ? '⏸' : '▶' }}</button>
          <button class="pb-btn" :title="t('replay.toEnd')" @click="emit('seek', frameCount - 1)">▶▶</button>
        </div>

        <span class="file-name dim">{{ fileName }}</span>

        <div class="scrubber-wrap">
          <input type="range" class="scrubber"
            min="0" :max="frameCount - 1" :value="head"
            @input="onScrub" />
        </div>

        <span class="time-display mono">
          {{ fmtTime(currentSeconds) }}<span class="dim">/{{ fmtTime(totalSeconds) }}</span>
        </span>

        <div class="rate-btns">
          <button v-for="r in RATES" :key="r"
            :class="['rate-btn', { active: playbackRate === r }]"
            @click="emit('set-rate', r)">
            {{ r }}×
          </button>
        </div>

        <button class="load-icon-btn dim" :title="t('replay.loadOther')" @click="emit('load', props.recDir)">📂</button>
      </template>
    </template>

  </div>
</template>

<style scoped>
.replay-bar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  background: #080c12;
  border: 1px solid var(--c-border);
  border-radius: 8px;
  padding: 0 14px;
  height: 38px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.5px;
  transition: border-color 0.2s;
}

.replay-bar.recording {
  border-color: rgba(var(--c-danger-rgb), 0.27);
}

.replay-bar.replay-mode {
  border-color: rgba(var(--c-accent-rgb), 0.27);
}

/* ── 左右佈局（live 模式）──────────────────── */
.bar-left  { display: flex; align-items: center; gap: 8px; }
.bar-right { margin-left: auto; }

/* ── REC 按鈕 ──────────────────────────────── */
.rec-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  border: 1px solid #1e2d3d;
  border-radius: 4px;
  color: var(--c-dim);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.5px;
  padding: 3px 10px;
  cursor: pointer;
  transition: all 0.2s;
}
.rec-btn:hover { border-color: rgba(var(--c-danger-rgb), 0.4); color: var(--c-danger); }
.rec-btn:hover .rec-dot { color: var(--c-danger); }

.rec-dot { color: var(--c-danger); font-size: 9px; }

@keyframes blink { 0%,100%{opacity:1} 50%{opacity:0.2} }
.pulse { animation: blink 1s ease-in-out infinite; }

.rec-live {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--c-danger);
  font-family: 'Consolas', monospace;
  font-size: 12px;
}

.stop-btn {
  background: transparent;
  border: 1px solid rgba(var(--c-danger-rgb), 0.27);
  border-radius: 4px;
  color: var(--c-danger);
  font-size: 10px;
  font-weight: 700;
  padding: 3px 10px;
  cursor: pointer;
  transition: all 0.2s;
}
.stop-btn:hover { background: rgba(var(--c-danger-rgb), 0.09); }

/* ── 模式切換按鈕 ────────────────────────────── */
.mode-btn {
  background: transparent;
  border: 1px solid #1e2d3d;
  border-radius: 4px;
  color: var(--c-dim);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.5px;
  padding: 3px 10px;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: all 0.2s;
}
.mode-btn:hover { border-color: rgba(var(--c-accent-rgb), 0.27); color: var(--c-accent); }

.live-btn { color: rgba(var(--c-accent-rgb), 0.67); border-color: rgba(var(--c-accent-rgb), 0.2); }
.live-btn:hover { color: var(--c-accent); border-color: rgba(var(--c-accent-rgb), 0.4); }

/* ── 載入按鈕 ────────────────────────────────── */
.load-btn {
  background: transparent;
  border: 1px dashed #1e2d3d;
  border-radius: 4px;
  color: var(--c-dim);
  font-size: 11px;
  font-weight: 700;
  padding: 3px 14px;
  cursor: pointer;
  transition: all 0.2s;
}
.load-btn:hover { border-color: rgba(var(--c-accent-rgb), 0.27); color: var(--c-text-primary); }

.load-icon-btn {
  background: transparent;
  border: none;
  cursor: pointer;
  font-size: 13px;
  padding: 2px 4px;
  flex-shrink: 0;
  opacity: 0.5;
  transition: opacity 0.2s;
}
.load-icon-btn:hover { opacity: 1; }

/* ── 播放控制 ─────────────────────────────────── */
.pb-controls {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.pb-btn {
  background: transparent;
  border: none;
  color: var(--c-text-muted);
  font-size: 11px;
  font-weight: 700;
  padding: 3px 6px;
  cursor: pointer;
  border-radius: 3px;
  transition: color 0.15s;
}
.pb-btn:hover { color: var(--c-text-primary); }
.play-btn { font-size: 13px; color: rgba(var(--c-accent-rgb), 0.67); }
.play-btn:hover { color: var(--c-accent); }

/* ── 檔名 ─────────────────────────────────────── */
.file-name {
  font-size: 10px;
  font-family: 'Consolas', monospace;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex-shrink: 1;
}

/* ── 進度條 ───────────────────────────────────── */
.scrubber-wrap {
  flex: 1;
  min-width: 60px;
  display: flex;
  align-items: center;
}

.scrubber {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 3px;
  border-radius: 2px;
  background: var(--c-border);
  outline: none;
  cursor: pointer;
}
.scrubber::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--c-accent);
  cursor: pointer;
  box-shadow: 0 0 4px rgba(var(--c-accent-rgb), 0.4);
}

/* ── 時間顯示 ─────────────────────────────────── */
.time-display {
  font-size: 11px;
  color: var(--c-text-primary);
  white-space: nowrap;
  flex-shrink: 0;
}

/* ── 速度按鈕 ─────────────────────────────────── */
.rate-btns {
  display: flex;
  gap: 2px;
  flex-shrink: 0;
}

.rate-btn {
  background: transparent;
  border: 1px solid var(--c-border);
  border-radius: 3px;
  color: var(--c-dim);
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  cursor: pointer;
  transition: all 0.15s;
}
.rate-btn:hover { color: var(--c-text-primary); border-color: var(--c-border-strong); }
.rate-btn.active { color: var(--c-accent); border-color: rgba(var(--c-accent-rgb), 0.27); background: rgba(var(--c-accent-rgb), 0.04); }
</style>
