// 分析分頁的「畫面層」：版面、canvas 繪圖(delta-T + 數據曲線)、面板折疊。
//   所有分析狀態與計算在 useAnalysisSession（這支只是把它接到 template 與畫布）；
//   文案在 analysisI18n；純演算法在 useAnalysis；走線地圖在 AnalysisMap。
//   流程：載入 replay → 圈速表選 ref/cmp（或載第二份做 A/B）→ delta-T / 逐彎 / 走線 / 車輛 / 潛力 / 一致性。
<script lang="ts" setup>
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { fmtLap, type TraceChannels } from '../../composables/analysis/useAnalysis'
import { trackProfiles, officialProfiles, isOfficial, openTracksFolder, loadTrackProfiles } from '../../composables/analysis/trackProfiles'
import { THEME } from '../../theme'
import { useAnalysisSession } from '../../composables/analysis/useAnalysisSession'
import AnalysisMap from './AnalysisMap.vue'

// 所有分析狀態與計算都在 useAnalysisSession；這支元件只管畫面（canvas 繪圖、版面、樣式）
const {
  L,
  fileName, carName, frames, result, refIdx, cmpIdx, laps, fastestMs,
  fileNameB, bLapIdx, lapsB, abMode, abSwap,
  refFrames, refLap, cmpFrames, cmpLap, openA, openB, fastestIdxA, fastestIdxB, fastestMsB,
  loadFile, loadFileB, clearB,
  activeProfileName, activeProfile, savingTrack, newTrackName, confirmSaveTrack, removeActiveTrack,
  corners, deltaPts, cmpLoss, traceRef, traceCmp, cons,
  cornerRows, worstCorner, cornerOpen, allCornersOpen, toggleAllCorners, focusedCorner, onCornerClick,
  hoverS, hoverChart, hoverPx, hoverInfo, hoverPos,
  vehicleRef, vehicleCmp, vehHasCmp, refTag, cmpTag, optimal, mostInconsistent, unstableCorners,
  causeLabels, lineFor, gearFor, segCls, apexClipCls, balanceTag, deltaCls, fmtPct, fmtDelta, tempColor, consPos,
  badgeStyle, lineDot, abortTip,
} = useAnalysisSession()


// 右側分析欄：每個面板可折疊，狀態存 localStorage（重開也記得）。
// 預設只展開最常看的 delta-T + 逐彎，其餘收合 → 一進來不擁擠。
const PANEL_KEY = 'analysis.panels'

// 設定檔版本號
const PANELS_VER = 1 

const defaultPanels: Record<string, boolean> = { delta: true, trace: false, corners: true, optimal: false, cons: false, vehicle: false }
function loadPanels(): Record<string, boolean> {
  try {
    const saved = JSON.parse(localStorage.getItem(PANEL_KEY) || 'null')
    if (saved && saved.v === PANELS_VER && saved.panels) {
      return { ...defaultPanels, ...saved.panels }   // 合併：之後新增的面板鍵會自動取預設值
    }
  } catch { /* 解析失敗 → 用預設 */ }
  return { ...defaultPanels }
}
const openPanel = ref<Record<string, boolean>>(loadPanels())
function savePanels() {
  try { localStorage.setItem(PANEL_KEY, JSON.stringify({ v: PANELS_VER, panels: openPanel.value })) }
  catch { /* 隱私模式忽略 */ }
}
function togglePanel(k: string) {
  openPanel.value[k] = !openPanel.value[k]
  savePanels()
  if ((k === 'delta' || k === 'trace') && openPanel.value[k]) redraw()   // 展開後畫布才有尺寸，補畫一次
}

// ── Canvas 繪製（delta-T + 數據曲線；走線圖交給 AnalysisMap）────────────────────
const deltaCanvas = ref<HTMLCanvasElement | null>(null)
const traceCanvas = ref<HTMLCanvasElement | null>(null)
// 游標 overlay：游標線獨立一層畫布，hover 時只清空+畫一條線，不必重畫點數很多的底圖
const deltaCursorCanvas = ref<HTMLCanvasElement | null>(null)
const traceCursorCanvas = ref<HTMLCanvasElement | null>(null)
// 每張圖的繪圖座標（畫圖時記下：hover 反推賽道距離 s、游標畫線的 x 與上下緣 y0/y1）
type ChartGeo = { padL: number; plotW: number; maxS: number; y0: number; y1: number }
let deltaGeo: ChartGeo | null = null
let traceGeo: ChartGeo | null = null
function onChartMove(e: MouseEvent, which: 'delta' | 'trace') {
  const geo = which === 'delta' ? deltaGeo : traceGeo
  if (!geo || geo.plotW <= 0) return
  const x = e.offsetX
  hoverS.value = Math.max(0, Math.min(geo.maxS, (x - geo.padL) / geo.plotW * geo.maxS))
  hoverChart.value = which; hoverPx.value = x
}
function onChartLeave() { hoverS.value = null; hoverChart.value = null }

function setupCanvas(c: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const ctx = c.getContext('2d'); if (!ctx) return null
  const w = c.clientWidth, h = c.clientHeight
  if (!w || !h) return null   // 面板收合(display:none)→寬高 0，整個跳過繪製，不白做工
  const dpr = window.devicePixelRatio || 1
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return { ctx, w, h }
}

