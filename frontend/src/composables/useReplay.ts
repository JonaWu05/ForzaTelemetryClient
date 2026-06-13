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

  function _startTimer() {
    if (_timer) clearInterval(_timer)
    _timer = setInterval(() => {
      if (head.value >= frames.value.length - 1) {
        pause()
        return
      }
      head.value++
    }, 33 / playbackRate.value)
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
  }

  function setRate(r: number) {
    const wasPlaying = playing.value
    if (wasPlaying) pause()
    playbackRate.value = r
    if (wasPlaying) play()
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
