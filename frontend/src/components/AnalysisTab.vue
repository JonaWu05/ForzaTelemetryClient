// 分析分頁：載入一個 replay 檔，幾何切圈 → 圈速表 + 最快圈 vs 比較圈 delta-T + 走線/煞車點疊圖
<script lang="ts" setup>
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import type { Telemetry } from '../types/telemetry'
import { getVehicleName } from '../data/carOrdinals'
import { analyze, buildTrackRef, projectLap, detectCorners, cornerMetrics, cornerInput, vehicleSummary, optimalLap, fmtLap,
  type AnalysisResult, type DeltaPoint, type Corner, type Sample, type Lap, type VehicleSummary, type OptimalResult } from '../composables/useAnalysis'
import { locale } from '../composables/useI18n'
import { THEME } from '../theme'
import AnalysisMap from './AnalysisMap.vue'

const EN = {
  load: 'Load recording', empty: 'Load a recording to analyze laps',
  noLaps: 'No complete laps detected (need a closed circuit lapped at least twice)',
  laps: 'LAPS', lap: 'Lap', time: 'Time', gap: 'Gap', ref: 'REF', cmp: 'CMP',
  delta: 'DELTA-T  (ref vs cmp)', slower: 'slower', faster: 'faster',
  map: 'RACING LINE  ·  brake zones in red', dist: 'distance', start: 'start/finish',
  pickRef: 'R = reference', pickCmp: 'C = compare',
  corners: 'CORNERS  ·  apex speed & time lost vs reference',
  turn: 'Turn', apexRef: 'Apex (ref)', apexCmp: 'Apex (cmp)', dApex: 'ΔApex', dTime: 'Time lost', noCmp: 'pick a compare lap',
  causeBrakeEarly: 'braked early {m}m', causeUnder: 'understeer, low apex', causeOver: 'oversteer, low apex',
  causeApexLow: 'low apex speed', causeThrottleLate: 'late throttle {m}m',
  vehicle: 'VEHICLE  ·  compare lap', tireTemp: 'Tire temp °C', susp: 'Bottoming', balance: 'Balance',
  understeerTag: 'understeer', oversteerTag: 'oversteer', neutralTag: 'neutral',
  potential: 'POTENTIAL  ·  best sectors stitched', theoretical: 'Optimal', actualBest: 'best', gain: 'gain',
  secBest: 'Best', secFrom: 'lap', secSpread: 'Spread',
}
const ZH: typeof EN = {
  load: '載入錄製檔', empty: '載入一個錄製檔開始分析圈速',
  noLaps: '偵測不到完整圈（需要封閉賽道至少繞 2 圈）',
  laps: '圈速', lap: '圈', time: '圈速', gap: '差距', ref: '參考', cmp: '比較',
  delta: 'DELTA-T  時間差（參考圈 vs 比較圈）', slower: '較慢', faster: '較快',
  map: '走線疊圖  ·  紅點為煞車區', dist: '距離', start: '起終點',
  pickRef: 'R = 參考圈', pickCmp: 'C = 比較圈',
  corners: '逐彎分析  ·  Apex 速度與相對參考圈丟失的時間',
  turn: '彎', apexRef: 'Apex(參考)', apexCmp: 'Apex(比較)', dApex: 'ΔApex', dTime: '丟失時間', noCmp: '請選一個比較圈',
  causeBrakeEarly: '煞太早 {m}m', causeUnder: '推頭, apex 慢', causeOver: '甩尾, apex 慢',
  causeApexLow: 'apex 速度低', causeThrottleLate: '出彎油門晚 {m}m',
  vehicle: '車輛狀態  ·  比較圈', tireTemp: '胎溫 °C', susp: '觸底', balance: '轉向傾向',
  understeerTag: '偏推頭', oversteerTag: '偏甩尾', neutralTag: '中性',
  potential: '潛力  ·  各段最佳拼成理論最速圈', theoretical: '理論最速', actualBest: '實際最快', gain: '可省',
  secBest: '最佳', secFrom: '來自', secSpread: '離散',
}
const L = computed(() => locale.value === 'en' ? EN : ZH)

const fileName = ref('')
const carName = ref('')
const frames = ref<Telemetry[]>([])
const result = ref<AnalysisResult | null>(null)
const refIdx = ref(-1)   // laps[] 索引：參考圈（預設最快圈）
const cmpIdx = ref(-1)   // laps[] 索引：比較圈（預設最慢圈）

