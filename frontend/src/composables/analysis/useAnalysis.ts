// Replay 圈速分析引擎（純函式，吃整段 frames）
//
// FH6 在漫遊封閉計時賽不回傳 LapNumber/CurrentLap，所以這裡完全靠座標幾何切圈：
//  1. 用 DistanceTraveled 由負穿 0 的那一幀，定出「真正的起跑/終點線」位置
//  2. 每次車子離場後再進入起點線半徑內，取最近點當作過線 → 切圈
//  3. 計時一律用 TimestampMS（毫秒、單調遞增），不用壞掉的 DistanceTraveled 當距離
//  4. delta-T 用「滑動視窗最近點投影」把比較圈對齊到參考圈，算出每個賽道位置的時間差
import type { Telemetry } from '../../types/telemetry'

export interface Lap {
  num: number          // 1-based 圈號
  startFrame: number   // frames[] 起始索引（含）
  endFrame: number     // frames[] 結束索引（含，即過終點線那一幀）
  timeMs: number       // 圈速（毫秒）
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
  geometry?: TrackGeometry       // 有邊界檔的官方賽道才有真幾何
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
const OUTLIER_MUL = 1.5  // 圈速 > 最快圈×此倍數視為壞圈（衝出/重置），不納入平均

function dist2(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx, dz = az - bz
  return dx * dx + dz * dz
}

// 找真正的起跑/終點線。優先序：
//  1. DistanceTraveled 由負穿到 0（待命區→起跑線，正式起跑那份）
//  2. DistanceTraveled 驟降重置回 ~0（從 out-lap 中途才開始錄、沒有負值那段；
//     每圈過起終點線 DT 會歸零，重置點與負穿 0 是同一條線）
//  3. 都沒有（自由行駛）就退而用第一個明顯在動的幀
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

export function analyze(frames: Telemetry[]): AnalysisResult {
  const start = findStartPoint(frames)
  if (!start || frames.length < 2) return { start, laps: [], fastestLap: -1 }

  const sx = start.x, sz = start.z
  const r2 = GATE_R * GATE_R, away2 = AWAY_D * AWAY_D

  // 掃描每次「離場後再進入起點線半徑」的造訪，取造訪中離起點最近的幀當過線點
  const crossFrames: number[] = []
  let away = false, inVisit = false, bestI = -1, bestD = Infinity
  for (let i = start.frame; i < frames.length; i++) {
    const d = dist2(frames[i].PositionX, frames[i].PositionZ, sx, sz)
    if (d > away2) away = true
    if (away && d < r2) {
      inVisit = true
      if (d < bestD) { bestD = d; bestI = i }
    } else if (inVisit) {
      crossFrames.push(bestI)
      inVisit = false; bestD = Infinity; bestI = -1; away = false
    }
  }
  if (inVisit && bestI >= 0) crossFrames.push(bestI)

  // 圈 = [前一過線點, 下一過線點)；第一圈從 start.frame 起算
  const bounds = [start.frame, ...crossFrames]
  const laps: Lap[] = []
  for (let k = 0; k < bounds.length - 1; k++) {
    const sf = bounds[k], ef = bounds[k + 1]
    laps.push({ num: k + 1, startFrame: sf, endFrame: ef, timeMs: frames[ef].TimestampMS - frames[sf].TimestampMS })
  }

  let fastestLap = -1, best = Infinity
  laps.forEach((l, i) => { if (l.timeMs < best) { best = l.timeMs; fastestLap = i } })

  return { start, laps, fastestLap }
}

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
  // 壞圈（衝出/重置，圈速遠慢於最快圈）不納入平均，免得汙染速度/橫向 G 曲線
  const fastestMs = Math.min(...laps.map((l) => l.timeMs))
  const sum = new Float64Array(N), cnt = new Float64Array(N), gsum = new Float64Array(N)
  for (let li = 0; li < laps.length; li++) {
    if (laps[li].timeMs > fastestMs * OUTLIER_MUL) continue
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
export function applyProfile(ref: RefLine, profile: TrackProfile): Corner[] {
  const nearest = (dtVal: number): number => {
    let bi = 0, bd = Infinity
    for (let i = 0; i < ref.dt.length; i++) {
      const d = Math.abs(ref.dt[i] - dtVal)
      if (d < bd) { bd = d; bi = i }
    }
    return bi
  }
  return profile.corners.map((pc, idx) => {
    const ei = nearest(pc.dtEnter), ai = nearest(pc.dtApex), xi = nearest(pc.dtExit)
    return {
      num: idx + 1, dir: pc.dir,
      sEnter: ref.s[ei], sApex: ref.s[ai], sExit: ref.s[xi],
      dtEnter: pc.dtEnter, dtApex: pc.dtApex, dtExit: pc.dtExit,
      apexX: ref.x[ai], apexZ: ref.z[ai],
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

// ── C：整圈車輛狀態（胎溫平衡 / 懸吊觸底 / 整體轉向傾向）──────────────────────
export interface VehicleSummary {
  tempFL: number; tempFR: number; tempRL: number; tempRR: number
  bottomingPct: number  // 任一輪懸吊接近全壓縮（觸底）的時間比例 %
  understeerAvg: number // 全圈彎中平均 |前SA|-|後SA|，>0 偏推頭
}

export function vehicleSummary(frames: Telemetry[], lap: Lap): VehicleSummary {
  let fl = 0, fr = 0, rl = 0, rr = 0, n = 0, bottom = 0, usum = 0, un = 0
  for (let i = lap.startFrame; i <= lap.endFrame; i++) {
    const f = frames[i]
    fl += f.TireTempFL; fr += f.TireTempFR; rl += f.TireTempRL; rr += f.TireTempRR; n++
    // Forza NormSuspTravel：1.0 = 全壓縮，接近 1 視為觸底
    if (Math.max(f.NormSuspTravelFL, f.NormSuspTravelFR, f.NormSuspTravelRL, f.NormSuspTravelRR) > 0.92) bottom++
    // 只在明顯轉向時(|橫向G|>4 m/s²)計入平衡
    if (Math.abs(f.AccelerationX) > 4) {
      usum += (Math.abs(f.TireSlipAngleFL) + Math.abs(f.TireSlipAngleFR)) / 2 - (Math.abs(f.TireSlipAngleRL) + Math.abs(f.TireSlipAngleRR)) / 2
      un++
    }
  }
  return { tempFL: fl / n, tempFR: fr / n, tempRL: rl / n, tempRR: rr / n, bottomingPct: n ? 100 * bottom / n : 0, understeerAvg: un ? usum / un : 0 }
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

function sectorTime(samples: Sample[], s0: number, s1: number): number {
  let tIn = NaN, tOut = NaN
  for (const s of samples) {
    if (s.s >= s0 && s.s <= s1) {
      if (isNaN(tIn)) tIn = s.tMs
      tOut = s.tMs
    }
  }
  return isNaN(tIn) ? Infinity : tOut - tIn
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

// 圈速格式化：57500 → "57.500" / 表頭用
export function fmtLap(ms: number): string {
  if (!isFinite(ms) || ms <= 0) return '--:--.---'
  const totalSec = ms / 1000
  const m = Math.floor(totalSec / 60)
  const s = totalSec - m * 60
  return m > 0 ? `${m}:${s.toFixed(3).padStart(6, '0')}` : s.toFixed(3)
}
