// 賽道鎖定設定檔的本機持久化（localStorage，跨次保留）。
// v1 先用 localStorage；之後要落地成檔案再換 Go 後端即可，介面不變。
import { ref, computed } from 'vue'
import type { TrackProfile } from './useAnalysis'
import { OFFICIAL_TRACKS } from '../../data/officialTracks'

const KEY = 'forza-track-profiles'

function read(): TrackProfile[] {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as TrackProfile[]) : []
  } catch {
    return []
  }
}
function write(list: TrackProfile[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)) } catch { /* 容量滿/無痕模式時忽略 */ }
}

// 使用者自存的設定檔清單（localStorage）
export const trackProfiles = ref<TrackProfile[]>(read())

// 內建官方設定檔（唯讀，不能刪/覆蓋）
export const officialProfiles = OFFICIAL_TRACKS
export function isOfficial(name: string): boolean {
  return OFFICIAL_TRACKS.some((p) => p.name === name)
}
// 下拉用：官方 + 使用者
export const allProfiles = computed<TrackProfile[]>(() => [...OFFICIAL_TRACKS, ...trackProfiles.value])

// 新增或覆蓋（同名視為更新）
export function saveProfile(p: TrackProfile) {
  const list = trackProfiles.value.slice()
  const idx = list.findIndex((x) => x.name === p.name)
  if (idx >= 0) list[idx] = p
  else list.push(p)
  trackProfiles.value = list
  write(list)
}

export function deleteProfile(name: string) {
  trackProfiles.value = trackProfiles.value.filter((x) => x.name !== name)
  write(trackProfiles.value)
}