const refLap = computed<Lap | null>(() => refIdx.value >= 0 ? laps.value[refIdx.value] ?? null : null)
const cmpLap = computed<Lap | null>(() => cmpIdx.value >= 0 ? laps.value[cmpIdx.value] ?? null : null)

const laps = computed(() => result.value?.laps ?? [])
const fastestMs = computed(() => {
  const f = result.value?.fastestLap ?? -1
  return f >= 0 ? laps.value[f].timeMs : 0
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
  // 比較圈預設挑最慢的完整圈（最能看出哪裡掉時間）
  let slow = -1, worst = -1
  r.laps.forEach((l, i) => { if (i !== r.fastestLap && l.timeMs > worst) { worst = l.timeMs; slow = i } })
  cmpIdx.value = slow >= 0 ? slow : r.fastestLap
}


// ── 固定賽道參考 / 投影 / delta-T / 逐彎 ─────────────────────────────────────
// 幾何基準固定用最快圈、速度取各圈平均 → 彎道偵測穩定，不隨 ref/cmp 改變。
// ref/cmp 只決定「拿哪兩圈比數字」，全部投影到這條固定基準線上。
const baseLapIdx = computed(() => result.value?.fastestLap ?? -1)
const trackRef = computed(() =>
  result.value && baseLapIdx.value >= 0 ? buildTrackRef(frames.value, laps.value, baseLapIdx.value) : null)
const refLine = computed(() => trackRef.value?.ref ?? null)

const corners = computed<Corner[]>(() =>
  trackRef.value ? detectCorners(frames.value, trackRef.value.ref, laps.value[baseLapIdx.value], trackRef.value.avgSpeedKmh) : [])

const refSamples = computed<Sample[]>(() =>
  refLine.value && refIdx.value >= 0 ? projectLap(frames.value, refLine.value, laps.value[refIdx.value]) : [])
const cmpSamples = computed<Sample[]>(() =>
  refLine.value && cmpIdx.value >= 0 ? projectLap(frames.value, refLine.value, laps.value[cmpIdx.value]) : [])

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

// 診斷門檻（可調）
const BRAKE_TOL = 8     // 煞車點差(m)：超過視為早/晚煞
const APEX_TOL = 4      // apex 速度差(km/h)
const THR_TOL = 8       // 出彎油門點差(m)
const U_TOL = 0.02      // 轉向平衡門檻(rad)

type Cause = 'brakeEarly' | 'apexUnder' | 'apexOver' | 'apexLow' | 'throttleLate'
interface CornerRow {
  c: Corner; refApex: number; cmpApex: number | null; dApex: number | null; dTimeMs: number | null
  brakeDeltaM: number | null; throttleDeltaM: number | null; causes: Cause[]
}
const cornerRows = computed<CornerRow[]>(() => {
  const rs = refSamples.value, cs = cmpSamples.value
  const hasCmp = cs.length > 0 && cmpIdx.value !== refIdx.value
  return corners.value.map((c) => {
    const rm = cornerMetrics(rs, c)
    const cm = cs.length ? cornerMetrics(cs, c) : null
    const rt = rm?.timeMs ?? null, ct = cm?.timeMs ?? null
    const dApex = rm && cm ? cm.apexKmh - rm.apexKmh : null

    // A：為什麼慢 —— 比 ref/cmp 的煞車點、出彎油門點、轉向平衡
    let brakeDeltaM: number | null = null, throttleDeltaM: number | null = null
    const causes: Cause[] = []
    if (hasCmp) {
      const ri = cornerInput(frames.value, rs, c)
      const ci = cornerInput(frames.value, cs, c)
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
    }
  })
})
// 丟最多時間的彎，表格裡高亮
const worstCorner = computed(() => {
  let idx = -1, worst = 0
  cornerRows.value.forEach((r, i) => { if (r.dTimeMs != null && r.dTimeMs > worst) { worst = r.dTimeMs; idx = i } })
  return idx
})

// C：比較圈的車輛狀態（胎溫 / 觸底 / 轉向傾向）
const vehicle = computed<VehicleSummary | null>(() =>
  cmpLap.value ? vehicleSummary(frames.value, cmpLap.value) : null)

// 理論最速圈 + 一致性（各段取所有圈最快拼起來）
const optimal = computed<OptimalResult | null>(() =>
  refLine.value ? optimalLap(frames.value, refLine.value, laps.value, corners.value) : null)
const mostInconsistent = computed(() => {
  const o = optimal.value; if (!o) return -1
  let idx = -1, worst = 0
  o.sectors.forEach((s, i) => { if (s.spreadMs > worst) { worst = s.spreadMs; idx = i } })
  return idx
})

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
// 整體轉向傾向標籤
function balanceTag(u: number): { text: string; cls: string } {
  if (u > 0.02) return { text: L.value.understeerTag, cls: 'gap-pos' }
  if (u < -0.02) return { text: L.value.oversteerTag, cls: 'gap-neg' }
  return { text: L.value.neutralTag, cls: 'gap-ok' }
}
// 胎溫上色（°C）：冷藍 / 適溫綠 / 偏熱橙 / 過熱紅
function tempColor(t: number): string {
  if (t < 60) return THEME.cold
  if (t > 120) return THEME.danger
  if (t > 100) return THEME.warn
  return THEME.live
}

// ── Canvas 繪製（只剩 delta-T；走線圖交給 AnalysisMap）─────────────────────────
const deltaCanvas = ref<HTMLCanvasElement | null>(null)

function setupCanvas(c: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const ctx = c.getContext('2d'); if (!ctx) return null
  const dpr = window.devicePixelRatio || 1
  const w = c.clientWidth, h = c.clientHeight
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return { ctx, w, h }
}

function drawDelta() {
  const c = deltaCanvas.value; if (!c) return
  const s = setupCanvas(c); if (!s) return
  const { ctx, w, h } = s
  const pts = deltaPts.value
  if (pts.length < 2) return
  const padL = 48, padR = 12, padT = 14, padB = 22
  const plotW = w - padL - padR, plotH = h - padT - padB
  const maxS = pts[pts.length - 1].s || 1
  let maxAbs = 0
  for (const p of pts) maxAbs = Math.max(maxAbs, Math.abs(p.deltaMs))
  maxAbs = Math.max(maxAbs, 200) * 1.1   // 至少 ±0.2s，留 10% 邊
  const x = (sv: number) => padL + (sv / maxS) * plotW
  const y = (dv: number) => padT + plotH / 2 - (dv / maxAbs) * (plotH / 2)

  // 零線 + 格線
  ctx.strokeStyle = THEME.border; ctx.lineWidth = 1
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    const yy = padT + f * plotH
    ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(w - padR, yy); ctx.stroke()
  }
  ctx.strokeStyle = THEME.textMuted; ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.moveTo(padL, y(0)); ctx.lineTo(w - padR, y(0)); ctx.stroke()

  // 軸標籤
  ctx.fillStyle = THEME.dim; ctx.font = '10px Consolas, monospace'
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle'
  ctx.fillText(`+${(maxAbs / 1000).toFixed(2)}s`, padL - 6, padT + 8)
  ctx.fillText('0', padL - 6, y(0))
  ctx.fillText(`-${(maxAbs / 1000).toFixed(2)}s`, padL - 6, padT + plotH - 8)
  ctx.textAlign = 'center'; ctx.textBaseline = 'top'
  ctx.fillText(`${L.value.dist} 0m`, padL + 20, h - 14)
  ctx.fillText(`${Math.round(maxS)}m`, w - padR - 20, h - 14)

  // delta 曲線：填色（慢=暖色在上、快=綠在下）
  ctx.beginPath()
  ctx.moveTo(x(pts[0].s), y(0))
  for (const p of pts) ctx.lineTo(x(p.s), y(p.deltaMs))
  ctx.lineTo(x(pts[pts.length - 1].s), y(0))
  ctx.closePath()
  ctx.fillStyle = 'rgba(255,165,2,0.10)'
  ctx.fill()

  ctx.beginPath()
  for (let i = 0; i < pts.length; i++) {
    const px = x(pts[i].s), py = y(pts[i].deltaMs)
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py)
  }
  ctx.strokeStyle = THEME.warn; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.stroke()

  // 彎道位置：apex 處畫虛線 + 編號
  ctx.font = '9px Consolas, monospace'; ctx.textBaseline = 'top'; ctx.textAlign = 'center'
  ctx.setLineDash([2, 3])
  for (const c of corners.value) {
    const cx = x(c.sApex)
    ctx.strokeStyle = THEME.faint; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(cx, padT); ctx.lineTo(cx, padT + plotH); ctx.stroke()
    ctx.fillStyle = THEME.textSecondary
    ctx.fillText('T' + c.num, cx, padT)
  }
  ctx.setLineDash([])

  // 終點累積差（= 圈速差）標在右上
  const finalDelta = pts[pts.length - 1].deltaMs
  ctx.fillStyle = finalDelta >= 0 ? THEME.danger : THEME.live
  ctx.font = 'bold 12px Consolas, monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'top'
  ctx.fillText(`${finalDelta >= 0 ? '+' : ''}${(finalDelta / 1000).toFixed(3)}s`, w - padR - 4, padT + 2)
}