// 以「像素欄」min/max 抽樣：把 N 點縮到 ~2×plotW（每欄取最小+最大值，保留尖峰，
// 如煞車點放、速度低谷），畫的點數與螢幕寬度掛鉤而非取樣率。只在底圖重畫時跑（非 hover）。
function decimateMinMax(n: number, getS: (i: number) => number, getV: (i: number) => number,
                       X: (s: number) => number, plotW: number): { s: number; v: number }[] {
  const out: { s: number; v: number }[] = []
  if (n <= 0) return out
  if (n <= plotW * 2) { for (let i = 0; i < n; i++) out.push({ s: getS(i), v: getV(i) }); return out }
  let curCol = -2, minI = 0, maxI = 0
  const flush = () => {
    const a = Math.min(minI, maxI), b = Math.max(minI, maxI)   // 依 x 先後輸出，保留垂直跨度
    out.push({ s: getS(a), v: getV(a) })
    if (b !== a) out.push({ s: getS(b), v: getV(b) })
  }
  for (let i = 0; i < n; i++) {
    const col = Math.floor(X(getS(i)))
    if (col !== curCol) {
      if (curCol !== -2) flush()
      curCol = col; minI = i; maxI = i
    } else {
      const v = getV(i)
      if (v < getV(minI)) minI = i
      if (v > getV(maxI)) maxI = i
    }
  }
  flush()
  return out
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
  deltaGeo = { padL, plotW, maxS, y0: padT, y1: padT + plotH }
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

  // 抽樣到螢幕寬度後再畫（fill 與 stroke 共用同一組點）
  const dp = decimateMinMax(pts.length, (i) => pts[i].s, (i) => pts[i].deltaMs, x, plotW)

  // delta 曲線：填色（慢=暖色在上、快=綠在下）
  ctx.beginPath()
  ctx.moveTo(x(dp[0].s), y(0))
  for (const p of dp) ctx.lineTo(x(p.s), y(p.v))
  ctx.lineTo(x(dp[dp.length - 1].s), y(0))
  ctx.closePath()
  ctx.fillStyle = 'rgba(255,165,2,0.10)'
  ctx.fill()

  ctx.beginPath()
  for (let i = 0; i < dp.length; i++) {
    const px = x(dp[i].s), py = y(dp[i].v)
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

  // 游標線改由 overlay canvas 畫（drawCursors），底圖不再隨 hover 重畫
}

// 多通道數據曲線：三個帶（車速 / 油門煞車 / 檔位），ref 藍 cmp 橙，共用賽道距離橫軸。
// 跟 delta-T 一樣畫 T 虛線對齊 —— delta-T 看「哪裡掉時間」，這裡看「車當下在幹嘛」。
function drawTrace() {
  const c = traceCanvas.value; if (!c) return
  const setup = setupCanvas(c); if (!setup) return
  const { ctx, w, h } = setup
  const A = traceRef.value, B = traceCmp.value
  const main = (B && B.s.length) ? B : A
  if (!main || main.s.length < 2) return

  const padL = 34, padR = 10, padT = 8, padB = 14, gap = 7
  const plotW = w - padL - padR
  const totalH = h - padT - padB
  const hSpeed = totalH * 0.42, hPedal = totalH * 0.32, hGear = totalH - hSpeed - hPedal - gap * 2
  const ySpeedTop = padT, yPedalTop = ySpeedTop + hSpeed + gap, yGearTop = yPedalTop + hPedal + gap
  const maxS = main.s[main.s.length - 1] || 1
  traceGeo = { padL, plotW, maxS, y0: ySpeedTop, y1: yGearTop + hGear }
  const X = (sv: number) => padL + (sv / maxS) * plotW

  // 車速軸範圍（兩條一起取，對齊 20 的整數）
  let smin = Infinity, smax = -Infinity
  for (const t of [A, B]) if (t) for (const v of t.speed) { if (v < smin) smin = v; if (v > smax) smax = v }
  if (!isFinite(smin)) { smin = 0; smax = 1 }
  smin = Math.floor(smin / 20) * 20; smax = Math.ceil(smax / 20) * 20
  const Yspeed = (v: number) => ySpeedTop + hSpeed - ((v - smin) / Math.max(1, smax - smin)) * hSpeed
  const Ypedal = (v: number) => yPedalTop + hPedal - (v / 100) * hPedal
  // 檔位軸（1..最高檔）
  let gmax = 1
  for (const t of [A, B]) if (t) for (const v of t.gear) if (v > 0 && v <= 10 && v > gmax) gmax = v
  const Ygear = (g: number) => yGearTop + hGear - ((g - 0.5) / (gmax)) * hGear

  // 通用折線
  const line = (t: TraceChannels, ch: number[], Y: (v: number) => number, color: string, width: number, alpha: number, step = false) => {
    ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'
    ctx.beginPath()
    if (step) {
      // 階梯（檔位）：值分段常數，空檔斷線。換檔少，維持逐點掃描即可
      let started = false, py = 0
      for (let i = 0; i < t.s.length; i++) {
        const v = ch[i]
        if (v <= 0 || v > 10) { started = false; continue }  // 空檔不連線
        const px = X(t.s[i]), y = Y(v)
        if (!started) { ctx.moveTo(px, y); started = true }
        else { ctx.lineTo(px, py); ctx.lineTo(px, y) }  // 先平移再升降
        py = y
      }
    } else {
      // 連續通道（車速/油門/煞車）：抽樣到螢幕寬度，點數與取樣率脫鉤
      const dp = decimateMinMax(t.s.length, (i) => t.s[i], (i) => ch[i], X, plotW)
      for (let i = 0; i < dp.length; i++) {
        const px = X(dp[i].s), y = Y(dp[i].v)
        if (i === 0) ctx.moveTo(px, y); else ctx.lineTo(px, y)
      }
    }
    ctx.stroke(); ctx.restore()
  }

  // 帶底線/格線
  ctx.strokeStyle = THEME.border; ctx.lineWidth = 1
  for (const yy of [ySpeedTop, ySpeedTop + hSpeed, yPedalTop, yPedalTop + hPedal, yGearTop + hGear]) {
    ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(w - padR, yy); ctx.stroke()
  }

  // 彎道 T 虛線（貫穿三帶，對齊 delta-T）
  ctx.save(); ctx.setLineDash([2, 3]); ctx.strokeStyle = THEME.faint; ctx.lineWidth = 1
  for (const cc of corners.value) {
    const cx = X(cc.sApex)
    ctx.beginPath(); ctx.moveTo(cx, ySpeedTop); ctx.lineTo(cx, yGearTop + hGear); ctx.stroke()
  }
  ctx.restore()

  // 車速：ref 藍、cmp 橙
  if (A) line(A, A.speed, Yspeed, THEME.info, 1.3, 0.85)
  if (B) line(B, B.speed, Yspeed, THEME.warn, 1.4, 0.95)
  // 油門(綠)/煞車(紅)：cmp 實、ref 淡
  if (A) { line(A, A.throttle, Ypedal, THEME.live, 1, 0.3); line(A, A.brake, Ypedal, THEME.danger, 1, 0.3) }
  if (B) { line(B, B.throttle, Ypedal, THEME.live, 1.2, 0.9); line(B, B.brake, Ypedal, THEME.danger, 1.2, 0.9) }
  // 檔位（階梯）：ref 淡、cmp 實
  if (A) line(A, A.gear, Ygear, THEME.info, 1, 0.4, true)
  if (B) line(B, B.gear, Ygear, THEME.warn, 1.3, 0.9, true)

  // 軸標籤
  ctx.fillStyle = THEME.dim; ctx.font = '9px Consolas, monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'
  ctx.fillText(String(smax), padL - 4, ySpeedTop + 5)
  ctx.fillText(String(smin), padL - 4, ySpeedTop + hSpeed - 4)
  ctx.fillText('100', padL - 4, yPedalTop + 5)
  ctx.fillText('0', padL - 4, yPedalTop + hPedal - 4)
  ctx.fillText('G' + gmax, padL - 4, yGearTop + 5)
  ctx.fillText('G1', padL - 4, yGearTop + hGear - 4)

  // 游標線改由 overlay canvas 畫（drawCursors），底圖不再隨 hover 重畫
}

// 走線圖改用 Leaflet 元件（AnalysisMap）；這裡負責 delta-T + 數據曲線兩張畫布
// rAF 合批：滑鼠游標移動會狂觸發 redraw，合併成每幀最多畫一次
let rafId = 0
function redraw() {
  if (rafId) return
  rafId = requestAnimationFrame(() => { rafId = 0; drawDelta(); drawTrace(); drawCursorsNow() })
}
// 底圖只在「資料/選圈」變動時重畫；hoverS 不在此列（游標走 overlay，見下）
watch([deltaPts, refIdx, cmpIdx, bLapIdx, abSwap], redraw)

// ── 同步游標 overlay：只清空+畫一條垂直線，不碰點數很多的底圖 ──────────────────
function drawOneCursor(canvas: HTMLCanvasElement | null, geo: ChartGeo | null) {
  if (!canvas) return
  const ctx = canvas.getContext('2d'); if (!ctx) return
  const w = canvas.clientWidth, h = canvas.clientHeight
  if (!w || !h) return   // 面板收合 → 0 尺寸，跳過
  const dpr = window.devicePixelRatio || 1
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const s = hoverS.value
  if (s == null || !geo || geo.maxS <= 0) return
  const hx = geo.padL + Math.max(0, Math.min(geo.maxS, s)) / geo.maxS * geo.plotW
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1; ctx.setLineDash([])
  ctx.beginPath(); ctx.moveTo(hx, geo.y0); ctx.lineTo(hx, geo.y1); ctx.stroke()
}
function drawCursorsNow() {
  drawOneCursor(deltaCursorCanvas.value, deltaGeo)
  drawOneCursor(traceCursorCanvas.value, traceGeo)
}
let cursorRaf = 0
function drawCursors() {
  if (cursorRaf) return
  cursorRaf = requestAnimationFrame(() => { cursorRaf = 0; drawCursorsNow() })
}
watch(hoverS, drawCursors)

// delta-T 畫布在載入檔後才掛載，故用 watch 在它出現時才接 ResizeObserver，
// 否則放大視窗時 canvas 不會重繪、底圖被拉伸而模糊。
let ro: ResizeObserver | null = null
function attachObserver() {
  ro?.disconnect()
  ro = new ResizeObserver(() => redraw())
  if (deltaCanvas.value) ro.observe(deltaCanvas.value)
  if (traceCanvas.value) ro.observe(traceCanvas.value)
}
watch([deltaCanvas, traceCanvas], attachObserver)
onMounted(attachObserver)
onMounted(loadTrackProfiles)   // 後端就緒後從 tracks/ 資料夾載入玩家自製賽道
onUnmounted(() => { ro?.disconnect(); ro = null })
</script>

<template>
  <div class="analysis">
    <!-- 工具列 -->
    <div class="toolbar">
      <button class="load-btn" @click="loadFile">📂 {{ L.load }}</button>
      <span v-if="fileName" class="file-info mono">{{ fileName }}</span>
      <span v-if="carName" class="car-info">{{ carName }}</span>
      <!-- A/B 調車對比：載入第二份檔 -->
      <template v-if="laps.length">
        <button v-if="!abMode" class="load-btn b-btn" @click="loadFileB">{{ L.loadB }}</button>
        <span v-else class="b-chip mono">
          <span class="b-tag">B</span>{{ fileNameB }}
          <button class="b-clear" @click="clearB" :title="L.clearB">✕</button>
        </span>
        <button v-if="abMode" class="swap-btn mono" @click="abSwap = !abSwap" :title="L.swapHint">
          ⇄ {{ L.ref }} = {{ abSwap ? 'B' : 'A' }}
        </button>

        <!-- 賽道鎖定：下拉選自由偵測 / 已存賽道 -->
        <span class="track-ctrl">
          <select class="track-sel mono" :class="{ locked: activeProfileName }" v-model="activeProfileName" @focus="loadTrackProfiles">
            <option value="">🛣️ {{ L.freeDetect }}</option>
            <optgroup v-if="officialProfiles.length" :label="L.official">
              <option v-for="p in officialProfiles" :key="p.name" :value="p.name">🏁 {{ p.name }}</option>
            </optgroup>
            <optgroup v-if="trackProfiles.length" :label="L.mine">
              <option v-for="p in trackProfiles" :key="p.name" :value="p.name">🏁 {{ p.name }}</option>
            </optgroup>
          </select>
          <!-- 自由偵測：可存成賽道 -->
          <template v-if="!activeProfileName">
            <template v-if="savingTrack">
              <input class="track-name mono" v-model="newTrackName" :placeholder="L.trackName"
                @keyup.enter="confirmSaveTrack" @keyup.esc="savingTrack = false" autofocus />
              <button class="swap-btn" @click="confirmSaveTrack">{{ L.save }}</button>
              <button class="b-clear" @click="savingTrack = false" :title="L.cancel">✕</button>
            </template>
            <button v-else class="swap-btn" @click="savingTrack = true; newTrackName = ''" :title="L.saveTrack">{{ L.saveTrack }}</button>
          </template>
          <!-- 已鎖定使用者賽道：可刪除；內建檔唯讀不可刪 -->
          <button v-else-if="!isOfficial(activeProfileName)" class="b-clear" @click="removeActiveTrack" :title="L.delTrack">🗑</button>
          <button class="swap-btn" @click="openTracksFolder" :title="L.openFolder">📁</button>
        </span>
      </template>
      <span v-if="laps.length && !abMode" class="hint dim">{{ L.pickRef }} · {{ L.pickCmp }}</span>
    </div>

    <!-- 空狀態 -->
    <div v-if="!frames.length" class="placeholder dim">{{ L.empty }}</div>
    <div v-else-if="!laps.length" class="placeholder dim">{{ L.noLaps }}</div>

    <!-- 主內容 -->
    <div v-else class="grid">
      <!-- 圈速表（選圈唯一入口） -->
      <div class="panel lap-panel">
        <div class="panel-title">{{ L.laps }}</div>
        <div class="lap-table">
          <div class="lap-head mono">
            <span>{{ L.lap }}</span><span>{{ L.time }}</span><span>{{ L.gap }}</span>
            <span class="rc-head">{{ abMode ? L.use : 'R / C' }}</span>
          </div>

          <!-- 單檔模式：一份清單，R/C 兩鈕 -->
          <template v-if="!abMode">
            <div v-for="(lap, i) in laps" :key="i"
              :class="['lap-row mono', { fastest: i === fastestIdxA, isref: i === refIdx, iscmp: i === cmpIdx, aborted: lap.aborted }]">
              <span class="lap-num">{{ lap.num }}<span v-if="lap.aborted" class="abort-mark" :title="abortTip(lap)">⚠</span></span>
              <span class="lap-time">{{ fmtLap(lap.timeMs) }}</span>
              <span :class="lap.timeMs - fastestMs > 1 ? 'gap-pos' : 'gap-ok'">
                {{ i === fastestIdxA ? '—' : '+' + ((lap.timeMs - fastestMs) / 1000).toFixed(3) }}
              </span>
              <span class="rc">
                <button :class="['rc-btn', 'r', { on: i === refIdx }]" :title="L.ref" @click="refIdx = i">R</button>
                <button :class="['rc-btn', 'c', { on: i === cmpIdx }]" :title="L.cmp" @click="cmpIdx = i">C</button>
              </span>
            </div>
          </template>

          <!-- A/B 模式：A 檔 / B 檔兩個可折疊群組 -->
          <template v-else>
            <!-- A 群組 -->
            <div class="lap-group">
              <button class="grp-head" @click="openA = !openA">
                <span class="caret">{{ openA ? '▾' : '▸' }}</span>
                <span class="grp-tag a">A</span>
                <span class="grp-role" :class="!abSwap ? 'role-r' : 'role-c'">{{ !abSwap ? L.ref : L.cmp }}</span>
                <span class="grp-name dim">{{ carName }}</span>
              </button>
              <template v-if="openA">
                <div v-for="(lap, i) in laps" :key="'a' + i"
                  :class="['lap-row mono', { fastest: i === fastestIdxA, isref: i === refIdx && !abSwap, iscmp: i === refIdx && abSwap, aborted: lap.aborted }]">
                  <span class="lap-num">{{ lap.num }}<span v-if="lap.aborted" class="abort-mark" :title="abortTip(lap)">⚠</span></span>
                  <span class="lap-time">{{ fmtLap(lap.timeMs) }}</span>
                  <span :class="lap.timeMs - fastestMs > 1 ? 'gap-pos' : 'gap-ok'">
                    {{ i === fastestIdxA ? '—' : '+' + ((lap.timeMs - fastestMs) / 1000).toFixed(3) }}
                  </span>
                  <span class="rc">
                    <button :class="['rc-btn', 'use', !abSwap ? 'r' : 'c', { on: i === refIdx }]"
                      :title="!abSwap ? L.ref : L.cmp" @click="refIdx = i">{{ i === refIdx ? (!abSwap ? 'R' : 'C') : '·' }}</button>
                  </span>
                </div>
              </template>
            </div>
            <!-- B 群組 -->
            <div class="lap-group">
              <button class="grp-head" @click="openB = !openB">
                <span class="caret">{{ openB ? '▾' : '▸' }}</span>
                <span class="grp-tag b">B</span>
                <span class="grp-role" :class="abSwap ? 'role-r' : 'role-c'">{{ abSwap ? L.ref : L.cmp }}</span>
                <span class="grp-name dim">{{ fileNameB }}</span>
              </button>
              <template v-if="openB">
                <div v-for="(lap, i) in lapsB" :key="'b' + i"
                  :class="['lap-row mono', { fastest: i === fastestIdxB, isref: i === bLapIdx && abSwap, iscmp: i === bLapIdx && !abSwap, aborted: lap.aborted }]">
                  <span class="lap-num">{{ lap.num }}<span v-if="lap.aborted" class="abort-mark" :title="abortTip(lap)">⚠</span></span>
                  <span class="lap-time">{{ fmtLap(lap.timeMs) }}</span>
                  <span :class="lap.timeMs - fastestMsB > 1 ? 'gap-pos' : 'gap-ok'">
                    {{ i === fastestIdxB ? '—' : '+' + ((lap.timeMs - fastestMsB) / 1000).toFixed(3) }}
                  </span>
                  <span class="rc">
                    <button :class="['rc-btn', 'use', abSwap ? 'r' : 'c', { on: i === bLapIdx }]"
                      :title="abSwap ? L.ref : L.cmp" @click="bLapIdx = i">{{ i === bLapIdx ? (abSwap ? 'R' : 'C') : '·' }}</button>
                  </span>
                </div>
              </template>
            </div>
          </template>
        </div>
      </div>

      <!-- 走線疊圖（主視覺） -->
      <div class="panel map-panel">
        <div class="panel-title map-title">
          <span>{{ L.map }}</span>
          <!-- 走線顏色圖例（選圈在左邊圈速表） -->
          <span v-if="refLap || cmpLap" class="map-legend mono">
            <span class="lg"><span class="sw" :style="{ background: THEME.info }"></span>{{ L.ref }}<template v-if="abMode"> · {{ abSwap ? 'B' : 'A' }}</template></span>
            <span class="lg"><span class="sw" :style="{ background: THEME.warn }"></span>{{ L.cmp }}<template v-if="abMode"> · {{ abSwap ? 'A' : 'B' }}</template></span>
          </span>
        </div>
        <AnalysisMap :frames="refFrames" :ref-lap="refLap" :cmp-lap="cmpLap" :cmp-frames="cmpFrames" :corners="corners" :start="result?.start ?? null" :track-geom="activeProfile?.geometry ?? null" :focus-corner="focusedCorner" :hover-pos="hoverPos" :cmp-loss="cmpLoss" />
      </div>

      <!-- 右側分析欄：可捲動，之後新增的分析往這裡疊 -->
      <div class="side">
        <!-- delta-T -->
        <div class="panel chart-panel" :class="{ collapsed: !openPanel.delta }">
          <div class="panel-title fold" @click="togglePanel('delta')">
            <span class="caret">{{ openPanel.delta ? '▾' : '▸' }}</span>{{ L.delta }}
            <span v-if="abMode && refLap && cmpLap" class="ab-sum mono">
              {{ abSwap ? 'B' : 'A' }} {{ fmtLap(refLap.timeMs) }} → {{ abSwap ? 'A' : 'B' }} {{ fmtLap(cmpLap.timeMs) }}
              <b :class="cmpLap.timeMs - refLap.timeMs <= 0 ? 'gap-neg' : 'gap-pos'">
                {{ cmpLap.timeMs - refLap.timeMs <= 0 ? '' : '+' }}{{ ((cmpLap.timeMs - refLap.timeMs) / 1000).toFixed(2) }}s
                {{ cmpLap.timeMs - refLap.timeMs <= 0 ? L.abFaster : L.abSlower }}
              </b>
            </span>
            <span v-else class="legend"><span class="sw" :style="{ background: THEME.warn }"></span>{{ L.slower }} ↑ / {{ L.faster }} ↓</span>
          </div>
          <div v-show="openPanel.delta" class="cv-box">
            <canvas ref="deltaCanvas" class="cv" @mousemove="onChartMove($event, 'delta')" @mouseleave="onChartLeave"></canvas>
            <canvas ref="deltaCursorCanvas" class="cv cv-cursor"></canvas>
            <div v-if="hoverChart === 'delta' && hoverInfo" class="hover-readout mono" :style="{ left: hoverPx + 'px' }">
              <b>{{ Math.round(hoverInfo.main.speed) }}</b>km/h
              <span v-if="hoverInfo.refSpeed != null" class="ro-ref">R{{ Math.round(hoverInfo.refSpeed) }}</span>
              <span class="ro-sep">·</span>油{{ Math.round(hoverInfo.main.thr) }} 煞{{ Math.round(hoverInfo.main.brk) }}
              <template v-if="hoverInfo.main.gear > 0 && hoverInfo.main.gear <= 10"><span class="ro-sep">·</span>G{{ hoverInfo.main.gear }}</template>
              <span v-if="hoverInfo.dms != null" class="ro-sep">·</span>
              <span v-if="hoverInfo.dms != null" :class="hoverInfo.dms > 0 ? 'gap-pos' : 'gap-neg'">{{ hoverInfo.dms >= 0 ? '+' : '' }}{{ (hoverInfo.dms / 1000).toFixed(2) }}s</span>
            </div>
          </div>
        </div>

        <!-- 數據曲線（車速 / 油門煞車 / 檔位）-->
        <div class="panel chart-panel trace-panel" :class="{ collapsed: !openPanel.trace }">
          <div class="panel-title fold" @click="togglePanel('trace')">
            <span class="caret">{{ openPanel.trace ? '▾' : '▸' }}</span>{{ L.trace }}
            <span v-show="openPanel.trace" class="legend trace-legend mono">
              <span class="lg"><span class="sw" :style="{ background: THEME.info }"></span>{{ refTag }}</span>
              <span class="lg"><span class="sw" :style="{ background: THEME.warn }"></span>{{ cmpTag }}</span>
              <span class="lg"><span class="sw" :style="{ background: THEME.live }"></span>{{ L.trThrottle }}</span>
              <span class="lg"><span class="sw" :style="{ background: THEME.danger }"></span>{{ L.trBrake }}</span>
            </span>
          </div>
          <div v-show="openPanel.trace" class="cv-box">
            <canvas ref="traceCanvas" class="cv" @mousemove="onChartMove($event, 'trace')" @mouseleave="onChartLeave"></canvas>
            <canvas ref="traceCursorCanvas" class="cv cv-cursor"></canvas>
            <div v-if="hoverChart === 'trace' && hoverInfo" class="hover-readout mono" :style="{ left: hoverPx + 'px' }">
              <b>{{ Math.round(hoverInfo.main.speed) }}</b>km/h
              <span v-if="hoverInfo.refSpeed != null" class="ro-ref">R{{ Math.round(hoverInfo.refSpeed) }}</span>
              <span class="ro-sep">·</span>油{{ Math.round(hoverInfo.main.thr) }} 煞{{ Math.round(hoverInfo.main.brk) }}
              <template v-if="hoverInfo.main.gear > 0 && hoverInfo.main.gear <= 10"><span class="ro-sep">·</span>G{{ hoverInfo.main.gear }}</template>
              <span v-if="hoverInfo.dms != null" class="ro-sep">·</span>
              <span v-if="hoverInfo.dms != null" :class="hoverInfo.dms > 0 ? 'gap-pos' : 'gap-neg'">{{ hoverInfo.dms >= 0 ? '+' : '' }}{{ (hoverInfo.dms / 1000).toFixed(2) }}s</span>
            </div>
          </div>
        </div>

        <!-- 逐彎分析表 -->
        <div class="panel corner-panel" :class="{ collapsed: !openPanel.corners }">
          <div class="panel-title fold" @click="togglePanel('corners')">
            <span class="caret">{{ openPanel.corners ? '▾' : '▸' }}</span>{{ L.corners }}
            <button v-if="openPanel.corners && corners.length" class="mini-btn" @click.stop="toggleAllCorners">
              {{ allCornersOpen ? L.collapseAll : L.expandAll }}
            </button>
          </div>
          <template v-if="openPanel.corners">
          <div v-if="!corners.length" class="dim corner-empty">—</div>
          <div v-else class="corner-table">
            <div class="corner-head mono">
              <span>{{ L.turn }}</span><span>{{ L.apexRef }}</span><span>{{ L.apexCmp }}</span><span>{{ L.dApex }}</span><span>{{ L.dTime }}</span>
            </div>
            <div v-for="(row, i) in cornerRows" :key="i"
              :class="['corner-entry', { worst: i === worstCorner, open: cornerOpen(row.c.num) }]">
              <div class="corner-row mono" @click="onCornerClick(row.c)">
                <span class="t-num">
                  <span class="co-caret" :class="{ hot: causeLabels(row).length }">{{ cornerOpen(row.c.num) ? '▾' : '▸' }}</span>
                  <span class="t-badge" :style="badgeStyle(row.c.num)">T{{ row.c.num }}<i class="t-dir">{{ row.c.dir }}</i></span>
                  <span v-if="!cornerOpen(row.c.num) && lineDot(row.c.num)" class="line-dot" :class="lineDot(row.c.num)"></span>
                </span>
                <span>{{ Math.round(row.refApex) }}</span>
                <span>{{ row.cmpApex == null ? '–' : Math.round(row.cmpApex) }}</span>
                <span :class="row.dApex == null ? 'gap-ok' : row.dApex < 0 ? 'gap-pos' : 'gap-neg'">
                  {{ row.dApex == null ? '–' : (row.dApex >= 0 ? '+' : '') + Math.round(row.dApex) }}
                </span>
                <span :class="row.dTimeMs == null ? 'gap-ok' : row.dTimeMs > 0 ? 'gap-pos' : 'gap-neg'">
                  {{ row.dTimeMs == null ? L.noCmp : (row.dTimeMs >= 0 ? '+' : '') + (row.dTimeMs / 1000).toFixed(2) + 's' }}
                </span>
              </div>
              <!-- 細節（點開才顯示）：速度三段 / 原因 / 走線 / 檔位 分組 -->
              <div v-if="cornerOpen(row.c.num)" class="corner-detail">
                <!-- 進/中/出三段速：看出是進彎慢還是出彎慢 -->
                <div v-if="!isNaN(row.entryRef)" class="cd-line">
                  <span class="cd-k">{{ L.dSpeed }}</span>
                  <span class="seg">{{ L.segIn }} {{ Math.round(row.entryRef) }}<template v-if="row.entryCmp != null">→<b :class="segCls(row.entryRef, row.entryCmp)">{{ Math.round(row.entryCmp) }}</b></template></span>
                  <span class="seg">apex {{ Math.round(row.refApex) }}<template v-if="row.cmpApex != null">→<b :class="segCls(row.refApex, row.cmpApex)">{{ Math.round(row.cmpApex) }}</b></template></span>
                  <span class="seg">{{ L.segOut }} {{ Math.round(row.exitRef) }}<template v-if="row.exitCmp != null">→<b :class="segCls(row.exitRef, row.exitCmp)">{{ Math.round(row.exitCmp) }}</b></template></span>
                </div>
                <div v-if="causeLabels(row).length" class="cd-line">
                  <span class="cd-k">{{ L.dCause }}</span>
                  <span v-for="(txt, j) in causeLabels(row)" :key="j" class="cause-chip">{{ txt }}</span>
                </div>
                <div v-if="lineFor(row.c.num)" class="cd-line">
                  <span class="cd-k">{{ L.dLine }}</span>
                  <span class="line-chip" :class="apexClipCls(lineFor(row.c.num)!.apexClipM)">
                    {{ L.lineApex.replace('{m}', lineFor(row.c.num)!.apexClipM.toFixed(1)) }}
                  </span>
                  <span class="line-chip" :class="apexClipCls(lineFor(row.c.num)!.exitOutM)">
                    {{ L.lineExit.replace('{m}', lineFor(row.c.num)!.exitOutM.toFixed(1)) }}
                  </span>
                  <span v-if="lineFor(row.c.num)!.offCount > 0" class="line-chip off">{{ L.lineOff }}</span>
                </div>
                <div v-if="gearFor(row.c.num)?.cmp" class="cd-line">
                  <span class="cd-k">{{ L.dGear }}</span>
                  <span class="gear-chip g-main">G{{ gearFor(row.c.num)!.cmp!.apexGear }} · {{ gearFor(row.c.num)!.cmp!.apexRpm }}<small>rpm</small></span>
                  <span v-if="gearFor(row.c.num)!.ref && vehHasCmp && gearFor(row.c.num)!.ref!.apexGear !== gearFor(row.c.num)!.cmp!.apexGear" class="gear-chip g-vs">
                    {{ L.gVsRef.replace('{tag}', refTag).replace('{g}', String(gearFor(row.c.num)!.ref!.apexGear)) }}
                  </span>
                  <span v-if="gearFor(row.c.num)!.cmp!.rpmPct > 0.97" class="gear-chip g-hot">{{ L.gRedline }}</span>
                  <span v-else-if="gearFor(row.c.num)!.cmp!.rpmPct < 0.55" class="gear-chip g-cold">{{ L.gBog }}</span>
                  <span v-if="gearFor(row.c.num)!.cmp!.shifts > 0" class="gear-chip">{{ L.gShift.replace('{n}', String(gearFor(row.c.num)!.cmp!.shifts)) }}</span>
                </div>
              </div>
            </div>
          </div>
          </template>
        </div>

        <!-- 理論最速圈 + 一致性 -->
        <div class="panel optimal-panel" :class="{ collapsed: !openPanel.optimal }" v-if="optimal && optimal.sectors.length">
          <div class="panel-title fold" @click="togglePanel('optimal')">
            <span class="caret">{{ openPanel.optimal ? '▾' : '▸' }}</span>{{ L.potential }}
          </div>
          <template v-if="openPanel.optimal">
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
          </template>
        </div>

        <!-- 一致性：逐圈圈速散布 + 最不穩的彎 -->
        <div class="panel cons-panel" :class="{ collapsed: !openPanel.cons }" v-if="cons && cons.lapMs.length > 1">
          <div class="panel-title fold" @click="togglePanel('cons')">
            <span class="caret">{{ openPanel.cons ? '▾' : '▸' }}</span>{{ L.consistency }}
          </div>
          <template v-if="openPanel.cons">
          <div class="cons-head mono">
            <span class="cons-stat">{{ L.cStdev }} <b>{{ (cons.stdevMs / 1000).toFixed(3) }}s</b></span>
            <span class="cons-stat dim">{{ L.cRange }} {{ fmtLap(cons.bestMs) }} → {{ fmtLap(cons.worstMs) }}</span>
            <span class="cons-stat dim">{{ L.cLapsN.replace('{n}', String(cons.lapMs.length)) }}</span>
          </div>
          <!-- 散布點帶：每圈一個點，越靠左越快、越集中代表越穩 -->
          <div class="cons-strip">
            <span class="cs-end cs-best">{{ L.cTight }}</span>
            <div class="cs-track">
              <span v-for="(ms, i) in cons.lapMs" :key="i" class="cs-dot mono"
                :style="{ left: consPos(ms) + '%' }"
                :class="ms === cons.bestMs ? 'cs-fast' : ms === cons.worstMs ? 'cs-slow' : ''"
                :title="'L' + cons.lapNums[i] + '  ' + fmtLap(ms)"></span>
            </div>
            <span class="cs-end cs-worst">{{ L.cLoose }}</span>
          </div>
          <!-- 最不穩的彎（離散度排名）-->
          <div v-if="unstableCorners.length" class="cons-unstable mono">
            <span class="cu-label dim">{{ L.cUnstable }}</span>
            <span v-for="s in unstableCorners" :key="s.cornerNum" class="cu-chip">
              T{{ s.cornerNum }} <b class="gap-pos">±{{ (s.spreadMs / 1000).toFixed(2) }}</b>
            </span>
          </div>
          </template>
        </div>

        <!-- 車輛狀態 · 調車對比（ref vs cmp + 變化量）-->
        <div class="panel vehicle-panel" :class="{ collapsed: !openPanel.vehicle }">
          <div class="panel-title fold" @click="togglePanel('vehicle')">
            <span class="caret">{{ openPanel.vehicle ? '▾' : '▸' }}</span>{{ L.vehicle }}
          </div>
          <template v-if="openPanel.vehicle">
          <div v-if="!vehicleCmp" class="dim corner-empty">{{ L.noCmp }}</div>
          <div v-else class="vehicle-body">
            <div class="veh-cmp mono" :class="{ solo: !vehHasCmp }">
              <div class="vc-row vc-head">
                <span></span>
                <span v-if="vehHasCmp">{{ refTag }}</span>
                <span>{{ vehHasCmp ? cmpTag : '' }}</span>
                <span v-if="vehHasCmp">Δ</span>
              </div>
              <!-- 轉向平衡（進/出彎）：推頭/中性/甩尾 -->
              <div class="vc-row">
                <span class="lbl">{{ L.balanceEntry }}</span>
                <span v-if="vehHasCmp" :class="balanceTag(vehicleRef!.balanceEntry).cls">{{ balanceTag(vehicleRef!.balanceEntry).text }}</span>
                <span :class="balanceTag(vehicleCmp.balanceEntry).cls">{{ balanceTag(vehicleCmp.balanceEntry).text }}</span>
                <span v-if="vehHasCmp" class="gap-ok"></span>
              </div>
              <div class="vc-row">
                <span class="lbl">{{ L.balanceExit }}</span>
                <span v-if="vehHasCmp" :class="balanceTag(vehicleRef!.balanceExit).cls">{{ balanceTag(vehicleRef!.balanceExit).text }}</span>
                <span :class="balanceTag(vehicleCmp.balanceExit).cls">{{ balanceTag(vehicleCmp.balanceExit).text }}</span>
                <span v-if="vehHasCmp" class="gap-ok"></span>
              </div>
              <!-- 出彎打滑 / 煞車鎖死 / 觸底：% 越低越好 -->
              <div class="vc-row">
                <span class="lbl">{{ L.spin }}</span>
                <span v-if="vehHasCmp">{{ fmtPct(vehicleRef!.spinPct) }}</span>
                <span>{{ fmtPct(vehicleCmp.spinPct) }}</span>
                <span v-if="vehHasCmp" :class="deltaCls(vehicleCmp.spinPct - vehicleRef!.spinPct, true, 1)">{{ fmtDelta(vehicleCmp.spinPct - vehicleRef!.spinPct, '%') }}</span>
              </div>
              <div class="vc-row">
                <span class="lbl">{{ L.lock }}</span>
                <span v-if="vehHasCmp">{{ fmtPct(vehicleRef!.lockPct) }}</span>
                <span>{{ fmtPct(vehicleCmp.lockPct) }}</span>
                <span v-if="vehHasCmp" :class="deltaCls(vehicleCmp.lockPct - vehicleRef!.lockPct, true, 1)">{{ fmtDelta(vehicleCmp.lockPct - vehicleRef!.lockPct, '%') }}</span>
              </div>
              <!-- 前/後軸抓地：資訊性，中性色 -->
              <div class="vc-row">
                <span class="lbl">{{ L.gripF }}</span>
                <span v-if="vehHasCmp">{{ vehicleRef!.gripFront.toFixed(2) }}</span>
                <span>{{ vehicleCmp.gripFront.toFixed(2) }}</span>
                <span v-if="vehHasCmp" class="gap-ok">{{ fmtDelta(vehicleCmp.gripFront - vehicleRef!.gripFront, '', 2) }}</span>
              </div>
              <div class="vc-row">
                <span class="lbl">{{ L.gripR }}</span>
                <span v-if="vehHasCmp">{{ vehicleRef!.gripRear.toFixed(2) }}</span>
                <span>{{ vehicleCmp.gripRear.toFixed(2) }}</span>
                <span v-if="vehHasCmp" class="gap-ok">{{ fmtDelta(vehicleCmp.gripRear - vehicleRef!.gripRear, '', 2) }}</span>
              </div>
              <div class="vc-row">
                <span class="lbl">{{ L.susp }}</span>
                <span v-if="vehHasCmp">{{ fmtPct(vehicleRef!.bottomingPct) }}</span>
                <span>{{ fmtPct(vehicleCmp.bottomingPct) }}</span>
                <span v-if="vehHasCmp" :class="deltaCls(vehicleCmp.bottomingPct - vehicleRef!.bottomingPct, true, 1)">{{ fmtDelta(vehicleCmp.bottomingPct - vehicleRef!.bottomingPct, '%') }}</span>
              </div>
            </div>
            <!-- 胎溫（比較圈,你調胎壓/camber 看的）-->
            <div class="veh-temp mono">
              <span class="veh-k">{{ L.tireTemp }} <small class="dim">{{ cmpTag }}</small></span>
              <span class="tire-grid">
                <span class="tcell" :style="{ color: tempColor(vehicleCmp.tempFL) }">{{ Math.round(vehicleCmp.tempFL) }}</span>
                <span class="tcell" :style="{ color: tempColor(vehicleCmp.tempFR) }">{{ Math.round(vehicleCmp.tempFR) }}</span>
                <span class="tcell" :style="{ color: tempColor(vehicleCmp.tempRL) }">{{ Math.round(vehicleCmp.tempRL) }}</span>
                <span class="tcell" :style="{ color: tempColor(vehicleCmp.tempRR) }">{{ Math.round(vehicleCmp.tempRR) }}</span>
              </span>
            </div>
          </div>
          </template>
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

/* A/B 調車對比 */
.b-btn { font-size: 11px; padding: 5px 10px; }
.b-chip { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--c-text-secondary);
  background: rgba(255,165,2,0.1); border: 1px solid rgba(255,165,2,0.35); border-radius: 6px; padding: 3px 4px 3px 8px; }
