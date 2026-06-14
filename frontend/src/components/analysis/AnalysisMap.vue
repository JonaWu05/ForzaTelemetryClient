// 分析走線圖（Leaflet 版）：在 FH6 世界地圖瓦片上疊 ref/cmp 走線、彎道編號、煞車點、起終點。
// 縮放/平移用 Leaflet 內建；底圖只到 z14，放大超過時底圖上採樣、向量走線仍清晰。
<script lang="ts" setup>
import { onMounted, onUnmounted, watch, ref, nextTick } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Telemetry } from '../../types/telemetry'
import type { Corner, Lap, TrackGeometry } from '../../composables/analysis/useAnalysis'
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
}>()

const el = ref<HTMLElement | null>(null)
let map: L.Map | null = null
let overlay: L.LayerGroup | null = null
let ro: ResizeObserver | null = null
let fittedKey = ''   // 已 fit 過的賽道（refLap）識別字，避免每次換 cmp 都重置視角

function lapLatLngs(fr: Telemetry[], lap: Lap): L.LatLng[] {
  const out: L.LatLng[] = []
  for (let i = lap.startFrame; i <= lap.endFrame; i++) {
    const f = fr[i]
    out.push(gameToLatLng(f.PositionX, f.PositionZ))
  }
  return out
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
  const HALO = { color: '#0a0d11', weight: 6, opacity: 0.55 }
  if (refPts) L.polyline(refPts, HALO).addTo(overlay)
  if (cmpPts) L.polyline(cmpPts, HALO).addTo(overlay)
  // REF=藍、CMP=橙（跟選單/標籤配色一致）
  if (refPts) L.polyline(refPts, { color: THEME.info, weight: 3, opacity: 1 }).addTo(overlay)
  if (cmpPts) L.polyline(cmpPts, { color: THEME.warn, weight: 3, opacity: 1 }).addTo(overlay)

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

  // 彎道編號
  for (const c of corners) {
    const icon = L.divIcon({ className: 'corner-mark', html: `<div class="cm">${c.num}</div>`, iconSize: [18, 18], iconAnchor: [9, 9] })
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
  L.tileLayer(TILE_URL, {
    minZoom: TILE_OPTS.minZoom,
    maxNativeZoom: TILE_OPTS.maxNativeZoom,
    maxZoom: TILE_OPTS.maxZoom,
    noWrap: true,
    keepBuffer: 4,
  }).addTo(map)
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

watch(() => [props.frames, props.refLap, props.cmpLap, props.cmpFrames, props.corners, props.trackGeom], () => nextTick(redraw), { deep: false })
</script>

<template>
  <div class="amap-wrap">
    <div ref="el" class="amap"></div>
    <button class="amap-recenter" @click="recenter" title="recenter">⌖</button>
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
.amap-recenter {
  position: absolute; right: 8px; top: 8px; z-index: 500;
  background: #141f2d; border: 1px solid #223145; color: var(--c-dim);
  font-size: 13px; padding: 3px 8px; border-radius: 4px; cursor: pointer;
}
.amap-recenter:hover { color: var(--c-accent); border-color: rgba(var(--c-accent-rgb), 0.4); }
/* Leaflet 縮放鈕配色 */
.amap .leaflet-bar a { background: #141f2d; color: var(--c-text-secondary); border-color: #223145; }
.amap .leaflet-bar a:hover { background: var(--c-border); color: var(--c-accent); }
</style>
