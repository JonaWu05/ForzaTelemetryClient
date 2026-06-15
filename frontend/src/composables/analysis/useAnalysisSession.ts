// 分析分頁的「檢視模型」：把載檔、切圈、A/B、賽道鎖定、delta-T、逐彎、走線、
// 車輛狀態、潛力、一致性、同步游標的所有反應式狀態與計算集中在這。
// AnalysisTab.vue 只負責畫面（canvas 繪圖、版面、樣式），邏輯都在這支。
// 純演算法在 useAnalysis.ts；這層是把它們接成 UI 用的 reactive 狀態。
// 每個數字的資料源與公式見 docs/分析數據-資料源與計算公式.md。
import { ref, computed, watch } from 'vue'
import type { Telemetry } from '../../types/telemetry'
import { getVehicleName } from '../../data/carOrdinals'
import {
  analyze, buildTrackRef, projectLap, detectCorners, cornerMetrics, cornerInput, vehicleSummary, optimalLap,
  applyProfile, buildProfile, lapLength, analyzeLine, cornerLines, buildTrace, cornerGear, consistency, cornerHue,
  cleanLaps, geomDtOffset,
  type AnalysisResult, type DeltaPoint, type Corner, type Sample, type Lap, type VehicleSummary,
  type OptimalResult, type TrackProfile, type CornerLine, type TraceChannels, type CornerGear, type Consistency,
} from './useAnalysis'
import { allProfiles, saveProfile, deleteProfile } from './trackProfiles'
import { useAnalysisL } from './analysisI18n'
import { THEME } from '../../theme'

// 診斷門檻（可調）
const BRAKE_TOL = 8     // 煞車點差(m)：超過視為早/晚煞
const APEX_TOL = 4      // apex 速度差(km/h)
const THR_TOL = 8       // 出彎油門點差(m)
const U_TOL = 0.02      // 轉向平衡門檻(rad)

type Cause = 'brakeEarly' | 'apexUnder' | 'apexOver' | 'apexLow' | 'throttleLate'
export interface CornerRow {
  c: Corner; refApex: number; cmpApex: number | null; dApex: number | null; dTimeMs: number | null
  brakeDeltaM: number | null; throttleDeltaM: number | null; causes: Cause[]
  entryRef: number; entryCmp: number | null; exitRef: number; exitCmp: number | null   // 進/出彎速度（三段速）
}