.b-tag { font-weight: 900; color: var(--c-warn); margin-right: 2px; }
.b-clear { background: transparent; border: none; color: var(--c-text-muted); cursor: pointer; font-size: 11px; padding: 0 4px; }
.b-clear:hover { color: var(--c-danger); }
.swap-btn { font-size: 11px; font-weight: 700; padding: 5px 10px; border-radius: 6px; cursor: pointer;
  background: var(--c-bg-deep); color: var(--c-text-secondary); border: 1px solid var(--c-border-strong); letter-spacing: 0; }
.swap-btn:hover { color: var(--c-accent); border-color: rgba(var(--c-accent-rgb), 0.4); }
/* 賽道鎖定選單 */
.track-ctrl { display: inline-flex; align-items: center; gap: 6px; margin-left: 4px; }
.track-sel {
  background: var(--c-bg-deep); color: var(--c-text-primary); border: 1px solid var(--c-border-strong);
  font-size: 11px; padding: 5px 8px; border-radius: 6px; cursor: pointer; letter-spacing: 0;
}
.track-sel.locked { border-color: var(--c-accent); color: var(--c-accent); }
.track-name {
  background: var(--c-bg-deep); color: var(--c-text-primary); border: 1px solid var(--c-border-strong);
  font-size: 11px; padding: 5px 8px; border-radius: 6px; width: 130px; letter-spacing: 0;
}
.ab-sum { font-size: 11px; font-weight: 400; letter-spacing: 0; color: var(--c-text-secondary); margin-left: 10px; }
.ab-sum b { margin-left: 4px; }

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
/* 圈速表 A/B 可折疊群組 */
.lap-group { border-bottom: 1px solid var(--c-border); }
.grp-head {
  width: 100%; display: flex; align-items: center; gap: 6px; padding: 5px 6px; cursor: pointer;
  background: var(--c-bg-deep); border: none; color: var(--c-text-secondary);
  font-size: 11px; font-family: 'Consolas', monospace; position: sticky; top: 18px; z-index: 1;
}
.grp-head:hover { background: var(--c-border); }
.caret { color: var(--c-text-muted); font-size: 10px; width: 10px; }
.grp-tag { font-weight: 900; width: 14px; text-align: center; }
.grp-tag.a { color: var(--c-info); }
.grp-tag.b { color: var(--c-warn); }
.grp-role { font-size: 9px; font-weight: 700; padding: 1px 5px; border-radius: 3px; letter-spacing: 1px; }
.grp-role.role-r { color: var(--c-info); background: rgba(96,165,250,0.15); }
.grp-role.role-c { color: var(--c-warn); background: rgba(255,165,2,0.15); }
.grp-name { margin-left: auto; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; }

