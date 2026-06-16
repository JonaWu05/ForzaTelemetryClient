// Replay 分析引擎 —— 一堆純函式，吃整段 frames、不碰 UI。
//
// 漫遊計時賽不回傳圈數/圈速，所以這裡完全靠座標自己重建。幾個關鍵觀念：
//  - 計時用 TimestampMS（遊戲時鐘，乾淨單調）；實際距離/路寬/走線用 PositionX/Z（世界座標）。
//  - DistanceTraveled(DT) = 沿賽道中心線的距離，跟車/走線無關、同一物理點同值，可當跨檔一致的賽道座標。
//    但它是「整場累積」、不保證每圈歸零，所以一律正規化成 within-lap DT = DT − 該圈起點 DT；
//    切圈也不靠它（靠座標繞回起點，見 analyze）。也不是公尺（一圈約 5954 ≠ 實際 ~2460m）。
//  - 起終點線 = findStartPoint 的位置；圈 = 車沿行進方向再次穿過這條線（analyze 跨幀內插出精確過線時刻）。
//  - 壞圈（圈內 reset/瞬移）標 aborted 一律排除；做統計/基準時再用 cleanLaps 濾掉離群圈速。
//  - 彎兩種來源：無賽道資料時自由偵測(速度谷+橫向G)；鎖定有真幾何的賽道時用固定 apex（DT 對位，geomDtOffset 校正原點）。
//
// 管線順序（也是本檔由上而下的排列）：
//   findStartPoint → analyze(切圈/計時/標壞圈) → cleanLaps(濾圈) → buildRef/projectLap(對齊)
//   → buildTrackRef(穩定基準) → detectCorners / applyProfile(彎；geomDtOffset 對位)
//   → cornerMetrics/cornerInput(逐彎+診斷) → analyzeLine/cornerLines(走線) → buildTrace(曲線)
//   → cornerGear(檔位) → optimalLap(潛力) → consistency(一致性) → vehicleSummary(車輛狀態)
// 每個輸出的「資料源 + 公式 + 門檻」完整說明見 docs/分析數據-資料源與計算公式.md；
// 起點/彎道偵測的演算法細節見 docs/分析原理-起點與彎道偵測.md。
import type { Telemetry } from '../../types/telemetry'

// 壞圈原因：'reset' = DistanceTraveled 中途歸位/重置；'teleport' = 位置瞬移(重生)。atMs = 進圈第幾毫秒觸發。
export interface AbortInfo { kind: 'reset' | 'teleport'; atMs: number }

export interface Lap {
  num: number          // 1-based 圈號
  startFrame: number   // frames[] 起始索引（含）—— 切片用，= 最近起點的那一幀
  endFrame: number     // frames[] 結束索引（含）—— 切片用，= 最近起點的那一幀
  startMs: number      // 起點線過線時刻（ms，跨幀內插）
  endMs: number        // 終點線過線時刻（ms，跨幀內插）
  timeMs: number       // 圈速（毫秒）= endMs - startMs
  aborted: boolean     // 圈內有中途重置(reset-to-road)或瞬移 → 圈速/走線/投影皆不可信，分析時排除
  abortInfo?: AbortInfo // aborted 時的原因與位置（給 tooltip 說明用）
}

export interface StartPoint { x: number; z: number; frame: number }

export interface AnalysisResult {
  start: StartPoint | null
  laps: Lap[]
  fastestLap: number   // laps[] 索引，無完整圈為 -1
}

// 參考圈折線：座標 + 從圈頭起算相對時間(ms) + 沿線累積距離(m) + 各站 within-lap DistanceTraveled(賽道座標)
export interface RefLine { x: number[]; z: number[]; s: number[]; dt: number[]; len: number }

export interface DeltaPoint { s: number; deltaMs: number }

// 比較圈投影到參考圈後，每一幀的對齊樣本（ri = 命中的參考折線索引/基準站）
export interface Sample { s: number; ri: number; tMs: number; speedKmh: number; frame: number }

// 固定的賽道參考：以最快圈為幾何基準，速度與橫向 G 取各圈平均（讓彎道偵測穩定、不隨選圈飄動）
export interface TrackRef { ref: RefLine; avgSpeedKmh: number[]; avgLatG: number[] }

// 在參考圈上偵測到的一個彎。位置同時存「沿參考圈距離 s（本檔幾何）」與「within-lap DistanceTraveled（跨檔一致的賽道座標）」。
export interface Corner { num: number; dir: 'L' | 'R'; sEnter: number; sApex: number; sExit: number; dtEnter: number; dtApex: number; dtExit: number; apexX: number; apexZ: number }

// 真賽道幾何（由內外圈邊界檔產生）：DT 索引的中心線 + 內外緣，用來畫真賽道、算路寬/走線
export interface TrackGeometry {
  dt: number[]                   // 各幾何點的 within-lap DistanceTraveled
  cx: number[]; cz: number[]     // 中心線
  ox: number[]; oz: number[]     // 外緣
  ix: number[]; iz: number[]     // 內緣
}

// 賽道鎖定設定檔：把某條賽道的彎用 DistanceTraveled 定死，跨檔重用 → apex 100% 一致。
export interface TrackProfile {
  name: string
  lapLen: number                 // 單圈 DistanceTraveled 長度（識別/參考用）
  startX: number; startZ: number // 起終點線座標（識別用）
  geometry?: TrackGeometry       // 有邊界檔的內建賽道才有真幾何
  corners: { dtEnter: number; dtApex: number; dtExit: number; dir: 'L' | 'R' }[]
}

// 某一圈在某個彎的進/中/出速度與耗時
export interface CornerMetric { entryKmh: number; apexKmh: number; exitKmh: number; timeMs: number }

