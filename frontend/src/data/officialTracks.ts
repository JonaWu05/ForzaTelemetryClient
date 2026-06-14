// 內建賽道設定檔（唯讀）。非遊戲官方資料 —— 是我們用內外圈邊界檔自己框出來的幾何。
// 北部環道：以「慢車各沿內、外邊界繞一圈」兩份檔，用 DistanceTraveled 對齊取中點 →
// 真‧賽道中心線 + 路寬（實測 13.5m），中心線曲率定出 11 個幾何 apex（車無關、非走線猜測）。
import type { TrackProfile } from '../composables/analysis/useAnalysis'
import north from './northTrack.json'

export const OFFICIAL_TRACKS: TrackProfile[] = [north as unknown as TrackProfile]