/* 右側分析欄：垂直堆疊、整欄可捲動，新分析往下加即可 */
.side { grid-area: side; display: flex; flex-direction: column; gap: 12px; min-height: 0; overflow-y: auto; }
.chart-panel { flex: 0 0 auto; height: 200px; display: flex; flex-direction: column; }
.corner-panel { flex: 1 0 auto; min-height: 190px; display: flex; flex-direction: column; }

/* 圖表 + 同步游標讀數的定位容器 */
.cv-box { position: relative; flex: 1; min-height: 0; width: 100%; }
.cv { display: block; width: 100%; height: 100%; }
.cv-cursor { position: absolute; inset: 0; pointer-events: none; z-index: 2; }
/* 同步游標浮出讀數：跟著游標 x、釘在圖上方 */
.hover-readout {
  position: absolute; top: 2px; transform: translateX(-50%); pointer-events: none; white-space: nowrap;
  font-size: 10px; color: var(--c-text-primary); background: rgba(6,9,13,0.92);
  border: 1px solid var(--c-border-strong); border-radius: 4px; padding: 2px 6px; z-index: 5;
}
.hover-readout b { color: var(--c-accent); font-size: 11px; }
.hover-readout .ro-ref { color: var(--c-info); }
.hover-readout .ro-sep { color: var(--c-text-muted); margin: 0 1px; }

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
.lap-row.aborted { opacity: 0.45; }
.lap-row.aborted .lap-num, .lap-row.aborted .lap-time { text-decoration: line-through; text-decoration-color: var(--c-danger); }
.abort-mark { margin-left: 3px; color: var(--c-danger); cursor: help; -webkit-text-decoration: none; text-decoration: none; }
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

