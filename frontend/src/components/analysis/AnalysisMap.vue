// 分析走線圖（Leaflet 版）：底圖瓦片上疊真賽道輪廓(鎖定賽道時的路面+內外緣+中心線)、
// ref/cmp 走線、彎道編號、煞車點、起終點。底圖可淡化/關閉(瓦片放大會糊,純看向量更清楚)。
// 縮放/平移用 Leaflet 內建；底圖只到 z14，放大超過時上採樣，但向量線仍清晰。
<script lang="ts" setup>
import { onMounted, onUnmounted, watch, ref, computed, nextTick } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Telemetry } from '../../types/telemetry'
import { cornerHue, type Corner, type Lap, type TrackGeometry } from '../../composables/analysis/useAnalysis'
import { makeMapCRS, gameToLatLng, TILE_OPTS, TILE_URL } from '../../composables/fh6map'
import { THEME } from '../../theme'

const props = defineProps<{
  frames: Telemetry[]
  refLap: Lap | null
  cmpLap: Lap | null
  cmpFrames?: Telemetry[]   // 比較線的 frames（A/B 對比時來自另一份檔；預設同 frames）
  corners: Corner[]
  start: { x: number; z: number } | null
  trackGeom?: TrackGeometry | null   // 鎖定官方賽道時的真幾何（中心線+內外緣）
  focusCorner?: Corner | null        // 逐彎表點某個彎時，地圖縮放到它
  hoverPos?: { x: number; z: number } | null   // 同步游標：圖上 hover 對應的賽道座標
  cmpLoss?: number[] | null          // 比較圈每幀 delta 變化率：>0 掉時間(紅)、<0 撿時間(綠)
}>()

const el = ref<HTMLElement | null>(null)
let map: L.Map | null = null
let overlay: L.LayerGroup | null = null
let ro: ResizeObserver | null = null
let fittedKey = ''   // 已 fit 過的賽道（refLap）識別字，避免每次換 cmp 都重置視角

// 底圖瓦片淡化/關閉（瓦片放大會糊，有真賽道輪廓時可淡化或純看向量）
let tiles: L.TileLayer | null = null
const BASE_OPS = [1, 0.45, 0]
const baseLevel = ref(0)
const basePct = computed(() => Math.round(BASE_OPS[baseLevel.value] * 100))
function cycleBase() {
  baseLevel.value = (baseLevel.value + 1) % BASE_OPS.length
  tiles?.setOpacity(BASE_OPS[baseLevel.value])
}
// 比較圈走線上色開關（掉時間紅/撿時間綠）；關掉就純橙線
const colorLoss = ref(false)
function toggleLoss() { colorLoss.value = !colorLoss.value; redraw() }
function lossColor(v: number): string {
  if (v > 0.4) return '#ff4757'    // 掉時間
  if (v < -0.4) return '#2ed573'   // 撿時間
  return '#ffa502'                 // 持平
}

function lapLatLngs(fr: Telemetry[], lap: Lap): L.LatLng[] {
  const out: L.LatLng[] = []
  for (let i = lap.startFrame; i <= lap.endFrame; i++) {
    const f = fr[i]
    out.push(gameToLatLng(f.PositionX, f.PositionZ))
  }
  return out
}

// 比較圈走線：依每幀 delta 變化率分段染色（掉時間紅 / 撿時間綠 / 持平橙）。
// 同色連續點合成一條 polyline，色變時補上邊界點接續，避免段與段斷開。
function drawLossLine(fr: Telemetry[], lap: Lap) {
  if (!overlay) return
  const loss = props.cmpLoss!
  let runColor = '', run: L.LatLng[] = []
  const flush = () => { if (run.length > 1) L.polyline(run, { color: runColor, weight: 2.6, opacity: 1 }).addTo(overlay!) }
  for (let i = lap.startFrame; i <= lap.endFrame; i++) {
    const col = lossColor(loss[i - lap.startFrame] ?? 0)
    const ll = gameToLatLng(fr[i].PositionX, fr[i].PositionZ)
    if (runColor === '') { runColor = col; run = [ll] }
    else if (col !== runColor) { run.push(ll); flush(); runColor = col; run = [ll] }
    else run.push(ll)
  }
  flush()
}

