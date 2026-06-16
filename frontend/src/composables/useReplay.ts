import { ref, computed } from 'vue'
import type { Telemetry } from '../types/telemetry'
import { getVehicleName } from '../data/carOrdinals'

export type ReplayMode = 'live' | 'replay'

export function useReplay() {
  const mode        = ref<ReplayMode>('live')
  const frames      = ref<Telemetry[]>([])
  const head        = ref(0)
  const playing     = ref(false)
  const playbackRate = ref(1)
  const fileName    = ref('')

  let _timer: ReturnType<typeof setInterval> | null = null
  let _wallAnchor = 0   // 上次錨定時的 performance.now()（牆鐘 ms）
  let _dataAnchor = 0   // 上次錨定時 frames[head] 的 TimestampMS（資料時刻 ms）

  const currentFrame = computed<Telemetry | null>(() =>
    frames.value.length ? frames.value[head.value] : null
  )

  const totalSeconds = computed(() => {
    if (frames.value.length < 2) return 0
    return Math.floor(
      (frames.value[frames.value.length - 1].TimestampMS - frames.value[0].TimestampMS) / 1000
    )
  })

  const currentSeconds = computed(() => {
    if (frames.value.length < 2 || head.value === 0) return 0
    return Math.floor(
      (frames.value[head.value].TimestampMS - frames.value[0].TimestampMS) / 1000
    )
  })

  async function loadFile(recDir = '') {
    const go = (window as any).go
    if (!go?.main?.App) return
    const path: string = await go.main.App.OpenRecordingDialog(recDir)
    if (!path) return
    const rawFrames: any[] = await go.main.App.LoadRecording(path)
    if (!rawFrames?.length) return

    // rawFrames 是 Go 經 Wails 橋傳來、由 JS 獨佔的新物件，可直接就地補欄位，
    // 不必再 spread 複製一份（長錄製時可省掉與 rawFrames 等量的記憶體）。
    let cachedOrdinal = -1, cachedName = ''
    for (const f of rawFrames) {
      if (f.CarOrdinal !== cachedOrdinal) {
        cachedOrdinal = f.CarOrdinal
        cachedName = getVehicleName(f.CarOrdinal)
      }
      f.VehicleName = cachedName
    }
    frames.value = rawFrames as Telemetry[]
    head.value = 0
    fileName.value = path.split(/[\\/]/).pop() ?? path
    mode.value = 'replay'
  }

  // 用「資料時刻(TimestampMS)」驅動播放，而非固定步距：與錄製取樣率(30/60Hz)脫鉤，
  // 1× 永遠等於真實速度。錨點 =(牆鐘, 該幀資料時刻)，每 tick 依牆鐘經過×倍率推進到對應幀。
  function _anchor() {
    _wallAnchor = performance.now()
    _dataAnchor = frames.value[head.value]?.TimestampMS ?? 0
  }

  function _tick() {
    const fr = frames.value
    const n = fr.length
    if (n < 2) { pause(); return }
    const target = _dataAnchor + (performance.now() - _wallAnchor) * playbackRate.value
    let h = head.value
    while (h < n - 1) {
      const dt = fr[h + 1].TimestampMS - fr[h].TimestampMS
      // 時刻回跳或巨大跳躍(跨 race session / reset)→ 前進一幀並重新錨定，避免卡住或暴衝
      if (dt < 0 || dt > 1000) { head.value = h + 1; _anchor(); return }
      if (fr[h + 1].TimestampMS <= target) h++
      else break
    }
    if (h !== head.value) head.value = h
    if (h >= n - 1) pause()
  }

  function _startTimer() {
    if (_timer) clearInterval(_timer)
    _anchor()
    _timer = setInterval(_tick, 16)   // ~60Hz 推進 head；實際前進幾幀由資料時刻決定
  }

  function play() {
    if (!frames.value.length) return
    if (head.value >= frames.value.length - 1) head.value = 0
    playing.value = true
    _startTimer()
  }

  function pause() {
    playing.value = false
    if (_timer) { clearInterval(_timer); _timer = null }
  }

  function togglePlay() {
    playing.value ? pause() : play()
  }

  function seek(index: number) {
    head.value = Math.max(0, Math.min(index, frames.value.length - 1))
    if (playing.value) _anchor()   // 拖動後重新錨定，避免下個 tick 依舊錨點暴跳
  }

  function setRate(r: number) {
    playbackRate.value = r
    if (playing.value) _anchor()   // 從當前位置以新倍率重新起算（tick 間隔固定，免重啟 timer）
  }

  function setMode(m: ReplayMode) {
    if (m === 'live') pause()
    mode.value = m
  }

  return {
    mode, frames, head, playing, playbackRate, fileName,
    currentFrame, totalSeconds, currentSeconds,
    loadFile, togglePlay, seek, setRate, setMode,
  }
}