const GATE_R = 45     // 進入起點線判定半徑（公尺）
const AWAY_D = 200    // 必須先離開這距離才算離場，避免起步原地抖動被誤判成過線
const WIN = 150       // delta-T 投影的滑動視窗（±幀）
const SMOOTH_W = 9        // 偵測彎道前，速度平滑視窗（幀）
const ZZ_DELTA = 14      // zigzag 轉折最小落差（km/h）：濾掉沒怎麼減速的小擺動
const CORNER_MIN_DROP = 8 // 彎道進/出兩側都至少要降這麼多 km/h：濾掉起終點直線上的假谷
// 第二條偵測：用「各圈平均橫向 G」補抓幾乎不收油的高速彎（速度沒谷、zigzag 看不到）。
// 橫向 G 是直接量測（不像座標曲率要兩次微分），各圈平均後很穩，高速彎仍是明顯的峰。
const LATG_SMOOTH = 15    // 橫向 G 平滑視窗（點）
const LATG_MIN = 14      // 認定為彎的最小平均橫向 G（m/s²，≈ 1.4g；直線約 <8，分得很開）
const LATG_EXIT = 0.5    // 由 apex 往兩側展開到「G 掉到 LATG_MIN×此值」當進/出彎邊界
const CORNER_SEP = 70    // 高速彎 apex 距任何既有彎 apex 這麼近就當同一彎，不重複加（公尺）
const OUTLIER_MUL = 1.5  // 圈速 > 最快圈×此倍數視為壞圈（衝出/卡關），不納入平均
const DT_RESET_DROP = 50  // 圈內 DistanceTraveled 驟降超過此值 = 中途重置(reset-to-road)
const TELEPORT_M = 30     // 相鄰幀位移超過此公尺數 = 瞬移/重生（正常 32Hz 下最快也僅 ~3.5m/幀）

function dist2(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx, dz = az - bz
  return dx * dx + dz * dz
}

// 起終點線的方向（單位向量，沿行進方向）：用起點往後一小段的「位移」當賽道方向，
// 對站立起跑也穩（瞬時速度可能≈0）；退路才用瞬時速度。線本身只要對所有圈一致，
// 些微傾斜只造成固定偏移、圈間相減即抵銷。
function trackHeading(frames: Telemetry[], i0: number): { hx: number; hz: number } {
  const p0 = frames[i0]
  const end = Math.min(frames.length, i0 + 200)
  for (let i = i0 + 1; i < end; i++) {
    const dx = frames[i].PositionX - p0.PositionX, dz = frames[i].PositionZ - p0.PositionZ
    const d = Math.hypot(dx, dz)
    if (d > 8) return { hx: dx / d, hz: dz / d }   // 移動超過 8m 才足以定方向
  }
  const n = Math.hypot(p0.VelocityX, p0.VelocityZ) || 1
  return { hx: p0.VelocityX / n, hz: p0.VelocityZ / n }
}

// 圈內是否發生中途重置/瞬移（reset-to-road、重生）：DistanceTraveled 驟降，或相鄰幀位移過大。
// 回傳第一個觸發點的原因 + 進圈第幾毫秒（給 tooltip 用）；沒事回 null。這種圈的圈速、座標投影、
// 走線(DT 對位)全部不可信，要從分析排除。
function lapAbortInfo(frames: Telemetry[], sf: number, ef: number): AbortInfo | null {
  const tele2 = TELEPORT_M * TELEPORT_M
  for (let i = sf + 1; i <= ef; i++) {
    const atMs = frames[i].TimestampMS - frames[sf].TimestampMS
    if (frames[i].DistanceTraveled < frames[i - 1].DistanceTraveled - DT_RESET_DROP) return { kind: 'reset', atMs }
    if (dist2(frames[i].PositionX, frames[i].PositionZ, frames[i - 1].PositionX, frames[i - 1].PositionZ) > tele2) return { kind: 'teleport', atMs }
  }
  return null
}

// ── 起點 / 切圈 / 圈品質 ──────────────────────────────────────────────────────
// 找起跑/終點線位置。優先序：
//  1. DistanceTraveled 由負穿到 0（待命區→起跑線，正式起跑那份，最準）
//  2. DistanceTraveled 驟降回 ~0（中途 reset/重生救援；DT 平常不每圈歸零，這條只會抓到手動重置）
//  3. 都沒有（從半途開始錄）就退用第一個明顯在動的幀 —— 此時起點不在真正的線上，
//     鎖定賽道時由 geomDtOffset 把走線/彎位的 DT 對位校正回來。
export function findStartPoint(frames: Telemetry[]): StartPoint | null {
  for (let i = 1; i < frames.length; i++) {
    if (frames[i - 1].DistanceTraveled < 0 && frames[i].DistanceTraveled >= 0) {
      return { x: frames[i].PositionX, z: frames[i].PositionZ, frame: i }
    }
  }
  for (let i = 1; i < frames.length; i++) {
    if (frames[i].DistanceTraveled < frames[i - 1].DistanceTraveled - 100 && frames[i].DistanceTraveled < 100) {
      return { x: frames[i].PositionX, z: frames[i].PositionZ, frame: i }
    }
  }
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].SpeedMps > 2) {
      return { x: frames[i].PositionX, z: frames[i].PositionZ, frame: i }
    }
  }
  return null
}

// 一次「過起終點線」事件：frame = 切片用的最近幀（圈邊界），ms = 跨幀內插出的精確過線時刻。
interface Crossing { frame: number; ms: number }

// 掃出全程每一次「車子繞回起終點線」。判定線 = 過起點、垂直行進方向那條；
// 車沿行進方向由線前(along<0)穿到線後(along≥0) = 過線。規則：
//  - 必須先離場 AWAY_D 才算（濾掉起步在線附近原地抖動）。
//  - 同一次造訪取「離起點最近的幀」當圈邊界、取「along 穿 0 的內插時刻」當計時點
//    （消掉取樣量化的約 1 幀≈30ms 誤差，且不隨取樣率變動）。
//  - 只是繞近又離開、沒真的穿過線，不算一圈。
function detectCrossings(frames: Telemetry[], start: StartPoint): Crossing[] {
  const sx = start.x, sz = start.z
  const r2 = GATE_R * GATE_R, away2 = AWAY_D * AWAY_D
  const h = trackHeading(frames, start.frame)
  const along = (i: number) => (frames[i].PositionX - sx) * h.hx + (frames[i].PositionZ - sz) * h.hz

  const out: Crossing[] = []
  let away = false, inVisit = false, bestI = -1, bestD = Infinity, crossMs = NaN
  let prevA = along(start.frame)
  for (let i = start.frame + 1; i < frames.length; i++) {
    const d = dist2(frames[i].PositionX, frames[i].PositionZ, sx, sz)
    if (d > away2) away = true
    const a = along(i)
    if (away && d < r2) {                                  // 在判定半徑內 = 一次造訪
      inVisit = true
      if (d < bestD) { bestD = d; bestI = i }              // 記最近幀（圈邊界）
      if (isNaN(crossMs) && prevA < 0 && a >= 0) {         // along 由負穿正 = 過線，內插精確時刻
        const f = prevA / (prevA - a)
        crossMs = frames[i - 1].TimestampMS + (frames[i].TimestampMS - frames[i - 1].TimestampMS) * f
      }
    } else if (inVisit) {                                  // 離開半徑 = 結算這次造訪
      if (!isNaN(crossMs) && bestI >= 0) out.push({ frame: bestI, ms: crossMs })
      inVisit = false; bestD = Infinity; bestI = -1; crossMs = NaN; away = false
    }
    prevA = a
  }
  if (inVisit && !isNaN(crossMs) && bestI >= 0) out.push({ frame: bestI, ms: crossMs })
  return out
}

