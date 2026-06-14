// 內建官方賽道設定檔（唯讀）。
// 彎以「多份不同車的錄影，用 DistanceTraveled 對齊後合併平均的中心線」算曲率定出 → 跨車一致、車無關。
// 北部環道：合併 Celica / Mazda 787B / Cayman / 911 GT3 共 5 份檔（6 萬+ 取樣點）產生。
import type { TrackProfile } from '../composables/analysis/useAnalysis'

export const OFFICIAL_TRACKS: TrackProfile[] = [
  {
    name: '北部環道(精簡)',
    lapLen: 5953, startX: 2819, startZ: 2709,
    corners: [
      { dtEnter: 347, dtApex: 794, dtExit: 943, dir: 'L' },
      { dtEnter: 2418, dtApex: 2505, dtExit: 2604, dir: 'R' },
      { dtEnter: 2716, dtApex: 2852, dtExit: 3001, dir: 'L' },
      { dtEnter: 4626, dtApex: 4750, dtExit: 4862, dir: 'R' },
      { dtEnter: 5209, dtApex: 5345, dtExit: 5544, dir: 'R' },
    ],
  },
  {
    name: '北部環道(完整)',
    lapLen: 5953, startX: 2819, startZ: 2709,
    corners: [
      { dtEnter: 347, dtApex: 794, dtExit: 943, dir: 'L' },
      { dtEnter: 1091, dtApex: 1116, dtExit: 1166, dir: 'R' },
      { dtEnter: 1166, dtApex: 1215, dtExit: 1265, dir: 'R' },
      { dtEnter: 1265, dtApex: 1315, dtExit: 1364, dir: 'R' },
      { dtEnter: 1364, dtApex: 1414, dtExit: 1494, dir: 'R' },
      { dtEnter: 1494, dtApex: 1575, dtExit: 1736, dir: 'R' },
      { dtEnter: 2418, dtApex: 2505, dtExit: 2604, dir: 'R' },
      { dtEnter: 2716, dtApex: 2852, dtExit: 3001, dir: 'L' },
      { dtEnter: 3807, dtApex: 3993, dtExit: 4068, dir: 'R' },
      { dtEnter: 4136, dtApex: 4279, dtExit: 4428, dir: 'L' },
      { dtEnter: 4626, dtApex: 4750, dtExit: 4862, dir: 'R' },
      { dtEnter: 5209, dtApex: 5345, dtExit: 5544, dir: 'R' },
    ],
  },
]
