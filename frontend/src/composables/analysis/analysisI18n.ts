// 分析分頁的中英文字典 + 當前語系字典 computed。
// 從 AnalysisTab 抽出來，元件只管畫面、文案集中在這。
import { computed } from 'vue'
import { locale } from '../useI18n'

export const EN = {
  load: 'Load recording', empty: 'Load a recording to analyze laps',
  noLaps: 'No complete laps detected (need a closed circuit lapped at least twice)',
  laps: 'LAPS', lap: 'Lap', time: 'Time', gap: 'Gap', ref: 'REF', cmp: 'CMP',
  delta: 'DELTA-T  (ref vs cmp)', slower: 'slower', faster: 'faster',
  map: 'RACING LINE  ·  brake zones in red', dist: 'distance', start: 'start/finish',
  pickRef: 'R = reference', pickCmp: 'C = compare',
  abortReset: 'distance counter reset', abortTeleport: 'teleport / respawn',
  abortedAt: '{why} at {s}s into lap — excluded from analysis',
  corners: 'CORNERS  ·  corner speed (km/h) & time lost vs reference',
  turn: 'Turn', apexRef: 'Spd R', apexCmp: 'Spd C', dApex: 'Δ km/h', dTime: 'Time lost', noCmp: 'pick a compare lap',
  causeBrakeEarly: 'braked early {m}m', causeUnder: 'understeer, low apex', causeOver: 'oversteer, low apex',
  causeApexLow: 'low apex speed', causeThrottleLate: 'late throttle {m}m',
  vehicle: 'VEHICLE  ·  tuning compare', tireTemp: 'Tire °C', susp: 'Bottoming',
  balanceEntry: 'Entry bal.', balanceExit: 'Exit bal.', spin: 'Wheelspin', lock: 'Lockup', gripF: 'Front grip', gripR: 'Rear grip',
  understeerTag: 'push', oversteerTag: 'loose', neutralTag: 'neutral',
  potential: 'POTENTIAL  ·  best sectors stitched', theoretical: 'Optimal', actualBest: 'best', gain: 'gain',
  secBest: 'Best', secFrom: 'lap', secSpread: 'Spread',
  loadB: '+ Tune B', clearB: 'clear B', abFaster: 'faster', abSlower: 'slower',
  swapHint: 'Swap which car is the reference', use: 'USE',
  freeDetect: 'Auto-detect', saveTrack: '🔒 Save as track', trackName: 'Track name…',
  save: 'Save', cancel: 'Cancel', delTrack: 'Delete this track profile?',
  official: 'Built-in', mine: 'Mine',
  lineApex: 'apex {m}m', lineExit: 'exit {m}m', lineOff: 'off-track',
  openFolder: 'Open tracks folder (drop generated tracks here)',
  trace: 'TRACE  ·  speed / pedals / gear', trSpeed: 'km/h', trPedal: 'thr/brk', trGear: 'gear',
  trThrottle: 'throttle', trBrake: 'brake',
  gShift: 'shift ×{n}', gRedline: 'redline', gBog: 'low rpm', gVsRef: 'vs {tag} G{g}',
  dCause: 'why', dLine: 'line', dGear: 'gear', expandAll: 'expand all', collapseAll: 'collapse all',
  dSpeed: 'spd', segIn: 'in', segOut: 'out',
  consistency: 'CONSISTENCY  ·  lap-to-lap', cStdev: 'σ', cRange: 'range', cLapsN: '{n} laps',
  cUnstable: 'least consistent corners', cTight: 'tight', cLoose: 'spread',
}

export type AnalysisDict = typeof EN

export const ZH: AnalysisDict = {
  load: '載入錄製檔', empty: '載入一個錄製檔開始分析圈速',
  noLaps: '偵測不到完整圈（需要封閉賽道至少繞 2 圈）',
  laps: '圈速', lap: '圈', time: '圈速', gap: '差距', ref: '參考', cmp: '比較',
  delta: 'DELTA-T  時間差（參考圈 vs 比較圈）', slower: '較慢', faster: '較快',
  map: '走線疊圖  ·  紅點為煞車區', dist: '距離', start: '起終點',
  pickRef: 'R = 參考圈', pickCmp: 'C = 比較圈',
  abortReset: '距離計數器歸位/重置', abortTeleport: '位置瞬移(重生)',
  abortedAt: '圈內 {s}s 處：{why} — 已排除分析',
  corners: '逐彎分析  ·  彎速(過彎最低速 km/h)與相對參考圈丟失的時間',
  turn: '彎', apexRef: '彎速R', apexCmp: '彎速C', dApex: 'Δ km/h', dTime: '丟失時間', noCmp: '請選一個比較圈',
  causeBrakeEarly: '煞太早 {m}m', causeUnder: '推頭, apex 慢', causeOver: '甩尾, apex 慢',
  causeApexLow: 'apex 速度低', causeThrottleLate: '出彎油門晚 {m}m',
  vehicle: '車輛狀態  ·  調車對比', tireTemp: '胎溫 °C', susp: '觸底',
  balanceEntry: '進彎平衡', balanceExit: '出彎平衡', spin: '出彎打滑', lock: '煞車鎖死', gripF: '前軸抓地', gripR: '後軸抓地',
  understeerTag: '推頭', oversteerTag: '甩尾', neutralTag: '中性',
  potential: '潛力  ·  各段最佳拼成理論最速圈', theoretical: '理論最速', actualBest: '實際最快', gain: '可省',
  secBest: '最佳', secFrom: '來自', secSpread: '離散',
  loadB: '+ 加入數據 B', clearB: '清除 B', abFaster: '更快', abSlower: '更慢',
  swapHint: '交換哪台車當參考', use: '選用',
  freeDetect: '自由偵測', saveTrack: '🔒 存成賽道', trackName: '賽道名稱…',
  save: '儲存', cancel: '取消', delTrack: '刪除這個賽道設定檔?',
  official: '內建', mine: '我的',
  lineApex: 'apex 離邊 {m}m', lineExit: '出彎離外緣 {m}m', lineOff: '出界',
  openFolder: '開啟賽道資料夾(把產生的賽道丟這裡)',
  trace: '數據曲線  ·  車速 / 油門煞車 / 檔位', trSpeed: 'km/h', trPedal: '油/煞', trGear: '檔',
  trThrottle: '油門', trBrake: '煞車',
  gShift: '換檔×{n}', gRedline: '紅線', gBog: '轉速低', gVsRef: 'vs {tag} G{g}',
  dCause: '原因', dLine: '走線', dGear: '檔位', expandAll: '全部展開', collapseAll: '全部收合',
  dSpeed: '速度', segIn: '進', segOut: '出',
  consistency: '一致性  ·  逐圈穩定度', cStdev: 'σ', cRange: '全距', cLapsN: '{n} 圈',
  cUnstable: '最不穩的彎', cTight: '集中', cLoose: '分散',
}

// 當前語系字典
export const useAnalysisL = () => computed(() => (locale.value === 'en' ? EN : ZH))