/* 可折疊面板：標題列當開關 */
.panel-title.fold { cursor: pointer; user-select: none; display: flex; align-items: center; gap: 6px; }
.panel-title.fold:hover { color: var(--c-text-primary); }
.panel-title.fold .caret { font-size: 10px; color: var(--c-text-muted); width: 10px; flex: 0 0 auto; }
/* 收合時面板縮成只剩標題 */
.chart-panel.collapsed, .trace-panel.collapsed { height: auto; }
.corner-panel.collapsed { flex: 0 0 auto; min-height: 0; }

/* 數據曲線：圖例多色塊 */
.trace-panel { height: 210px; }
.trace-legend { display: inline-flex; gap: 10px; }
.trace-legend .lg { display: inline-flex; align-items: center; gap: 4px; }

/* 路線圖標題列 + 走線顏色圖例 */
.map-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.map-legend { display: inline-flex; align-items: center; gap: 12px; font-size: 10px; font-weight: 400; letter-spacing: 0; color: var(--c-text-secondary); }
.map-legend .lg { display: inline-flex; align-items: center; gap: 5px; }
.map-legend .sw { width: 14px; height: 3px; border-radius: 2px; }

/* 逐彎分析表 */
.corner-empty { padding: 8px; font-size: 12px; }
.corner-table { flex: 1; overflow-y: auto; min-height: 0; }
.corner-head, .corner-row {
  display: grid; grid-template-columns: 1fr 1.2fr 1.2fr 1fr 1.3fr; gap: 6px;
  font-size: 12px; padding: 4px 8px; align-items: center;
}
.corner-head { color: var(--c-dim); font-size: 10px; letter-spacing: 1px; border-bottom: 1px solid var(--c-border); position: sticky; top: 0; background: var(--c-bg-panel); }
/* 斑馬條：整個彎(主列+細節)一條深淺交錯的色帶，相鄰彎一眼分得開 */
.corner-entry { border-bottom: 1px solid var(--c-border); background: rgba(0,0,0,0.18); }
.corner-entry:nth-child(even) { background: rgba(255,255,255,0.05); }
.corner-entry.worst { background: rgba(255,71,87,0.1); box-shadow: inset 2px 0 0 var(--c-danger); }
/* 展開中：左側藍條標記，但不蓋整列背景，斑馬條照舊（全部展開時才不會糊成一片）*/
.corner-entry.open { box-shadow: inset 2px 0 0 var(--c-info); }
.corner-entry.open.worst { box-shadow: inset 2px 0 0 var(--c-danger); }
.corner-row { cursor: pointer; padding-top: 5px; padding-bottom: 5px; }
.corner-row:hover { background: rgba(96,165,250,0.07); }
.t-num { display: flex; align-items: center; gap: 4px; }
/* 彎號色塊：每個彎固定色相（與地圖標記同色），一眼好認、好區分相鄰彎 */
.t-badge {
  display: inline-flex; align-items: center; gap: 2px; font-weight: 800; font-size: 11px;
  padding: 1px 6px; border-radius: 4px; border: 1px solid; line-height: 1.4; letter-spacing: 0;
}
.t-dir { font-size: 8px; font-weight: 700; opacity: 0.7; font-style: normal; }
/* 展開箭頭：有「為什麼慢」診斷時轉橙提示這彎值得點開 */
.co-caret { font-size: 9px; color: var(--c-text-muted); width: 9px; display: inline-block; }
.co-caret.hot { color: var(--c-warn); }
/* 全部展開/收合小按鈕 */
.mini-btn { margin-left: auto; font-size: 9px; font-weight: 400; letter-spacing: 0; padding: 1px 6px;
  border-radius: 3px; cursor: pointer; background: var(--c-bg-deep); border: 1px solid var(--c-border); color: var(--c-text-secondary); }
