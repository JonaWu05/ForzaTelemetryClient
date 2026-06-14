// 賽道設定檔來源：
//  - 內建(officialProfiles)：烤進 bundle、唯讀、隨版本走
//  - 玩家自製(trackProfiles)：放在 appdata 的 tracks/ 資料夾，由 Go 後端讀寫
//    → 可分享(複製 json)、可把 docs/tools 腳本產生的賽道直接丟進資料夾
import { ref, computed } from 'vue'
import type { TrackProfile } from './useAnalysis'
import { OFFICIAL_TRACKS } from '../../data/officialTracks'

function goApp(): any {
  return (window as any).go?.main?.App ?? null
}

// 玩家自製設定檔(從 tracks/ 資料夾載入)
export const trackProfiles = ref<TrackProfile[]>([])

// 從資料夾重新載入(啟動、開下拉前、存/刪後都會叫)
export async function loadTrackProfiles() {
  const app = goApp()
  if (!app?.ListTrackProfiles) return
  try {
    const raw: string[] = await app.ListTrackProfiles()
    const list: TrackProfile[] = []
    for (const s of raw) {
      try { list.push(JSON.parse(s) as TrackProfile) } catch { /* 跳過壞檔 */ }
    }
    trackProfiles.value = list
  } catch { /* 後端不在(瀏覽器 dev)就維持空 */ }
}
loadTrackProfiles()

export async function saveProfile(p: TrackProfile) {
  // 先樂觀更新清單(畫面立即反映)，再寫檔
  trackProfiles.value = [...trackProfiles.value.filter((x) => x.name !== p.name), p]
  const app = goApp()
  if (app?.SaveTrackProfile) {
    try { await app.SaveTrackProfile(p.name, JSON.stringify(p)) } catch { /* ignore */ }
  }
}

export async function deleteProfile(name: string) {
  trackProfiles.value = trackProfiles.value.filter((x) => x.name !== name)
  const app = goApp()
  if (app?.DeleteTrackProfile) {
    try { await app.DeleteTrackProfile(name) } catch { /* ignore */ }
  }
}

export async function openTracksFolder() {
  const app = goApp()
  if (app?.OpenTracksFolder) { try { await app.OpenTracksFolder() } catch { /* ignore */ } }
}

// 內建設定檔(唯讀，不能刪/覆蓋)
export const officialProfiles = OFFICIAL_TRACKS
export function isOfficial(name: string): boolean {
  return OFFICIAL_TRACKS.some((p) => p.name === name)
}
// 下拉用：內建 + 玩家自製
export const allProfiles = computed<TrackProfile[]>(() => [...OFFICIAL_TRACKS, ...trackProfiles.value])