// 切圈 + 計時 + 標壞圈：圈邊界 = [起點, 每次過線…]，相鄰兩界之間 = 一圈。
export function analyze(frames: Telemetry[]): AnalysisResult {
  const start = findStartPoint(frames)
  if (!start || frames.length < 2) return { start, laps: [], fastestLap: -1 }

  // 起點線定義在 start.frame 的位置上（該幀 along==0），所以它的過線時刻就是該幀時間。
  const bounds: Crossing[] = [
    { frame: start.frame, ms: frames[start.frame].TimestampMS },
    ...detectCrossings(frames, start),
  ]
  const laps: Lap[] = []
  for (let k = 0; k < bounds.length - 1; k++) {
    const a0 = bounds[k], a1 = bounds[k + 1]
    const ab = lapAbortInfo(frames, a0.frame, a1.frame)
    laps.push({
      num: k + 1, startFrame: a0.frame, endFrame: a1.frame,
      startMs: a0.ms, endMs: a1.ms, timeMs: a1.ms - a0.ms,
      aborted: ab !== null, abortInfo: ab ?? undefined,
    })
  }

  // 開放賽道 / 點對點：車子不會繞回起終點，detectCrossings 收不到過線 → 一圈都切不出。
  // 退而把「起點 → 最後一幀」整段當成 1 圈，讓單圈模式（速度/逐彎/走線/曲線）仍能分析；
  // 點對點本來就沒有可比較的另一圈，沒有 delta/圈速對比是預期內。
  if (laps.length === 0) {
    const ef = frames.length - 1
    const ab = lapAbortInfo(frames, start.frame, ef)
    laps.push({
      num: 1, startFrame: start.frame, endFrame: ef,
      startMs: frames[start.frame].TimestampMS, endMs: frames[ef].TimestampMS,
      timeMs: frames[ef].TimestampMS - frames[start.frame].TimestampMS,
      aborted: ab !== null, abortInfo: ab ?? undefined,
    })
  }

  // 最快圈優先取乾淨圈（它是整條賽道參考的幾何基準，不能是壞圈）；全壞才退而求其次。
  let fastestLap = -1, best = Infinity
  laps.forEach((l, i) => { if (!l.aborted && l.timeMs < best) { best = l.timeMs; fastestLap = i } })
  if (fastestLap < 0) laps.forEach((l, i) => { if (l.timeMs < best) { best = l.timeMs; fastestLap = i } })

  return { start, laps, fastestLap }
}

// 乾淨圈 = 非中途重置(aborted) 且 圈速非離群（衝出/卡關，> 最快乾淨圈×OUTLIER_MUL）。
// 給「預設比較圈、一致性、理論最速圈、賽道平均基準」用，避免壞圈污染統計與走線分析。
export function cleanLaps(laps: Lap[]): Lap[] {
  const valid = laps.filter((l) => !l.aborted)
  if (!valid.length) return valid
  const fastest = Math.min(...valid.map((l) => l.timeMs))
  return valid.filter((l) => l.timeMs <= fastest * OUTLIER_MUL)
}

// ── 參考線 / 投影 / 賽道基準 ──────────────────────────────────────────────────
// 把一圈建成參考折線（座標 + 累積距離 + within-lap DistanceTraveled）
export function buildRef(frames: Telemetry[], lap: Lap): RefLine {
  const x: number[] = [], z: number[] = [], s: number[] = [], dt: number[] = []
  const d0 = frames[lap.startFrame].DistanceTraveled
  let acc = 0
  for (let i = lap.startFrame; i <= lap.endFrame; i++) {
    if (i > lap.startFrame) {
      acc += Math.hypot(frames[i].PositionX - frames[i - 1].PositionX,
                        frames[i].PositionZ - frames[i - 1].PositionZ)
    }
    x.push(frames[i].PositionX); z.push(frames[i].PositionZ)
    s.push(acc); dt.push(frames[i].DistanceTraveled - d0)
  }
  return { x, z, s, dt, len: acc }
}

// 把一圈每一幀用滑動視窗投影到參考折線最近點，回傳對齊樣本（s/時間/速度）。
// 視窗只在上次命中索引附近搜尋，順便避免髮夾彎時跳到對向車道。
export function projectLap(frames: Telemetry[], ref: RefLine, lap: Lap): Sample[] {
  const out: Sample[] = []
  const t0 = frames[lap.startFrame].TimestampMS
  const N = ref.x.length
  let guess = 0
  for (let i = lap.startFrame; i <= lap.endFrame; i++) {
    const px = frames[i].PositionX, pz = frames[i].PositionZ
    const lo = Math.max(0, guess - WIN), hi = Math.min(N - 1, guess + WIN)
    let bi = lo, bd = Infinity
    for (let j = lo; j <= hi; j++) {
      const d = dist2(ref.x[j], ref.z[j], px, pz)
      if (d < bd) { bd = d; bi = j }
    }
    guess = bi
    out.push({ s: ref.s[bi], ri: bi, tMs: frames[i].TimestampMS - t0, speedKmh: frames[i].SpeedMps * 3.6, frame: i })
  }
  return out
}