.mini-btn:hover { color: var(--c-accent); border-color: rgba(var(--c-accent-rgb), 0.4); }
/* 收合列的走線狀態小點 */
.line-dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; margin-left: 3px; align-self: center; }
.line-dot.dot-good { background: var(--c-live); }
.line-dot.dot-warn { background: var(--c-warn); }
.line-dot.dot-bad { background: var(--c-danger); }
.line-dot.dot-ok { background: var(--c-text-muted); opacity: 0.5; }
/* 點開後的細節：原因 / 走線 / 檔位 三組 */
.corner-detail { display: flex; flex-direction: column; gap: 3px; padding: 1px 8px 6px 22px; }
.cd-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.cd-k { font-size: 9px; color: var(--c-dim); letter-spacing: 1px; width: 28px; flex: 0 0 auto; }
/* 三段速：進→中→出 */
.seg { font-size: 10px; color: var(--c-text-secondary); background: var(--c-bg-deep);
  border: 1px solid var(--c-border); border-radius: 3px; padding: 1px 6px; letter-spacing: 0; }
.seg b { font-weight: 700; }
.cause-chip { font-size: 9px; background: rgba(255,165,2,0.14); color: var(--c-warn); padding: 1px 5px; border-radius: 3px; letter-spacing: 0; }
.line-chip { font-size: 9px; background: var(--c-bg-deep); color: var(--c-text-secondary); padding: 1px 5px; border-radius: 3px; letter-spacing: 0; border: 1px solid var(--c-border); }
.line-chip.clip-good { color: var(--c-live); border-color: rgba(46,213,115,0.4); }
.line-chip.clip-miss { color: var(--c-warn); border-color: rgba(255,165,2,0.4); }
.line-chip.off { color: var(--c-danger); border-color: rgba(255,71,87,0.5); }