export function useAnalysisSession() {
  const L = useAnalysisL()

  // ── 檔案 / 圈速狀態 ─────────────────────────────────────────────────────────
  const fileName = ref('')
  const carName = ref('')
  const frames = ref<Telemetry[]>([])
  const result = ref<AnalysisResult | null>(null)
  const refIdx = ref(-1)   // laps[] 索引：參考圈（預設最快圈）
  const cmpIdx = ref(-1)   // laps[] 索引：比較圈（A 檔內，預設最慢圈）

  // A/B 調車對比：B = 第二份檔（調車後），投影到 A 的賽道參考線上比
  const framesB = ref<Telemetry[]>([])
  const resultB = ref<AnalysisResult | null>(null)
  const fileNameB = ref('')
  const bLapIdx = ref(-1)   // lapsB[] 索引（預設 B 的最快圈）
  const lapsB = computed(() => resultB.value?.laps ?? [])
  const abMode = computed(() => framesB.value.length > 0 && lapsB.value.length > 0)
  const abSwap = ref(false)   // A/B 模式：true = 改用 B 當參考、A 當比較

  // 參考側 frames/lap：A/B 模式交換後來自 B，否則為 A 內選定的參考圈
  const refFrames = computed(() => (abMode.value && abSwap.value) ? framesB.value : frames.value)
  const refLap = computed<Lap | null>(() =>
    (abMode.value && abSwap.value)
      ? (lapsB.value[bLapIdx.value] ?? null)
      : (refIdx.value >= 0 ? laps.value[refIdx.value] ?? null : null))
  // 比較側 frames/lap：A/B 模式預設 B（交換後變 A）；單檔模式取 A 內的 cmp 圈
  const cmpFrames = computed(() => {
    if (!abMode.value) return frames.value
    return abSwap.value ? frames.value : framesB.value
  })
  const cmpLap = computed<Lap | null>(() => {
    if (!abMode.value) return cmpIdx.value >= 0 ? laps.value[cmpIdx.value] ?? null : null
    return abSwap.value ? (laps.value[refIdx.value] ?? null) : (lapsB.value[bLapIdx.value] ?? null)
  })

  const laps = computed(() => result.value?.laps ?? [])
  const fastestMs = computed(() => {
    const f = result.value?.fastestLap ?? -1
    return f >= 0 ? laps.value[f].timeMs : 0
  })

  // 圈速表：A/B 模式用兩個可折疊群組（A 檔 / B 檔），選圈唯一入口
  const openA = ref(true)
  const openB = ref(true)
  const fastestIdxA = computed(() => result.value?.fastestLap ?? -1)
  const fastestIdxB = computed(() => resultB.value?.fastestLap ?? -1)
  const fastestMsB = computed(() => {
    const f = fastestIdxB.value
    return f >= 0 ? lapsB.value[f]?.timeMs ?? 0 : 0
  })

  async function loadFile() {
    const go = (window as any).go
    if (!go?.main?.App) return
    const path: string = await go.main.App.OpenRecordingDialog('')
    if (!path) return
    const raw: any[] = await go.main.App.LoadRecording(path)
    if (!raw?.length) return
    frames.value = raw as Telemetry[]
    fileName.value = path.split(/[\\/]/).pop() ?? path
    carName.value = getVehicleName(raw[0]?.CarOrdinal ?? 0)

    const r = analyze(frames.value)
    result.value = r
    refIdx.value = r.fastestLap
    // 比較圈預設挑最慢的「乾淨」完整圈（最能看出哪裡掉時間；排除中途重置的 aborted 圈）
    let slow = -1, worst = -1
    r.laps.forEach((l, i) => { if (i !== r.fastestLap && !l.aborted && l.timeMs > worst) { worst = l.timeMs; slow = i } })
    cmpIdx.value = slow >= 0 ? slow : r.fastestLap
  }

  // 載入 B 檔（調車後），取其最快圈當比較對象
  async function loadFileB() {
    const go = (window as any).go
    if (!go?.main?.App) return
    const path: string = await go.main.App.OpenRecordingDialog('')
    if (!path) return
    const raw: any[] = await go.main.App.LoadRecording(path)
    if (!raw?.length) return
    framesB.value = raw as Telemetry[]
    fileNameB.value = path.split(/[\\/]/).pop() ?? path
    const r = analyze(framesB.value)
    resultB.value = r
    bLapIdx.value = r.fastestLap
    abSwap.value = false   // 載入新 B 預設 A 當參考
  }
  function clearB() {
    framesB.value = []; resultB.value = null; fileNameB.value = ''; bLapIdx.value = -1; abSwap.value = false
    openA.value = true; openB.value = true
  }

  // ── 固定賽道參考 / 投影 / delta-T / 逐彎 ─────────────────────────────────────
  // 幾何基準固定用最快圈、速度取各圈平均 → 彎道偵測穩定，不隨 ref/cmp 改變。
  // ref/cmp 只決定「拿哪兩圈比數字」，全部投影到這條固定基準線上。
  const baseLapIdx = computed(() => result.value?.fastestLap ?? -1)
  const trackRef = computed(() =>
    result.value && baseLapIdx.value >= 0 ? buildTrackRef(frames.value, laps.value, baseLapIdx.value) : null)
  const refLine = computed(() => trackRef.value?.ref ?? null)

  // 賽道鎖定：選了設定檔就套它的固定彎（DT 對位），否則走自由偵測
  const activeProfileName = ref('')   // '' = 自由偵測
  const activeProfile = computed<TrackProfile | null>(() =>
    activeProfileName.value ? allProfiles.value.find((p) => p.name === activeProfileName.value) ?? null : null)

  // 玩家圈內 DT 原點(gate 中心) vs 賽道幾何 dt0(起終點線) 的對位偏移：
  // 錄製從半途開始時 findStartPoint 退用「第一個在動的幀」當原點，整圈走線/彎位會偏掉，這裡校正回來。
  const dtOffset = computed(() => {
    const rl = refLine.value, g = activeProfile.value?.geometry, ll = activeProfile.value?.lapLen
    return rl && g && ll ? geomDtOffset(rl, g, ll) : 0
  })

  const corners = computed<Corner[]>(() => {
    const tr = trackRef.value
    if (!tr) return []
    if (activeProfile.value) return applyProfile(tr.ref, activeProfile.value, dtOffset.value)
    return detectCorners(frames.value, tr.ref, laps.value[baseLapIdx.value], tr.avgSpeedKmh, tr.avgLatG)
  })

  // 走線分析（鎖定有真幾何的賽道才有）：分析「比較圈」在每個彎的走線品質
  const lineCornerMap = computed(() => {
    const g = activeProfile.value?.geometry, ll = activeProfile.value?.lapLen
    const m = new Map<number, CornerLine>()
    if (!g || !ll || !cmpLap.value || cmpLap.value.aborted || !corners.value.length) return m
    const line = analyzeLine(cmpFrames.value, cmpLap.value, g, ll, dtOffset.value)
    for (const cl of cornerLines(line, g, corners.value)) m.set(cl.num, cl)
    return m
  })

  // 存成賽道：把目前自由偵測的彎打包成設定檔
  const savingTrack = ref(false)
  const newTrackName = ref('')
  function confirmSaveTrack() {
    const name = newTrackName.value.trim()
    if (!name || !trackRef.value) return
    saveProfile(buildProfile(name, corners.value, lapLength(frames.value, laps.value), result.value?.start ?? null))
    activeProfileName.value = name
    savingTrack.value = false; newTrackName.value = ''
  }
  function removeActiveTrack() {
    if (!activeProfile.value) return
    if (!confirm(L.value.delTrack)) return
    deleteProfile(activeProfile.value.name)
    activeProfileName.value = ''
  }

  const refSamples = computed<Sample[]>(() =>
    refLine.value && refLap.value && !refLap.value.aborted ? projectLap(refFrames.value, refLine.value, refLap.value) : [])
  const cmpSamples = computed<Sample[]>(() =>
    refLine.value && cmpLap.value && !cmpLap.value.aborted ? projectLap(cmpFrames.value, refLine.value, cmpLap.value) : [])

  // 參考圈在每個基準站的時間（支援 ref 不是最快圈時也能正確算 delta-T）
  const refStationTime = computed<Float64Array | null>(() => {
    const tr = trackRef.value, rs = refSamples.value
    if (!tr || !rs.length) return null
    const N = tr.ref.x.length
    const arr = new Float64Array(N).fill(NaN)
    for (const s of rs) arr[s.ri] = s.tMs
    // 沒被命中的站：相鄰已知值線性內插
    let last = -1
    for (let i = 0; i < N; i++) {
      if (!isNaN(arr[i])) {
        if (last >= 0 && i - last > 1) {
          const a = arr[last], b = arr[i]
          for (let j = last + 1; j < i; j++) arr[j] = a + (b - a) * (j - last) / (i - last)
        }
        last = i
      }
    }
    // 頭尾殘缺用最近有效值補
    let fv = arr.findIndex((v) => !isNaN(v))
    if (fv > 0) for (let i = 0; i < fv; i++) arr[i] = arr[fv]
    for (let i = N - 1; i >= 0; i--) { if (!isNaN(arr[i])) { for (let j = i + 1; j < N; j++) arr[j] = arr[i]; break } }
    return arr
  })

  const deltaPts = computed<DeltaPoint[]>(() => {
    const rt = refStationTime.value
    if (!rt) return []
    return cmpSamples.value.map((s) => ({ s: s.s, deltaMs: s.tMs - rt[s.ri] }))
  })

  // 地圖走線上色：比較圈每一幀的「delta 變化率」(ms/幀)，>0=這段在掉時間、<0=在撿時間。
  // 樣本與比較圈的幀一一對應(projectLap 逐幀)，所以這個陣列直接對齊地圖畫的那條線。
  const cmpLoss = computed<number[] | null>(() => {
    const rt = refStationTime.value, cs = cmpSamples.value
    if (!rt || cs.length < 2) return null
    const delta = cs.map((s) => s.tMs - rt[s.ri])
    const W = 6   // 前後各 6 幀算斜率，濾掉逐幀雜訊不讓顏色亂跳
    const out = new Array(delta.length)
    for (let i = 0; i < delta.length; i++) {
      const a = Math.max(0, i - W), b = Math.min(delta.length - 1, i + W)
      out[i] = (delta[b] - delta[a]) / (b - a || 1)
    }
    return out
  })

  // 多通道數據曲線：ref/cmp 各攤成車速/油門煞車/檔位通道，沿賽道距離對齊
  const traceRef = computed<TraceChannels | null>(() =>
    refSamples.value.length ? buildTrace(refFrames.value, refSamples.value) : null)
  const traceCmp = computed<TraceChannels | null>(() =>
    cmpSamples.value.length ? buildTrace(cmpFrames.value, cmpSamples.value) : null)

  // 逐彎檔位/轉速/換檔：ref 與 cmp 各算一份
  const cornerGearMap = computed(() => {
    const m = new Map<number, { ref: CornerGear | null; cmp: CornerGear | null }>()
    const rs = refSamples.value, cs = cmpSamples.value
    for (const c of corners.value) {
      m.set(c.num, {
        ref: rs.length ? cornerGear(refFrames.value, rs, c) : null,
        cmp: cs.length ? cornerGear(cmpFrames.value, cs, c) : null,
      })
    }
    return m
  })

  // 一致性：用「比較側那檔」的所有完整圈算逐圈穩定度
  const cons = computed<Consistency | null>(() => {
    const laps2 = cleanLaps((abMode.value && !abSwap.value) ? lapsB.value : laps.value)
    return laps2.length ? consistency(laps2) : null
  })

  // ── 滑鼠同步游標：hover delta-T / 數據曲線 → 兩圖同位置畫線、地圖標點、浮出讀數 ──
  const hoverS = ref<number | null>(null)         // 游標所在的賽道距離(m)，null = 沒在 hover
  const hoverChart = ref<'delta' | 'trace' | null>(null)
  const hoverPx = ref(0)                          // 游標在畫布上的 x 像素（定位 readout）
  // 游標處的各通道讀數（取最近樣本）
  const hoverInfo = computed(() => {
    const s = hoverS.value; if (s == null) return null
    const pick = (t: TraceChannels | null) => {
      if (!t || !t.s.length) return null
      let bi = 0, bd = Infinity
      for (let i = 0; i < t.s.length; i++) { const d = Math.abs(t.s[i] - s); if (d < bd) { bd = d; bi = i } }
      return { speed: t.speed[bi], thr: t.throttle[bi], brk: t.brake[bi], gear: t.gear[bi] }
    }
    let dms: number | null = null
    const dp = deltaPts.value
    if (dp.length) { let bi = 0, bd = Infinity; for (let i = 0; i < dp.length; i++) { const d = Math.abs(dp[i].s - s); if (d < bd) { bd = d; bi = i } } dms = dp[bi].deltaMs }
    const c = pick(traceCmp.value), r = pick(traceRef.value)
    const main = c ?? r                       // 比較圈優先；單圈模式退回參考圈
    if (!main) return null
    return { main, refSpeed: (c && r) ? r.speed : null, dms }
  })
  // 游標對應的賽道座標（給地圖標點，沿固定基準線找最近站）
  const hoverPos = computed(() => {
    const s = hoverS.value, rl = refLine.value
    if (s == null || !rl || !rl.s.length) return null
    let bi = 0, bd = Infinity
    for (let i = 0; i < rl.s.length; i++) { const d = Math.abs(rl.s[i] - s); if (d < bd) { bd = d; bi = i } }
    return { x: rl.x[bi], z: rl.z[bi] }
  })

  // ── 逐彎分析（含「為什麼慢」診斷與三段速）─────────────────────────────────
  const cornerRows = computed<CornerRow[]>(() => {
    const rs = refSamples.value, cs = cmpSamples.value
    const hasCmp = cs.length > 0 && (abMode.value || cmpIdx.value !== refIdx.value)
    return corners.value.map((c) => {
      const rm = cornerMetrics(rs, c)
      const cm = cs.length ? cornerMetrics(cs, c) : null
      const rt = rm?.timeMs ?? null, ct = cm?.timeMs ?? null
      const dApex = rm && cm ? cm.apexKmh - rm.apexKmh : null

      // 為什麼慢 —— 比 ref/cmp 的煞車點、出彎油門點、轉向平衡
      let brakeDeltaM: number | null = null, throttleDeltaM: number | null = null
      const causes: Cause[] = []
      if (hasCmp) {
        const ri = cornerInput(refFrames.value, rs, c)
        const ci = cornerInput(cmpFrames.value, cs, c)
        if (ri.brakeS != null && ci.brakeS != null) brakeDeltaM = ci.brakeS - ri.brakeS
        if (ri.throttleS != null && ci.throttleS != null) throttleDeltaM = ci.throttleS - ri.throttleS
        // 只在這個彎確實掉時間時才標原因
        if (ct != null && rt != null && ct - rt > 30) {
          if (brakeDeltaM != null && brakeDeltaM < -BRAKE_TOL) causes.push('brakeEarly')
          if (dApex != null && dApex < -APEX_TOL) {
            causes.push(ci.understeer > U_TOL ? 'apexUnder' : ci.understeer < -U_TOL ? 'apexOver' : 'apexLow')
          }
          if (throttleDeltaM != null && throttleDeltaM > THR_TOL) causes.push('throttleLate')
        }
      }
      return {
        c, refApex: rm?.apexKmh ?? NaN, cmpApex: cm?.apexKmh ?? null, dApex,
        dTimeMs: rt != null && ct != null ? ct - rt : null,
        brakeDeltaM, throttleDeltaM, causes,
        entryRef: rm?.entryKmh ?? NaN, entryCmp: cm?.entryKmh ?? null,
        exitRef: rm?.exitKmh ?? NaN, exitCmp: cm?.exitKmh ?? null,
      }
    })
  })
  // 丟最多時間的彎，表格裡高亮
  const worstCorner = computed(() => {
    let idx = -1, worst = 0
    cornerRows.value.forEach((r, i) => { if (r.dTimeMs != null && r.dTimeMs > worst) { worst = r.dTimeMs; idx = i } })
    return idx
  })

  // 逐彎細節（原因/走線/檔位 chips）預設收起，一行一彎；點開才看。
  // 換檔案/換比較圈時，自動只展開「丟最多時間」那個彎，焦點跟著最該看的地方走。
  const openCorners = ref<Set<number>>(new Set())
  watch(worstCorner, (idx) => {
    const num = idx >= 0 ? cornerRows.value[idx]?.c.num : undefined
    openCorners.value = new Set(num != null ? [num] : [])
  }, { immediate: true })
  function toggleCorner(num: number) {
    const s = new Set(openCorners.value)
    s.has(num) ? s.delete(num) : s.add(num)
    openCorners.value = s
  }
  function cornerOpen(num: number): boolean { return openCorners.value.has(num) }
  const allCornersOpen = computed(() => corners.value.length > 0 && corners.value.every((c) => openCorners.value.has(c.num)))
  function toggleAllCorners() {
    openCorners.value = allCornersOpen.value ? new Set() : new Set(corners.value.map((c) => c.num))
  }
  // 點某個彎：展開/收合細節，同時把地圖縮放到那個彎
  const focusedCorner = ref<Corner | null>(null)
  function onCornerClick(c: Corner) {
    toggleCorner(c.num)
    focusedCorner.value = c
  }

  // 車輛狀態調車對比：參考圈 vs 比較圈各算一份
  const vehicleRef = computed<VehicleSummary | null>(() =>
    refLap.value ? vehicleSummary(refFrames.value, refLap.value) : null)
  const vehicleCmp = computed<VehicleSummary | null>(() =>
    cmpLap.value ? vehicleSummary(cmpFrames.value, cmpLap.value) : null)
  // 兩圈是否真的不同(同一圈就不顯示對比欄)
  const vehHasCmp = computed(() => abMode.value || (cmpIdx.value !== refIdx.value))
  const refTag = computed(() => abMode.value ? (abSwap.value ? 'B' : 'A') : 'R')
  const cmpTag = computed(() => abMode.value ? (abSwap.value ? 'A' : 'B') : 'C')

  // 理論最速圈 + 一致性（各段取所有圈最快拼起來）
  const optimal = computed<OptimalResult | null>(() =>
    refLine.value ? optimalLap(frames.value, refLine.value, cleanLaps(laps.value), corners.value) : null)
  const mostInconsistent = computed(() => {
    const o = optimal.value; if (!o) return -1
    let idx = -1, worst = 0
    o.sectors.forEach((s, i) => { if (s.spreadMs > worst) { worst = s.spreadMs; idx = i } })
    return idx
  })
  // 最不穩的彎：取離散度最大的前幾個（用理論最速圈算出的逐段 spread）
  const unstableCorners = computed(() => {
    const o = optimal.value; if (!o) return []
    return [...o.sectors].filter((s) => s.spreadMs > 0).sort((a, b) => b.spreadMs - a.spreadMs).slice(0, 3)
  })

  // ── 模板用的小工具（在地化文字 / 上色 / 格式化）──────────────────────────────
  // 壞圈 ⚠ 的 tooltip：原因 + 進圈第幾秒（例：「圈內 55.9s 處：距離計數器歸位 — 已排除分析」）
  function abortTip(lap: Lap): string {
    const a = lap.abortInfo
    if (!a) return ''
    const why = a.kind === 'teleport' ? L.value.abortTeleport : L.value.abortReset
    return L.value.abortedAt.replace('{s}', (a.atMs / 1000).toFixed(1)).replace('{why}', why)
  }

  // 把彎道診斷碼轉成在地化文字
  function causeLabels(row: CornerRow): string[] {
    return row.causes.map((c) => {
      switch (c) {
        case 'brakeEarly': return L.value.causeBrakeEarly.replace('{m}', String(Math.round(-(row.brakeDeltaM ?? 0))))
        case 'apexUnder': return L.value.causeUnder
        case 'apexOver': return L.value.causeOver
        case 'apexLow': return L.value.causeApexLow
        case 'throttleLate': return L.value.causeThrottleLate.replace('{m}', String(Math.round(row.throttleDeltaM ?? 0)))
      }
    })
  }
  // 走線：某個彎的走線品質（比較圈）
  function lineFor(num: number): CornerLine | undefined { return lineCornerMap.value.get(num) }
  // 檔位/轉速：某個彎的比較圈檔位資訊
  function gearFor(num: number) { return cornerGearMap.value.get(num) }
  // 三段速：比較圈某段比參考圈快/慢上色（速度越高越好 → 慢=紅、快=綠）
  function segCls(refV: number, cmpV: number | null): string {
    if (cmpV == null || isNaN(refV)) return 'gap-ok'
    if (cmpV < refV - 1) return 'gap-pos'   // 慢 = 紅
    if (cmpV > refV + 1) return 'gap-neg'   // 快 = 綠
    return 'gap-ok'
  }
  function apexClipCls(m: number): string {
    if (m < 1) return 'clip-good'    // 切到 apex
    if (m > 2.5) return 'clip-miss'  // 沒吃到
    return 'clip-ok'
  }
  // 轉向平衡標籤（rad → 推頭/中性/甩尾）
  function balanceTag(u: number): { text: string; cls: string } {
    if (u > 0.02) return { text: L.value.understeerTag, cls: 'gap-pos' }
    if (u < -0.02) return { text: L.value.oversteerTag, cls: 'gap-neg' }
    return { text: L.value.neutralTag, cls: 'gap-ok' }
  }
  // 調車對比：某指標 ref→cmp 的變化量上色（goodDown=true 表示變小才是好）
  function deltaCls(d: number, goodDown: boolean, tol = 0.05): string {
    if (Math.abs(d) < tol) return 'gap-ok'
    return (d < 0) === goodDown ? 'gap-neg' : 'gap-pos'   // gap-neg=綠(好)、gap-pos=紅(差)
  }
  function fmtPct(p: number): string { return p.toFixed(0) + '%' }
  function fmtDelta(d: number, unit = '', dp = 0): string {
    return (d >= 0 ? '+' : '') + d.toFixed(dp) + unit
  }
  // 胎溫上色（°C）：冷藍 / 適溫綠 / 偏熱橙 / 過熱紅
  function tempColor(t: number): string {
    if (t < 60) return THEME.cold
    if (t > 120) return THEME.danger
    if (t > 100) return THEME.warn
    return THEME.live
  }
  // 一致性散布點：把一圈圈速映射到 best→worst 之間的水平位置(%)，越靠左越快
  function consPos(ms: number): number {
    const c = cons.value; if (!c) return 0
    const span = c.worstMs - c.bestMs
    return span > 0 ? ((ms - c.bestMs) / span) * 100 : 0
  }
  // 彎號色塊配色（與地圖標記同色相）
  function badgeStyle(num: number) {
    const h = cornerHue(num)
    return { background: `hsl(${h} 55% 20%)`, borderColor: `hsl(${h} 70% 50%)`, color: `hsl(${h} 85% 78%)` }
  }
  // 收合列的走線狀態小點：綠=切到+用滿、橙=沒吃到/太保守、紅=出界（需鎖定有真幾何的賽道）
  function lineDot(num: number): string {
    const l = lineFor(num); if (!l) return ''
    if (l.offCount > 0) return 'dot-bad'
    const a = l.apexClipM, e = l.exitOutM
    if ((isFinite(a) && a > 2.5) || (isFinite(e) && e > 2.5)) return 'dot-warn'
    if (isFinite(a) && a < 1 && isFinite(e) && e < 1) return 'dot-good'
    return 'dot-ok'
  }

  return {
    L,
    // 檔案 / 圈速
    fileName, carName, frames, result, refIdx, cmpIdx, laps, fastestMs,
    framesB, resultB, fileNameB, bLapIdx, lapsB, abMode, abSwap,
    refFrames, refLap, cmpFrames, cmpLap, openA, openB, fastestIdxA, fastestIdxB, fastestMsB,
    loadFile, loadFileB, clearB,
    // 賽道鎖定
    activeProfileName, activeProfile, savingTrack, newTrackName, confirmSaveTrack, removeActiveTrack,
    // 分析資料
    refLine, corners, refSamples, cmpSamples, deltaPts, cmpLoss, traceRef, traceCmp,
    lineCornerMap, cornerGearMap, cons,
    // 逐彎
    cornerRows, worstCorner, openCorners, toggleCorner, cornerOpen, allCornersOpen, toggleAllCorners,
    focusedCorner, onCornerClick,
    // 同步游標
    hoverS, hoverChart, hoverPx, hoverInfo, hoverPos,
    // 車輛 / 潛力 / 一致性
    vehicleRef, vehicleCmp, vehHasCmp, refTag, cmpTag, optimal, mostInconsistent, unstableCorners,
    // 模板小工具
    causeLabels, lineFor, gearFor, segCls, apexClipCls, balanceTag, deltaCls, fmtPct, fmtDelta, tempColor, consPos,
    badgeStyle, lineDot, abortTip,
  }
}