function redraw() {
  if (!map || !overlay) return
  overlay.clearLayers()
  const { refLap, cmpLap, corners, start } = props
  const cmpFr = props.cmpFrames ?? props.frames

  // 真賽道幾何（鎖定官方賽道時）：先畫在最底層 —— 路面 + 內外緣 + 中心線
  const g = props.trackGeom
  if (g && g.cx.length > 1) {
    const outer = g.ox.map((x, i) => gameToLatLng(x, g.oz[i]))
    const inner = g.ix.map((x, i) => gameToLatLng(x, g.iz[i]))
    const center = g.cx.map((x, i) => gameToLatLng(x, g.cz[i]))
    // 路面：外緣為外環、內緣為洞 → 填出賽道環帶
    L.polygon([outer, inner], { stroke: false, fillColor: '#11151b', fillOpacity: 0.5 }).addTo(overlay)
    L.polygon(outer, { color: '#e8edf2', weight: 1.5, opacity: 0.55, fill: false }).addTo(overlay)
    L.polygon(inner, { color: '#e8edf2', weight: 1.5, opacity: 0.55, fill: false }).addTo(overlay)
    L.polygon(center, { color: '#8b97a6', weight: 1, opacity: 0.45, dashArray: '4 5', fill: false }).addTo(overlay)
  }

  // 兩條線同寬；先全部畫深色 halo（墊在底下，壓在地圖上才不會糊），再畫彩色線
  const refPts = refLap ? lapLatLngs(props.frames, refLap) : null
  const cmpPts = cmpLap ? lapLatLngs(cmpFr, cmpLap) : null
  const HALO = { color: '#0a0d11', weight: 4, opacity: 0.5 }
  if (refPts) L.polyline(refPts, HALO).addTo(overlay)
  if (cmpPts) L.polyline(cmpPts, HALO).addTo(overlay)
  // REF=藍；CMP=橙，或依「掉時間/撿時間」上紅綠（同一條線分段染色）
  if (refPts) L.polyline(refPts, { color: THEME.info, weight: 2, opacity: 1 }).addTo(overlay)
  if (cmpPts) {
    if (colorLoss.value && cmpLap && props.cmpLoss && props.cmpLoss.length) drawLossLine(cmpFr, cmpLap)
    else L.polyline(cmpPts, { color: THEME.warn, weight: 2, opacity: 1 }).addTo(overlay)
  }

  // 比較圈煞車點（紅，白邊以便在橙線上分辨）
  if (cmpLap) {
    for (let i = cmpLap.startFrame; i <= cmpLap.endFrame; i++) {
      const f = cmpFr[i]
      if (f.Brake > 40) {
        L.circleMarker(gameToLatLng(f.PositionX, f.PositionZ),
          { radius: 2.6, color: '#fff', weight: 0.6, fillColor: THEME.danger, fillOpacity: 1 }).addTo(overlay)
      }
    }
  }

  // 彎道編號（每個彎固定色相，跟逐彎表的彎號色塊同色）
  for (const c of corners) {
    const h = cornerHue(c.num)
    const style = `background:hsl(${h} 55% 20%);border-color:hsl(${h} 75% 58%);color:hsl(${h} 90% 82%)`
    const icon = L.divIcon({ className: 'corner-mark', html: `<div class="cm" style="${style}">${c.num}</div>`, iconSize: [18, 18], iconAnchor: [9, 9] })
    L.marker(gameToLatLng(c.apexX, c.apexZ), { icon, interactive: false }).addTo(overlay)
  }

  // 起終點
  if (start) {
    L.circleMarker(gameToLatLng(start.x, start.z),
      { radius: 5, color: THEME.gold, weight: 2, fillColor: THEME.gold, fillOpacity: 0.5 }).addTo(overlay)
  }

  // 只在賽道（refLap）改變時自動 fit，換 cmp 不重置視角（fit 一律用 A 的 refLap）
  if (refLap) {
    const key = `${refLap.startFrame}-${refLap.endFrame}`
    if (key !== fittedKey) {
      const b = L.latLngBounds(lapLatLngs(props.frames, refLap))
      if (b.isValid()) map.fitBounds(b, { padding: [24, 24] })
      fittedKey = key
    }
  }
}

function recenter() {
  if (!map || !props.refLap) return
  const b = L.latLngBounds(lapLatLngs(props.frames, props.refLap))
  if (b.isValid()) map.fitBounds(b, { padding: [24, 24] })
}

// 縮放到某個彎：用 apex 周圍 ±R 公尺的方框 fit 過去（四角換算避免仿射旋轉漏框）
function zoomToCorner(c: Corner) {
  if (!map) return
  const R = 80
  const corners4 = [[-R, -R], [R, -R], [R, R], [-R, R]].map(([dx, dz]) => gameToLatLng(c.apexX + dx, c.apexZ + dz))
  const b = L.latLngBounds(corners4)
  if (b.isValid()) map.fitBounds(b, { padding: [16, 16], maxZoom: TILE_OPTS.maxZoom })
}