// 用所有完整圈建一條穩定的賽道參考：幾何以最快圈為基準（定義 s 與 apex 座標），
// 每個基準站的速度取各圈投影後的平均 → 彎道偵測不受單圈雜訊或「選哪圈」影響。
export function buildTrackRef(frames: Telemetry[], laps: Lap[], baseLapIdx: number): TrackRef {
  const ref = buildRef(frames, laps[baseLapIdx])
  const N = ref.x.length
  // 壞圈不納入平均，免得汙染速度/橫向 G 曲線：中途重置(aborted)的圈速可能看似正常、
  // 光靠圈速離群抓不到，所以兩條都濾。
  const clean = laps.filter((l) => !l.aborted)
  const fastestMs = clean.length ? Math.min(...clean.map((l) => l.timeMs)) : Math.min(...laps.map((l) => l.timeMs))
  const sum = new Float64Array(N), cnt = new Float64Array(N), gsum = new Float64Array(N)
  for (let li = 0; li < laps.length; li++) {
    if (laps[li].aborted || laps[li].timeMs > fastestMs * OUTLIER_MUL) continue
    for (const s of projectLap(frames, ref, laps[li])) {
      sum[s.ri] += s.speedKmh; cnt[s.ri]++
      gsum[s.ri] += Math.abs(frames[s.frame].AccelerationX)
    }
  }
  const base = laps[baseLapIdx].startFrame
  const avg: number[] = new Array(N), avgG: number[] = new Array(N)
  for (let i = 0; i < N; i++) {
    avg[i] = cnt[i] > 0 ? sum[i] / cnt[i] : frames[base + i].SpeedMps * 3.6
    avgG[i] = cnt[i] > 0 ? gsum[i] / cnt[i] : Math.abs(frames[base + i].AccelerationX)
  }
  return { ref, avgSpeedKmh: avg, avgLatG: avgG }
}

function movavg(v: number[], w: number): number[] {
  const out: number[] = []; const half = w >> 1
  for (let i = 0; i < v.length; i++) {
    let sum = 0, c = 0
    for (let j = Math.max(0, i - half); j <= Math.min(v.length - 1, i + half); j++) { sum += v[j]; c++ }
    out.push(sum / c)
  }
  return out
}

// 彎的轉向（L/R）：取基準圈在這段的橫向加速度總和符號
function cornerDir(frames: Telemetry[], baseLap: Lap, lo: number, hi: number): 'L' | 'R' {
  let lat = 0
  for (let i = baseLap.startFrame + lo; i <= baseLap.startFrame + hi; i++) lat += frames[i].AccelerationX
  return lat > 0 ? 'L' : 'R'
}

// 在固定賽道參考上偵測彎道：平滑（多圈平均）速度後用 zigzag 抓交替峰谷，
// 每個「前後都有速度峰」的谷 = 一個彎（慢彎，順便能量煞車/收油點）。
// 再用「各圈平均橫向 G」的峰補抓幾乎不收油的高速彎（速度沒谷）。兩組合併、依距離 s 重新編號。
// 彎的方向/座標取基準圈(baseLap)，整組彎位置固定，所有圈共用，不隨選哪圈當參考而變動。
export function detectCorners(frames: Telemetry[], ref: RefLine, baseLap: Lap, speedKmh: number[], latG: number[]): Corner[] {
  const n = ref.x.length
  const sm = movavg(speedKmh, SMOOTH_W)

  // zigzag：超過上次峰 ZZ_DELTA 才確認轉為下行（記峰），反之記谷
  const ext: { i: number; peak: boolean }[] = []
  let upmax = sm[0], upi = 0, dnmin = sm[0], dni = 0, state = 0
  for (let i = 0; i < n; i++) {
    const v = sm[i]
    if (v > upmax) { upmax = v; upi = i }
    if (v < dnmin) { dnmin = v; dni = i }
    if (state >= 0 && v < upmax - ZZ_DELTA) { ext.push({ i: upi, peak: true }); state = -1; dnmin = v; dni = i }
    else if (state <= 0 && v > dnmin + ZZ_DELTA) { ext.push({ i: dni, peak: false }); state = 1; upmax = v; upi = i }
  }

  const corners: Corner[] = []
  for (let k = 0; k < ext.length; k++) {
    if (ext[k].peak) continue
    let lp = -1, rp = -1
    for (let j = k - 1; j >= 0; j--) if (ext[j].peak) { lp = ext[j].i; break }
    for (let j = k + 1; j < ext.length; j++) if (ext[j].peak) { rp = ext[j].i; break }
    // 封閉賽道的起終點線落在直線上，會把相鄰那個彎的「峰」切到圈外；
    // 把圈頭/圈尾當成隱含的峰補回來，這樣緊鄰起終點線的彎才不會漏掉。
    if (lp < 0) lp = 0
    if (rp < 0) rp = n - 1
    const ai = ext[k].i
    // 兩側都要有實際減速，濾掉起點直線上的假谷（apex≈圈頭速度）
    if (Math.min(sm[lp] - sm[ai], sm[rp] - sm[ai]) < CORNER_MIN_DROP) continue
    corners.push({
      num: 0, dir: cornerDir(frames, baseLap, lp, rp),
      sEnter: ref.s[lp], sApex: ref.s[ai], sExit: ref.s[rp],
      dtEnter: ref.dt[lp], dtApex: ref.dt[ai], dtExit: ref.dt[rp],
      apexX: frames[baseLap.startFrame + ai].PositionX, apexZ: frames[baseLap.startFrame + ai].PositionZ,
    })
  }

  // 第二條：平均橫向 G 的峰補抓高速彎（速度沒谷、上面抓不到）。apex = G 最大點。
  const g = movavg(latG, LATG_SMOOTH)
  const floor = LATG_MIN * LATG_EXIT
  for (let i = 2; i < n - 2; i++) {
    if (g[i] < LATG_MIN) continue
    if (g[i] < g[i - 1] || g[i] < g[i + 1] || g[i] <= g[i - 2] || g[i] <= g[i + 2]) continue  // 局部 G 高峰 = apex
    const sA = ref.s[i]
    // 距任何既有彎 apex 太近就當同一彎，不重複加
    if (corners.some((c) => Math.abs(sA - c.sApex) < CORNER_SEP)) { i += 30; continue }
    // 由 apex 往兩側展開到 G 掉下門檻，當進/出彎邊界
    let lo = i, hi = i
    while (lo > 0 && g[lo] > floor) lo--
    while (hi < n - 1 && g[hi] > floor) hi++
    corners.push({
      num: 0, dir: cornerDir(frames, baseLap, lo, hi),
      sEnter: ref.s[lo], sApex: sA, sExit: ref.s[hi],
      dtEnter: ref.dt[lo], dtApex: ref.dt[i], dtExit: ref.dt[hi],
      apexX: frames[baseLap.startFrame + i].PositionX, apexZ: frames[baseLap.startFrame + i].PositionZ,
    })
    i += 30   // 同一彎其餘 G 高峰跳過
  }

  // 依沿賽道距離排序、重新編號（T1、T2…）
  corners.sort((p, q) => p.sApex - q.sApex)
  corners.forEach((c, idx) => { c.num = idx + 1 })
  return corners
}