/* 檔位 / 轉速 / 換檔 chips */
.gear-chip { font-size: 9px; background: var(--c-bg-deep); color: var(--c-text-secondary); padding: 1px 5px;
  border-radius: 3px; letter-spacing: 0; border: 1px solid var(--c-border); }
.gear-chip small { font-size: 8px; opacity: 0.6; margin-left: 1px; }
.gear-chip.g-main { color: var(--c-text-primary); }
.gear-chip.g-vs { color: var(--c-info); border-color: rgba(96,165,250,0.4); }
.gear-chip.g-hot { color: var(--c-danger); border-color: rgba(255,71,87,0.5); }
.gear-chip.g-cold { color: var(--c-cold, #6ea8ff); border-color: rgba(110,168,255,0.4); }

/* 一致性：散布點帶 + 最不穩彎 */
.cons-panel { flex: 0 0 auto; display: flex; flex-direction: column; }
.cons-head { display: flex; flex-wrap: wrap; gap: 10px; padding: 2px 2px 8px; align-items: baseline; }
.cons-stat { font-size: 11px; color: var(--c-text-secondary); }
.cons-stat b { color: var(--c-accent); font-size: 13px; margin-left: 2px; }
.cons-strip { display: flex; align-items: center; gap: 6px; padding: 2px 2px 10px; }
.cs-end { font-size: 9px; color: var(--c-dim); letter-spacing: 0; white-space: nowrap; }
.cs-best { color: var(--c-live); }
.cs-worst { color: var(--c-danger); }
.cs-track { position: relative; flex: 1; height: 14px; border-radius: 7px;
  background: linear-gradient(90deg, rgba(46,213,115,0.18), rgba(255,165,2,0.12), rgba(255,71,87,0.18)); }
.cs-dot { position: absolute; top: 50%; width: 7px; height: 7px; border-radius: 50%;
  transform: translate(-50%, -50%); background: var(--c-text-secondary); border: 1px solid var(--c-bg-deep); cursor: default; }
.cs-dot.cs-fast { background: var(--c-live); width: 9px; height: 9px; }
.cs-dot.cs-slow { background: var(--c-danger); width: 9px; height: 9px; }
.cons-unstable { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 0 2px 4px; }
.cu-label { font-size: 10px; letter-spacing: 1px; }
.cu-chip { font-size: 10px; color: var(--c-text-secondary); background: var(--c-bg-deep);
  border: 1px solid var(--c-border); border-radius: 3px; padding: 1px 6px; }
.cu-chip b { margin-left: 2px; }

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
.vehicle-body { padding: 4px 2px; display: flex; flex-direction: column; gap: 8px; }
/* 調車對比表 */
.veh-cmp { display: flex; flex-direction: column; }
.vc-row { display: grid; grid-template-columns: 1.4fr 1fr 1fr 0.9fr; gap: 4px; align-items: center;
  font-size: 12px; padding: 3px 2px; border-bottom: 1px solid rgba(26,37,53,0.5); }
.veh-cmp.solo .vc-row { grid-template-columns: 1.4fr 1fr; }   /* 單圈：只剩 label + 值 */
.vc-row > span:not(.lbl) { text-align: right; }
.vc-head { color: var(--c-dim); font-size: 10px; letter-spacing: 1px; border-bottom: 1px solid var(--c-border); }
.vc-row .lbl { color: var(--c-dim); font-size: 10px; letter-spacing: 1px; text-align: left; }
/* 胎溫 */
.veh-temp { display: flex; align-items: center; justify-content: space-between; padding: 2px; }
.veh-k { color: var(--c-dim); font-size: 10px; letter-spacing: 1px; }
.tire-grid { display: grid; grid-template-columns: 36px 36px; grid-template-rows: auto auto; gap: 2px 8px; text-align: center; }
.tcell { font-weight: 700; font-size: 12px; }
</style>