onMounted(() => {
  if (!el.value) return
  map = L.map(el.value, {
    crs: makeMapCRS(),
    preferCanvas: true,        // 走線/煞車點走 canvas renderer，數百點也順
    attributionControl: false,
    zoomControl: true,
    zoomSnap: 0.5,
    maxZoom: TILE_OPTS.maxZoom,
    minZoom: TILE_OPTS.minZoom,
    zoomAnimation: false,
    fadeAnimation: false,
  })
  tiles = L.tileLayer(TILE_URL, {
    minZoom: TILE_OPTS.minZoom,
    maxNativeZoom: TILE_OPTS.maxNativeZoom,
    maxZoom: TILE_OPTS.maxZoom,
    noWrap: true,
    keepBuffer: 4,
  })
  tiles.addTo(map)
  overlay = L.layerGroup().addTo(map)

  // 容器尺寸常在掛載後才定，延遲 invalidate 再 fit
  setTimeout(() => { map?.invalidateSize(); fittedKey = ''; redraw() }, 200)
  ro = new ResizeObserver(() => map?.invalidateSize())
  ro.observe(el.value)
})

onUnmounted(() => {
  ro?.disconnect(); ro = null
  map?.remove(); map = null; overlay = null
})

watch(() => [props.frames, props.refLap, props.cmpLap, props.cmpFrames, props.corners, props.trackGeom, props.cmpLoss], () => nextTick(redraw), { deep: false })
// 逐彎表點某個彎 → 縮放過去（不重畫，只移動視角）
watch(() => props.focusCorner, (c) => { if (c) zoomToCorner(c) })

// 同步游標：圖上 hover → 地圖標出車當下位置（marker 直接掛 map，不隨 overlay 重畫清掉）
let hoverMarker: L.CircleMarker | null = null
watch(() => props.hoverPos, (p) => {
  if (!map) return
  if (!p) { hoverMarker?.remove(); hoverMarker = null; return }
  const ll = gameToLatLng(p.x, p.z)
  if (!hoverMarker) {
    hoverMarker = L.circleMarker(ll, { radius: 5, color: '#fff', weight: 2, fillColor: THEME.gold, fillOpacity: 1, interactive: false }).addTo(map)
  } else {
    hoverMarker.setLatLng(ll)
  }
})
</script>

<template>
  <div class="amap-wrap">
    <div ref="el" class="amap"></div>
    <div class="amap-ctrls">
      <button class="amap-btn" :class="{ on: colorLoss }" @click="toggleLoss" title="color compare line by time gain/loss">Δ色</button>
      <button class="amap-btn" @click="cycleBase" title="base map opacity">🗺 {{ basePct }}%</button>
      <button class="amap-btn" @click="recenter" title="recenter">⌖</button>
    </div>
    <div v-if="colorLoss" class="amap-loss-legend mono">
      <span><i style="background:#ff4757"></i>掉時間</span>
      <span><i style="background:#2ed573"></i>撿時間</span>
    </div>
  </div>
</template>

<style>
/* Leaflet marker 在 map pane（component scope 外），故用非 scoped */
.corner-mark .cm {
  width: 18px; height: 18px; border-radius: 50%;
  background: rgba(10, 13, 17, 0.9); border: 1.5px solid #ffffff; color: #ffffff;
  font: bold 10px 'Consolas', monospace; display: flex; align-items: center; justify-content: center;
  box-shadow: 0 0 3px rgba(0,0,0,0.6);
}
</style>

<style scoped>
.amap-wrap { flex: 1; position: relative; min-height: 0; width: 100%; }
.amap { width: 100%; height: 100%; background: #06090d; border-radius: 6px; }
.amap-ctrls { position: absolute; right: 8px; top: 8px; z-index: 500; display: flex; gap: 6px; }
.amap-btn {
  background: #141f2d; border: 1px solid #223145; color: var(--c-dim);
  font-size: 12px; padding: 3px 8px; border-radius: 4px; cursor: pointer; font-family: 'Consolas', monospace;
}
.amap-btn:hover { color: var(--c-accent); border-color: rgba(var(--c-accent-rgb), 0.4); }
.amap-btn.on { color: var(--c-accent); border-color: rgba(var(--c-accent-rgb), 0.5); }
/* 走線上色圖例 */
.amap-loss-legend { position: absolute; left: 8px; bottom: 8px; z-index: 500; display: flex; gap: 10px;
  background: rgba(6,9,13,0.82); border: 1px solid #223145; border-radius: 4px; padding: 3px 8px; font-size: 10px; color: var(--c-text-secondary); }
.amap-loss-legend span { display: inline-flex; align-items: center; gap: 4px; }
.amap-loss-legend i { width: 12px; height: 3px; border-radius: 2px; display: inline-block; }
/* Leaflet 縮放鈕配色 */
.amap .leaflet-bar a { background: #141f2d; color: var(--c-text-secondary); border-color: #223145; }
.amap .leaflet-bar a:hover { background: var(--c-border); color: var(--c-accent); }
</style>