// 單圈 DistanceTraveled 長度（各圈取中位數），給賽道設定檔識別/參考用
export function lapLength(frames: Telemetry[], laps: Lap[]): number {
  if (!laps.length) return 0
  const spans = laps.map((l) => frames[l.endFrame].DistanceTraveled - frames[l.startFrame].DistanceTraveled).sort((a, b) => a - b)
  return spans[spans.length >> 1]
}

// 把自由偵測的彎打包成賽道鎖定設定檔（只存 DistanceTraveled 位置 + 方向，跨檔重用）
export function buildProfile(name: string, corners: Corner[], lapLen: number, start: StartPoint | null): TrackProfile {
  return {
    name, lapLen,
    startX: start?.x ?? 0, startZ: start?.z ?? 0,
    corners: corners.map((c) => ({ dtEnter: c.dtEnter, dtApex: c.dtApex, dtExit: c.dtExit, dir: c.dir })),
  }
}

// 套用賽道設定檔：把設定檔的 DistanceTraveled 彎位置對應到「這份檔的參考線」最近站 → 固定彎位置。
// 因 DistanceTraveled 跨車一致（實測差 0.1%），不同檔/不同車套同一設定檔，apex 完全一致。
export function applyProfile(ref: RefLine, profile: TrackProfile, dtOffset = 0): Corner[] {
  const g = profile.geometry
  const L = profile.lapLen || 1
  // 找「幾何 dt = dtVal」對應到本檔參考線的站：加 dtOffset 換回玩家圈內 dt、取模、用環狀距離找最近
  const nearest = (dtVal: number): number => {
    const target = (((dtVal + dtOffset) % L) + L) % L
    let bi = 0, bd = Infinity
    for (let i = 0; i < ref.dt.length; i++) {
      const raw = Math.abs(ref.dt[i] - target)
      const d = Math.min(raw, L - raw)
      if (d < bd) { bd = d; bi = i }
    }
    return bi
  }
  return profile.corners.map((pc, idx) => {
    // sEnter/sApex/sExit 對應到本檔幾何(供 cornerMetrics 用玩家樣本對齊)
    const ei = nearest(pc.dtEnter), ai = nearest(pc.dtApex), xi = nearest(pc.dtExit)
    // apex 標記:有真幾何時畫在「內側邊界的 apex 點」(你該切的點)；否則退回玩家走線
    let apexX = ref.x[ai], apexZ = ref.z[ai]
    if (g) {
      const inside = edgeArc(g, pc.dtEnter, pc.dtExit, true) <= edgeArc(g, pc.dtEnter, pc.dtExit, false)
      const p = geomAt(g, pc.dtApex)
      apexX = inside ? p.ix : p.ox
      apexZ = inside ? p.iz : p.oz
    }
    return {
      num: idx + 1, dir: pc.dir,
      sEnter: ref.s[ei], sApex: ref.s[ai], sExit: ref.s[xi],
      dtEnter: pc.dtEnter, dtApex: pc.dtApex, dtExit: pc.dtExit,
      apexX, apexZ,
    }
  })
}

// ── 走線分析（需要真賽道幾何）──────────────────────────────────────────────
// 把玩家每一幀投影到賽道橫截面（內緣↔外緣），得知「在路上的橫向位置」。
export interface LinePoint {
  dt: number        // within-lap DistanceTraveled
  frac: number      // 橫向位置：0=內緣、0.5=中心、1=外緣（可 <0 或 >1 = 出界）
  lateralM: number  // 離中心線距離(m)，+ = 偏外緣側
  widthM: number    // 該處路寬(m)
  off: boolean      // 是否壓過邊界
}

// 在賽道幾何上把一個 DT 內插出中心線/內外緣座標
function geomAt(g: TrackGeometry, dt: number) {
  const n = g.dt.length
  let i = 0
  while (i < n - 1 && g.dt[i + 1] <= dt) i++
  const j = Math.min(i + 1, n - 1)
  const span = g.dt[j] - g.dt[i]
  const f = span > 0 ? (dt - g.dt[i]) / span : 0
  const lp = (a: number[]) => a[i] + (a[j] - a[i]) * f
  return { cx: lp(g.cx), cz: lp(g.cz), ox: lp(g.ox), oz: lp(g.oz), ix: lp(g.ix), iz: lp(g.iz) }
}

// 玩家「圈內 DT」的原點 = gate 中心（findStartPoint 的起點），未必等於賽道幾何的 dt=0（起終點線）。
// 尤其錄製從半途開始、findStartPoint 退用「第一個在動的幀」時，兩者會差一個固定量，整圈走線/彎位
// 全部偏掉、誤判出界。這裡把基準圈每幀投影到中心線取幾何 dt，offset = median(圈內 dt − 幾何 dt)（穩健、抗橫偏）。
export function geomDtOffset(ref: RefLine, g: TrackGeometry, lapLen: number): number {
  const m = g.dt.length
  const diffs: number[] = []
  for (let i = 0; i < ref.x.length; i++) {
    let bi = 0, bd = Infinity
    for (let k = 0; k < m; k++) {
      const d = dist2(ref.x[i], ref.z[i], g.cx[k], g.cz[k])
      if (d < bd) { bd = d; bi = k }
    }
    diffs.push((((ref.dt[i] - g.dt[bi]) % lapLen) + lapLen) % lapLen)
  }
  if (!diffs.length) return 0
  diffs.sort((a, b) => a - b)
  const r0 = diffs[diffs.length >> 1]                      // 先取原始中位數當參考
  const unwrapped = diffs.map((d) => {                     // 環狀解纏到參考 ±lapLen/2 內，避免跨 0/lapLen 邊界亂掉
    let x = d - r0
    if (x > lapLen / 2) x -= lapLen; else if (x < -lapLen / 2) x += lapLen
    return r0 + x
  }).sort((a, b) => a - b)
  const med = unwrapped[unwrapped.length >> 1]
  return ((med % lapLen) + lapLen) % lapLen
}