// 走線圖改用 Leaflet 元件（AnalysisMap）；這裡只負責 delta-T 畫布
function redraw() { nextTick(drawDelta) }
watch([deltaPts, refIdx, cmpIdx], redraw)

// delta-T 畫布在載入檔後才掛載，故用 watch 在它出現時才接 ResizeObserver，
// 否則放大視窗時 canvas 不會重繪、底圖被拉伸而模糊。
let ro: ResizeObserver | null = null
function attachObserver() {
  ro?.disconnect()
  ro = new ResizeObserver(() => redraw())
  if (deltaCanvas.value) ro.observe(deltaCanvas.value)
}
watch(deltaCanvas, attachObserver)
onMounted(attachObserver)
onUnmounted(() => { ro?.disconnect(); ro = null })
</script>

<template>
  <div class="analysis">
    <!-- 工具列 -->
    <div class="toolbar">
      <button class="load-btn" @click="loadFile">📂 {{ L.load }}</button>
      <span v-if="fileName" class="file-info mono">{{ fileName }}</span>
      <span v-if="carName" class="car-info">{{ carName }}</span>
      <span v-if="laps.length" class="hint dim">{{ L.pickRef }} · {{ L.pickCmp }}</span>
    </div>

    <!-- 空狀態 -->
    <div v-if="!frames.length" class="placeholder dim">{{ L.empty }}</div>
    <div v-else-if="!laps.length" class="placeholder dim">{{ L.noLaps }}</div>

    <!-- 主內容 -->
    <div v-else class="grid">
      <!-- 圈速表 -->
      <div class="panel lap-panel">
        <div class="panel-title">{{ L.laps }}</div>
        <div class="lap-table">
          <div class="lap-head mono">
            <span>{{ L.lap }}</span><span>{{ L.time }}</span><span>{{ L.gap }}</span><span class="rc-head">R / C</span>
          </div>
          <div v-for="(lap, i) in laps" :key="i"
            :class="['lap-row mono', { fastest: i === result!.fastestLap, isref: i === refIdx, iscmp: i === cmpIdx }]">
            <span class="lap-num">{{ lap.num }}</span>
            <span>{{ fmtLap(lap.timeMs) }}</span>
            <span :class="lap.timeMs - fastestMs > 1 ? 'gap-pos' : 'gap-ok'">
              {{ i === result!.fastestLap ? '—' : '+' + ((lap.timeMs - fastestMs) / 1000).toFixed(3) }}
            </span>
            <span class="rc">
              <button :class="['rc-btn', 'r', { on: i === refIdx }]" :title="L.ref" @click="refIdx = i">R</button>
              <button :class="['rc-btn', 'c', { on: i === cmpIdx }]" :title="L.cmp" @click="cmpIdx = i">C</button>
            </span>
          </div>
        </div>
      </div>

      <!-- 走線疊圖（主視覺） -->
      <div class="panel map-panel">
        <div class="panel-title map-title">
          <span>{{ L.map }}</span>
          <span class="map-ctrls">
            <select class="lap-sel sel-ref" :value="refIdx"
              @change="refIdx = +($event.target as HTMLSelectElement).value">
              <option v-for="(lap, i) in laps" :key="i" :value="i">{{ L.ref }} · L{{ lap.num }} {{ fmtLap(lap.timeMs) }}</option>
            </select>
            <select class="lap-sel sel-cmp" :value="cmpIdx"
              @change="cmpIdx = +($event.target as HTMLSelectElement).value">
              <option v-for="(lap, i) in laps" :key="i" :value="i">{{ L.cmp }} · L{{ lap.num }} {{ fmtLap(lap.timeMs) }}</option>
            </select>
          </span>
        </div>
        <AnalysisMap :frames="frames" :ref-lap="refLap" :cmp-lap="cmpLap" :corners="corners" :start="result?.start ?? null" />
      </div>

      <!-- 右側分析欄：可捲動，之後新增的分析往這裡疊 -->
      <div class="side">
        <!-- delta-T -->
        <div class="panel chart-panel">
          <div class="panel-title">{{ L.delta }}
            <span class="legend"><span class="sw" :style="{ background: THEME.warn }"></span>{{ L.slower }} ↑ / {{ L.faster }} ↓</span>
          </div>
          <canvas ref="deltaCanvas" class="cv"></canvas>
        </div>

        <!-- 逐彎分析表 -->
        <div class="panel corner-panel">
          <div class="panel-title">{{ L.corners }}</div>
          <div v-if="!corners.length" class="dim corner-empty">—</div>
          <div v-else class="corner-table">
            <div class="corner-head mono">
              <span>{{ L.turn }}</span><span>{{ L.apexRef }}</span><span>{{ L.apexCmp }}</span><span>{{ L.dApex }}</span><span>{{ L.dTime }}</span>
            </div>
            <div v-for="(row, i) in cornerRows" :key="i"
              :class="['corner-entry', { worst: i === worstCorner }]">
              <div class="corner-row mono">
                <span class="t-num">T{{ row.c.num }}<span class="t-dir">{{ row.c.dir }}</span></span>
                <span>{{ Math.round(row.refApex) }}</span>
                <span>{{ row.cmpApex == null ? '–' : Math.round(row.cmpApex) }}</span>
                <span :class="row.dApex == null ? 'gap-ok' : row.dApex < 0 ? 'gap-pos' : 'gap-neg'">
                  {{ row.dApex == null ? '–' : (row.dApex >= 0 ? '+' : '') + Math.round(row.dApex) }}
                </span>
                <span :class="row.dTimeMs == null ? 'gap-ok' : row.dTimeMs > 0 ? 'gap-pos' : 'gap-neg'">
                  {{ row.dTimeMs == null ? L.noCmp : (row.dTimeMs >= 0 ? '+' : '') + (row.dTimeMs / 1000).toFixed(2) + 's' }}
                </span>
              </div>
              <div v-if="causeLabels(row).length" class="corner-cause">
                <span v-for="(txt, j) in causeLabels(row)" :key="j" class="cause-chip">{{ txt }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 理論最速圈 + 一致性 -->
        <div class="panel optimal-panel" v-if="optimal && optimal.sectors.length">
          <div class="panel-title">{{ L.potential }}</div>
          <div class="opt-head mono">
            <span class="opt-theo">{{ L.theoretical }} <b>{{ fmtLap(optimal.theoreticalMs) }}</b></span>
            <span class="opt-sub dim">{{ L.actualBest }} {{ fmtLap(fastestMs) }} · {{ L.gain }}
              <span class="gap-neg">{{ ((fastestMs - optimal.theoreticalMs) / 1000).toFixed(2) }}s</span>
            </span>
          </div>
          <div class="opt-table">
            <div class="opt-row opt-thead mono">
              <span>{{ L.turn }}</span><span>{{ L.secBest }}</span><span>{{ L.secFrom }}</span><span>{{ L.secSpread }}</span>
            </div>
            <div v-for="(s, i) in optimal.sectors" :key="i" :class="['opt-row mono', { worst: i === mostInconsistent }]">
              <span class="t-num">T{{ s.cornerNum }}</span>
              <span>{{ (s.bestMs / 1000).toFixed(2) }}s</span>
              <span class="dim">L{{ s.bestLapNum }}</span>
              <span :class="s.spreadMs > 500 ? 'gap-pos' : 'gap-ok'">±{{ (s.spreadMs / 1000).toFixed(2) }}</span>
            </div>
          </div>
        </div>

        <!-- 車輛狀態（C：胎溫 / 觸底 / 轉向傾向）-->
        <div class="panel vehicle-panel">
          <div class="panel-title">{{ L.vehicle }}</div>
          <div v-if="!vehicle" class="dim corner-empty">{{ L.noCmp }}</div>
          <div v-else class="vehicle-body mono">
            <div class="veh-row">
              <span class="veh-k">{{ L.tireTemp }}</span>
              <span class="tire-grid">
                <span class="tcell" :style="{ color: tempColor(vehicle.tempFL) }">{{ Math.round(vehicle.tempFL) }}</span>
                <span class="tcell" :style="{ color: tempColor(vehicle.tempFR) }">{{ Math.round(vehicle.tempFR) }}</span>
                <span class="tcell" :style="{ color: tempColor(vehicle.tempRL) }">{{ Math.round(vehicle.tempRL) }}</span>
                <span class="tcell" :style="{ color: tempColor(vehicle.tempRR) }">{{ Math.round(vehicle.tempRR) }}</span>
              </span>
            </div>
            <div class="veh-row">
              <span class="veh-k">{{ L.balance }}</span>
              <span :class="balanceTag(vehicle.understeerAvg).cls">{{ balanceTag(vehicle.understeerAvg).text }}</span>
            </div>
            <div class="veh-row">
              <span class="veh-k">{{ L.susp }}</span>
              <span :class="vehicle.bottomingPct > 5 ? 'gap-pos' : 'gap-ok'">{{ vehicle.bottomingPct.toFixed(1) }}%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.analysis { display: flex; flex-direction: column; height: 100%; gap: 12px; }

.toolbar { display: flex; align-items: center; gap: 14px; flex: 0 0 auto; }
.load-btn {
  background: var(--c-border); color: var(--c-accent); border: 1px solid var(--c-border-strong);
  font-weight: 700; font-size: 12px; padding: 7px 14px; border-radius: 6px; cursor: pointer; transition: all .2s;
}
.load-btn:hover { background: var(--c-border-strong); }
.file-info { font-size: 11px; color: var(--c-text-secondary); }
.car-info { font-size: 11px; font-weight: 700; color: var(--c-text-primary); }
.hint { font-size: 10px; margin-left: auto; }

.placeholder { flex: 1; display: flex; align-items: center; justify-content: center; font-size: 13px; }

/* 三欄：圈速表 | 大地圖（主視覺）| 右側可捲動分析欄 */
.grid {
  flex: 1; min-height: 0; display: grid; gap: 12px;
  grid-template-columns: 234px minmax(0, 1.7fr) minmax(320px, 1fr);
  grid-template-rows: minmax(0, 1fr);
  grid-template-areas: "laps map side";
}
.lap-panel { grid-area: laps; display: flex; flex-direction: column; min-height: 0; }
.map-panel { grid-area: map; display: flex; flex-direction: column; min-height: 0; }

/* 右側分析欄：垂直堆疊、整欄可捲動，新分析往下加即可 */
.side { grid-area: side; display: flex; flex-direction: column; gap: 12px; min-height: 0; overflow-y: auto; }
.chart-panel { flex: 0 0 auto; height: 200px; display: flex; flex-direction: column; }
.corner-panel { flex: 1 0 auto; min-height: 190px; display: flex; flex-direction: column; }

.cv { flex: 1; width: 100%; min-height: 0; }

.lap-table { flex: 1; overflow-y: auto; min-height: 0; }
.lap-head, .lap-row {
  display: grid; grid-template-columns: 0.5fr 1.1fr 0.85fr 42px; gap: 4px;
  font-size: 12px; padding: 4px 6px; align-items: center;
}
.lap-head { color: var(--c-dim); font-size: 10px; letter-spacing: 1px; border-bottom: 1px solid var(--c-border); position: sticky; top: 0; background: var(--c-bg-panel); }
.rc-head { text-align: right; }
.lap-row { border-bottom: 1px solid rgba(26,37,53,0.5); border-radius: 4px; }
.lap-row.fastest { color: var(--c-accent); }
.lap-row.isref { box-shadow: inset 2px 0 0 var(--c-info); }
.lap-row.iscmp { box-shadow: inset 2px 0 0 var(--c-warn); }
.lap-row.isref.iscmp { box-shadow: inset 2px 0 0 var(--c-info), inset -2px 0 0 var(--c-warn); }
.lap-num { font-weight: 700; }
/* R / C 選圈按鈕 */
.rc { display: flex; gap: 3px; justify-content: flex-end; }
.rc-btn {
  width: 17px; height: 17px; padding: 0; border-radius: 3px; cursor: pointer; line-height: 1;
  font-size: 9px; font-weight: 900; font-family: 'Consolas', monospace;
  background: var(--c-bg-deep); border: 1px solid var(--c-border); color: var(--c-text-muted);
}
.rc-btn:hover { border-color: var(--c-border-strong); color: var(--c-text-primary); }
.rc-btn.r.on { background: rgba(96,165,250,0.25); border-color: var(--c-info); color: var(--c-info); }
.rc-btn.c.on { background: rgba(255,165,2,0.25); border-color: var(--c-warn); color: var(--c-warn); }
.gap-pos { color: var(--c-danger); }
.gap-neg { color: var(--c-live); }
.gap-ok { color: var(--c-text-muted); }

.legend { font-size: 9px; font-weight: 400; letter-spacing: 0; color: var(--c-dim); margin-left: 10px; display: inline-flex; align-items: center; gap: 4px; }
.sw { width: 8px; height: 8px; border-radius: 2px; display: inline-block; }

/* 路線圖控制列 */
.map-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.map-ctrls { display: flex; align-items: center; gap: 6px; }
.lap-sel {
  background: var(--c-bg-deep); color: var(--c-text-primary); border: 1px solid var(--c-border);
  font-size: 10px; font-family: 'Consolas', monospace; padding: 2px 4px; border-radius: 4px; cursor: pointer;
  letter-spacing: 0; font-weight: 400;
}
.sel-ref { border-left: 2px solid var(--c-info); }
.sel-cmp { border-left: 2px solid var(--c-warn); }

/* 逐彎分析表 */
.corner-empty { padding: 8px; font-size: 12px; }
.corner-table { flex: 1; overflow-y: auto; min-height: 0; }
.corner-head, .corner-row {
  display: grid; grid-template-columns: 1fr 1.2fr 1.2fr 1fr 1.3fr; gap: 6px;
  font-size: 12px; padding: 4px 8px; align-items: center;
}
.corner-head { color: var(--c-dim); font-size: 10px; letter-spacing: 1px; border-bottom: 1px solid var(--c-border); position: sticky; top: 0; background: var(--c-bg-panel); }
.corner-entry { border-bottom: 1px solid rgba(26,37,53,0.5); }
.corner-entry.worst { background: rgba(255,71,87,0.08); box-shadow: inset 2px 0 0 var(--c-danger); }
.t-num { font-weight: 700; color: var(--c-text-primary); display: flex; align-items: baseline; gap: 4px; }
.t-dir { font-size: 9px; font-weight: 700; color: var(--c-dim); }
/* 為什麼慢：診斷 chips */
.corner-cause { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 8px 5px 8px; }
.cause-chip { font-size: 9px; background: rgba(255,165,2,0.14); color: var(--c-warn); padding: 1px 5px; border-radius: 3px; letter-spacing: 0; }

/* 理論最速圈 + 一致性 */
.optimal-panel { flex: 0 0 auto; display: flex; flex-direction: column; }
.opt-head { display: flex; flex-direction: column; gap: 2px; padding: 2px 2px 8px; }
.opt-theo { font-size: 13px; color: var(--c-accent); }
.opt-theo b { font-size: 15px; }
.opt-sub { font-size: 10px; }
.opt-table { display: flex; flex-direction: column; }
.opt-row {
  display: grid; grid-template-columns: 0.7fr 1fr 0.7fr 1fr; gap: 6px;
  font-size: 12px; padding: 3px 6px; align-items: center; border-bottom: 1px solid rgba(26,37,53,0.5);
}
.opt-thead { color: var(--c-dim); font-size: 10px; letter-spacing: 1px; }
.opt-row.worst { background: rgba(255,165,2,0.08); box-shadow: inset 2px 0 0 var(--c-warn); }

/* 車輛狀態（C）*/
.vehicle-panel { flex: 0 0 auto; display: flex; flex-direction: column; }
.vehicle-body { padding: 4px 2px; display: flex; flex-direction: column; gap: 7px; }
.veh-row { display: flex; align-items: center; justify-content: space-between; font-size: 12px; }
.veh-k { color: var(--c-dim); font-size: 10px; letter-spacing: 1px; }
.tire-grid { display: grid; grid-template-columns: 36px 36px; grid-template-rows: auto auto; gap: 2px 8px; text-align: center; }
.tcell { font-weight: 700; font-size: 12px; }
</style>