// 把一圈每一幀投影到「它當下 DT 的橫截面(內緣↔外緣)」，得到橫向位置 frac 與離中心距離
export function analyzeLine(frames: Telemetry[], lap: Lap, g: TrackGeometry, lapLen: number, dtOffset = 0): LinePoint[] {
  const out: LinePoint[] = []
  const d0 = frames[lap.startFrame].DistanceTraveled
  for (let i = lap.startFrame; i <= lap.endFrame; i++) {
    // 減 dtOffset：把「玩家圈內 dt」對齊到「賽道幾何 dt」（錄製從半途開始時兩者原點不同）
    const dt = (((frames[i].DistanceTraveled - d0 - dtOffset) % lapLen) + lapLen) % lapLen
    const p = geomAt(g, dt)
    const iox = p.ox - p.ix, ioz = p.oz - p.iz          // 內緣 → 外緣 向量
    const w2 = iox * iox + ioz * ioz
    const t = w2 > 0 ? ((frames[i].PositionX - p.ix) * iox + (frames[i].PositionZ - p.iz) * ioz) / w2 : 0.5
    const widthM = Math.sqrt(w2)
    out.push({ dt, frac: t, lateralM: (t - 0.5) * widthM, widthM, off: t < -0.05 || t > 1.05 })
  }
  return out
}

// 某條邊（i=內緣 / o=外緣）在一個彎範圍內的弧長
function edgeArc(g: TrackGeometry, dtA: number, dtB: number, inner: boolean): number {
  const xs = inner ? g.ix : g.ox, zs = inner ? g.iz : g.oz
  let arc = 0
  for (let k = 1; k < g.dt.length; k++) {
    if (g.dt[k] >= dtA && g.dt[k] <= dtB) arc += Math.hypot(xs[k] - xs[k - 1], zs[k] - zs[k - 1])
  }
  return arc
}

// 某一圈在每個彎的走線品質。走線好壞看兩個檢查點：apex 切內側 + 出彎 track-out 到外側。
export interface CornerLine {
  num: number
  insideEdge: 'inner' | 'outer'  // 這個彎的內側（apex 側）是哪條邊
  apexClipM: number              // 彎心段離內側邊最近距離(m)：≈0=切到 apex，大=沒吃到
  exitOutM: number               // 出彎段離外側邊最近距離(m)：≈0=有 track-out 用滿，大=出彎太保守
  offCount: number               // 出界幀數
}

const EXIT_MARGIN = 120  // DT：出彎窗往後延伸抓 track-out（apex 之後不只到 dtExit）

export function cornerLines(line: LinePoint[], g: TrackGeometry, corners: Corner[]): CornerLine[] {
  return corners.map((c) => {
    // 內側邊 = 過彎弧較短那條（內線比較短）；外側 = 另一條
    const inside = edgeArc(g, c.dtEnter, c.dtExit, true) <= edgeArc(g, c.dtEnter, c.dtExit, false)
    let clip = Infinity, exitOut = Infinity, off = 0
    for (const p of line) {
      const inApex = p.dt >= c.dtEnter && p.dt <= c.dtExit               // 彎心段：量切內側
      const inExit = p.dt >= c.dtApex && p.dt <= c.dtExit + EXIT_MARGIN  // 出彎段：量 track-out 外側
      if (inApex) {
        const dIn = inside ? p.frac * p.widthM : (1 - p.frac) * p.widthM
        if (dIn < clip) clip = dIn
      }
      if (inExit) {
        const dOut = inside ? (1 - p.frac) * p.widthM : p.frac * p.widthM
        if (dOut < exitOut) exitOut = dOut
      }
      if ((inApex || inExit) && p.off) off++
    }
    return {
      num: c.num, insideEdge: inside ? 'inner' : 'outer',
      apexClipM: isFinite(clip) ? clip : NaN,
      exitOutM: isFinite(exitOut) ? exitOut : NaN, offCount: off,
    }
  })
}

// 用對齊樣本算某一圈在某個彎的進/中/出速度與耗時；該圈沒走到這段回 null
export function cornerMetrics(samples: Sample[], c: Corner): CornerMetric | null {
  let entry = NaN, exit = NaN, apex = Infinity, tIn = NaN, tOut = NaN
  for (const s of samples) {
    if (s.s >= c.sEnter && s.s <= c.sExit) {
      if (isNaN(entry)) { entry = s.speedKmh; tIn = s.tMs }
      exit = s.speedKmh; tOut = s.tMs
      if (s.speedKmh < apex) apex = s.speedKmh
    }
  }
  if (isNaN(entry)) return null
  return { entryKmh: entry, apexKmh: apex, exitKmh: exit, timeMs: tOut - tIn }
}

// ── A：逐彎駕駛指標（煞車點 / 出彎油門點 / 轉向平衡），供「為什麼慢」診斷 ─────
const BRK_ON = 30   // Brake 0–255，超過視為踩下煞車
const THR_ON = 200  // Accel 0–255，超過視為（接近）全油門

// 某圈在某彎的駕駛指標
export interface CornerInput {
  brakeS: number | null    // 煞車點（沿賽道距離 m，越小=越早踩）
  throttleS: number | null // 出彎全油門點（越大=越晚補油）
  understeer: number       // 彎中平均 |前輪滑移角| - |後輪滑移角|，>0 推頭、<0 甩尾
}

function firstSWhere(frames: Telemetry[], samples: Sample[], s0: number, s1: number, pred: (f: Telemetry) => boolean): number | null {
  for (const sm of samples) if (sm.s >= s0 && sm.s <= s1 && pred(frames[sm.frame])) return sm.s
  return null
}

export function cornerInput(frames: Telemetry[], samples: Sample[], c: Corner): CornerInput {
  const brakeS = firstSWhere(frames, samples, c.sEnter, c.sApex, (f) => f.Brake > BRK_ON)
  const throttleS = firstSWhere(frames, samples, c.sApex, c.sExit, (f) => f.Accel > THR_ON)
  let f = 0, r = 0, n = 0
  for (const sm of samples) {
    if (sm.s >= c.sEnter && sm.s <= c.sExit) {
      const t = frames[sm.frame]
      f += (Math.abs(t.TireSlipAngleFL) + Math.abs(t.TireSlipAngleFR)) / 2
      r += (Math.abs(t.TireSlipAngleRL) + Math.abs(t.TireSlipAngleRR)) / 2
      n++
    }
  }
  return { brakeS, throttleS, understeer: n ? (f - r) / n : 0 }
}

// ── 車輛狀態：從遙測反推一圈的車輛行為，給調車對比用 ──────────────────────────
// 進/出彎平衡、出彎打滑、煞車鎖死、前後軸抓地、胎溫、觸底 —— 都是調車會看的訊號。
export interface VehicleSummary {
  tempFL: number; tempFR: number; tempRL: number; tempRR: number
  balanceEntry: number  // 進彎(煞車中)平均 |前SA|-|後SA|(rad)：>0 推頭、<0 甩尾
  balanceExit: number   // 出彎(油門中)同上
  gripFront: number     // 前軸平均綜合滑移(抓地使用度，~1=接近極限)
  gripRear: number      // 後軸
  spinPct: number       // 出彎(油門中)任一輪打滑(slip ratio>門檻)的時間比例 %
  lockPct: number       // 煞車中任一輪鎖死(slip ratio<-門檻)的時間比例 %
  bottomingPct: number  // 任一輪懸吊接近全壓縮(觸底)的時間比例 %
}

const SLIP_TH = 0.2   // slip ratio 打滑/鎖死門檻
const CORNER_G = 4    // |橫向G| 超過此值算「在轉向」(m/s²)

export function vehicleSummary(frames: Telemetry[], lap: Lap): VehicleSummary {
  let fl = 0, fr = 0, rl = 0, rr = 0, n = 0, bottom = 0
  let beSum = 0, beN = 0, bxSum = 0, bxN = 0      // 進/出彎平衡
  let gfSum = 0, grSum = 0, gN = 0                // 前/後軸抓地
  let spinN = 0, spinHit = 0, lockN = 0, lockHit = 0
  for (let i = lap.startFrame; i <= lap.endFrame; i++) {
    const f = frames[i]
    fl += f.TireTempFL; fr += f.TireTempFR; rl += f.TireTempRL; rr += f.TireTempRR; n++
    // Forza NormSuspTravel：1.0 = 全壓縮，接近 1 視為觸底
    if (Math.max(f.NormSuspTravelFL, f.NormSuspTravelFR, f.NormSuspTravelRL, f.NormSuspTravelRR) > 0.92) bottom++

    const front = (Math.abs(f.TireSlipAngleFL) + Math.abs(f.TireSlipAngleFR)) / 2
    const rear = (Math.abs(f.TireSlipAngleRL) + Math.abs(f.TireSlipAngleRR)) / 2
    if (Math.abs(f.AccelerationX) > CORNER_G) {     // 轉向中才算平衡/抓地
      gfSum += (Math.abs(f.TireCombinedSlipFL) + Math.abs(f.TireCombinedSlipFR)) / 2
      grSum += (Math.abs(f.TireCombinedSlipRL) + Math.abs(f.TireCombinedSlipRR)) / 2
      gN++
      if (f.Brake > 20) { beSum += front - rear; beN++ }     // 進彎=煞車中
      if (f.Accel > 150) { bxSum += front - rear; bxN++ }    // 出彎=油門中
    }
    // 出彎打滑(任一輪 slip ratio 過大)
    if (f.Accel > 150) {
      spinN++
      if (Math.max(f.TireSlipRatioFL, f.TireSlipRatioFR, f.TireSlipRatioRL, f.TireSlipRatioRR) > SLIP_TH) spinHit++
    }
    // 煞車鎖死(任一輪 slip ratio 過小=負)
    if (f.Brake > 30) {
      lockN++
      if (Math.min(f.TireSlipRatioFL, f.TireSlipRatioFR, f.TireSlipRatioRL, f.TireSlipRatioRR) < -SLIP_TH) lockHit++
    }
  }
  return {
    tempFL: fl / n, tempFR: fr / n, tempRL: rl / n, tempRR: rr / n,
    balanceEntry: beN ? beSum / beN : 0, balanceExit: bxN ? bxSum / bxN : 0,
    gripFront: gN ? gfSum / gN : 0, gripRear: gN ? grSum / gN : 0,
    spinPct: spinN ? 100 * spinHit / spinN : 0, lockPct: lockN ? 100 * lockHit / lockN : 0,
    bottomingPct: n ? 100 * bottom / n : 0,
  }
}

// ── 理論最速圈 + 一致性 ──────────────────────────────────────────────────────
// 以「相鄰彎 apex 中點」把整圈切成 N 段（每段對應一個彎），各圈逐段比，
// 取每段最快時間拼成理論最速圈；每段跨圈的時間離散度 = 一致性。
export interface SectorBest {
  cornerNum: number
  bestMs: number       // 該段所有圈中最快
  bestLapNum: number   // 由哪一圈跑出
  spreadMs: number     // 該段跨圈 max-min（越大越不穩）
}
export interface OptimalResult { sectors: SectorBest[]; theoreticalMs: number }

// 在投影樣本上內插出「跑到賽道距離 s 的時刻」(ms)。沿 s 第一段跨越 sTarget 處線性內插；
// 超出範圍就夾到頭/尾樣本。
function timeAtS(samples: Sample[], sTarget: number): number {
  if (!samples.length) return NaN
  if (sTarget <= samples[0].s) return samples[0].tMs
  for (let i = 1; i < samples.length; i++) {
    if (samples[i - 1].s <= sTarget && samples[i].s >= sTarget) {
      const span = samples[i].s - samples[i - 1].s
      const f = span > 0 ? (sTarget - samples[i - 1].s) / span : 0
      return samples[i - 1].tMs + (samples[i].tMs - samples[i - 1].tMs) * f
    }
  }
  return samples[samples.length - 1].tMs
}

// 分段耗時 = 兩邊界內插時刻之差。用內插(而非「首/末個落在區間的樣本」)→ 相鄰段共用同一邊界時刻、
// 無縫密合,各段加總 = 圈速；舊版每段會漏掉段與段之間約 1 幀,讓理論最速圈系統性偏快。
function sectorTime(samples: Sample[], s0: number, s1: number): number {
  const tIn = timeAtS(samples, s0), tOut = timeAtS(samples, s1)
  return isNaN(tIn) || isNaN(tOut) ? Infinity : tOut - tIn
}

export function optimalLap(frames: Telemetry[], ref: RefLine, laps: Lap[], corners: Corner[]): OptimalResult {
  if (!corners.length || !laps.length) return { sectors: [], theoreticalMs: 0 }
  // 分段邊界：頭=0、尾=圈長、中間取相鄰 apex 中點 → 每段剛好含一個彎
  const b: number[] = [0]
  for (let k = 1; k < corners.length; k++) b.push((corners[k - 1].sApex + corners[k].sApex) / 2)
  b.push(ref.len)

  const all = laps.map((lap) => projectLap(frames, ref, lap))
  const sectors: SectorBest[] = []
  let theoretical = 0
  for (let i = 0; i < corners.length; i++) {
    const s0 = b[i], s1 = b[i + 1]
    let best = Infinity, bestLi = -1, min = Infinity, max = -Infinity
    all.forEach((samp, li) => {
      const t = sectorTime(samp, s0, s1)
      if (!isFinite(t)) return
      if (t < best) { best = t; bestLi = li }
      if (t < min) min = t
      if (t > max) max = t
    })
    sectors.push({
      cornerNum: corners[i].num,
      bestMs: best,
      bestLapNum: bestLi >= 0 ? laps[bestLi].num : 0,
      spreadMs: isFinite(max) ? max - min : 0,
    })
    if (isFinite(best)) theoretical += best
  }
  return { sectors, theoreticalMs: theoretical }
}

// ── 多通道數據曲線（data trace）──────────────────────────────────────────────
// 把一圈的投影樣本攤成各通道陣列，沿賽道距離 s 對齊。delta-T 只說「哪裡掉時間」，
// 這些原始通道(車速/油門/煞車/檔位)說「為什麼」—— 一眼看到煞太早、油門晚補、檔位不對。
export interface TraceChannels {
  s: number[]        // 沿賽道距離(m)，跟 delta-T 同一條橫軸
  speed: number[]    // km/h
  throttle: number[] // 0–100 %
  brake: number[]    // 0–100 %
  gear: number[]     // 檔位（11=空檔，畫圖時忽略）
}

export function buildTrace(frames: Telemetry[], samples: Sample[]): TraceChannels {
  const s: number[] = [], speed: number[] = [], throttle: number[] = [], brake: number[] = [], gear: number[] = []
  for (const sm of samples) {
    const f = frames[sm.frame]
    s.push(sm.s); speed.push(sm.speedKmh)
    throttle.push(f.Accel / 255 * 100)
    brake.push(f.Brake / 255 * 100)
    gear.push(f.Gear)
  }
  return { s, speed, throttle, brake, gear }
}

// ── 逐彎檔位 / 轉速 / 換檔 ──────────────────────────────────────────────────
// apex(最低速處)在哪個檔、轉速多少、彎裡換了幾次檔。調終傳/檔位很需要：
// apex 拉到紅線 = 檔位太短該升、轉速太低 = 檔位太長拖不出力。
export interface CornerGear {
  apexGear: number   // 過彎最低速那一刻的檔位
  apexRpm: number    // 同一刻的引擎轉速
  rpmPct: number     // apexRpm / EngineMaxRpm（0–1，接近 1 = 逼近紅線）
  shifts: number     // 彎範圍內的換檔次數
}

export function cornerGear(frames: Telemetry[], samples: Sample[], c: Corner): CornerGear | null {
  let apexSpeed = Infinity, apexFrame = -1, shifts = 0, prevGear = -1
  for (const sm of samples) {
    if (sm.s < c.sEnter || sm.s > c.sExit) continue
    const f = frames[sm.frame]
    if (sm.speedKmh < apexSpeed) { apexSpeed = sm.speedKmh; apexFrame = sm.frame }
    if (prevGear > 0 && prevGear <= 10 && f.Gear <= 10 && f.Gear !== prevGear) shifts++
    if (f.Gear <= 10) prevGear = f.Gear
  }
  if (apexFrame < 0) return null
  const f = frames[apexFrame]
  return {
    apexGear: f.Gear, apexRpm: Math.round(f.CurrentEngineRpm),
    rpmPct: f.EngineMaxRpm > 0 ? f.CurrentEngineRpm / f.EngineMaxRpm : 0,
    shifts,
  }
}

// ── 一致性（逐圈穩定度）──────────────────────────────────────────────────────
// 刷榜練的是「每圈都跑得出來」。圈速越集中越穩；標準差/全距量這件事。
export interface Consistency {
  lapMs: number[]    // 各圈圈速（已濾壞圈，與 lapNums 一一對應）
  lapNums: number[]  // 對應的真實圈號（濾掉壞圈後仍能正確標示 L3、L5…）
  meanMs: number
  stdevMs: number    // 母體標準差（越小越穩）
  bestMs: number
  worstMs: number
}

export function consistency(laps: Lap[]): Consistency {
  const lapMs = laps.map((l) => l.timeMs)
  const lapNums = laps.map((l) => l.num)
  const n = lapMs.length
  if (!n) return { lapMs, lapNums, meanMs: 0, stdevMs: 0, bestMs: 0, worstMs: 0 }
  const mean = lapMs.reduce((a, b) => a + b, 0) / n
  const variance = lapMs.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n
  return { lapMs, lapNums, meanMs: mean, stdevMs: Math.sqrt(variance), bestMs: Math.min(...lapMs), worstMs: Math.max(...lapMs) }
}

// 每個彎一個固定色相(0–360)：逐彎表的彎號色塊與地圖上的彎號標記共用，
// 同一個彎在表格和地圖同色 → 好認、對得起來。質數步進讓相鄰彎顏色分得開。
export function cornerHue(num: number): number { return (num * 53) % 360 }

// 圈速格式化：57500 → "57.500" / 表頭用
// 先量化到整數毫秒再拆分，避免 toFixed 對秒數二次進位產生 "1:60.000" 之類非法輸出。
export function fmtLap(ms: number): string {
  if (!isFinite(ms) || ms <= 0) return '--:--.---'
  const total = Math.round(ms)
  const m = Math.floor(total / 60000)
  const s = (total - m * 60000) / 1000
  return m > 0 ? `${m}:${s.toFixed(3).padStart(6, '0')}` : s.toFixed(3)
}
