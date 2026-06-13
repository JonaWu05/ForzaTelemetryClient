// Leaflet 互動地圖，以兩點校正公式將 FH6 世界座標（PositionX/Z）轉換為瓦片地圖像素，顯示玩家即時位置與朝向箭頭
<script lang="ts" setup>
import { onMounted, onUnmounted, watch, ref } from 'vue';
import { t } from '../composables/useI18n';
import type { Telemetry } from '../types/telemetry'
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
;

const props = defineProps<{ telemetry: Telemetry }>();

const mapContainer = ref<HTMLElement | null>(null);
let map: L.Map | null = null;
let playerMarker: L.Marker | null = null;
let arrowEl: HTMLElement | null = null;
let packetCounter = 0;
const POSITION_UPDATE_INTERVAL = 15;
const autoCenter = ref(true);

// fh6-tel uses CRS with transformation (1,0,1,0) — Y is NOT inverted.
// L.CRS.Simple default is (1,0,-1,0) which inverts Y, but standard XYZ tile
// pyramids (gdal2tiles) have top-left origin with Y increasing downward.
const MapCRS = L.Util.extend({}, L.CRS.Simple, {
    transformation: new L.Transformation(1, 0, 1, 0),
}) as L.CRS;

// Calibration: derived from fh6-tel's default FH6_JAPAN preset.
// Two-point calibration: world coords (PositionX, PositionZ) → absolute pixel at z=14.
// Point A: world(-119.49154, 3888.595)  → pixel(2089486, 2087415)
// Point B: world(-7104.7695, -1863.08)  → pixel(2086885, 2089556)
//
// Derived transform:  pixelX = PositionX * 0.37236 + 2089530
//                     pixelY = -PositionZ * 0.37224 + 2088863
// Map center pixel: (2088960, 2088960) → Leaflet (127.5, 127.5) at z=14

const CAL_SCALE_X = 0.37236;
const CAL_SCALE_Z = 0.37224;
const CAL_ORIGIN_X = 2_089_530;
const CAL_ORIGIN_Z = 2_088_863;
const Z14_FACTOR = 16384; // 2^14

const MAP_SETTINGS = {
    minZoom: 9,
    maxZoom: 14,
    defaultZoom: 13,
};

onMounted(() => {
    if (!mapContainer.value) return;

    map = L.map(mapContainer.value, {
        crs: MapCRS,
        zoomControl: false,
        attributionControl: false,
        maxBoundsViscosity: 1.0,
        bounceAtZoomLimits: false,
        fadeAnimation: false,
        zoomAnimation: false,
        markerZoomAnimation: false,
        inertia: false,
    });

    // fh6-tel tile URL format: {z}/{y}/{x}.jpg  (folder=row, file=column)
    L.tileLayer('/maps/{z}/{y}/{x}.jpg', {
        minZoom: MAP_SETTINGS.minZoom,
        maxZoom: MAP_SETTINGS.maxZoom,
        noWrap: true,
        keepBuffer: 4,
        updateWhenZooming: false,
        updateWhenIdle: true,
        updateInterval: 200,
    }).addTo(map);

    const customCarIcon = L.divIcon({
        className: 'custom-leaflet-car',
        html: `<div class="player-pulse"></div><div class="player-arrow">▲</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
    });

    // Map center at pixel (2088960, 2088960) → Leaflet [127.5, 127.5]
    playerMarker = L.marker([127.5, 127.5], { icon: customCarIcon }).addTo(map);

    map.on('dragstart', () => { autoCenter.value = false; });

    setTimeout(() => {
        if (map) {
            map.invalidateSize();
            map.setView(gameCoordsToLatLng(props.telemetry.PositionX, props.telemetry.PositionZ), MAP_SETTINGS.defaultZoom);
            arrowEl = playerMarker?.getElement()?.querySelector('.player-arrow') ?? null;
            updatePlayerMarker(props.telemetry.PositionX, props.telemetry.PositionZ, props.telemetry.Yaw);
        }
    }, 250);
});

function gameCoordsToLatLng(gameX: number, gameZ: number): L.LatLng {
    const pixelX = gameX * CAL_SCALE_X + CAL_ORIGIN_X;
    const pixelY = -gameZ * CAL_SCALE_Z + CAL_ORIGIN_Z;
    // With custom CRS (1,0,1,0): lat = pixelY/scale, lng = pixelX/scale
    return new L.LatLng(pixelY / Z14_FACTOR, pixelX / Z14_FACTOR);
}

function updatePlayerMarker(x: number, z: number, yaw: number) {
    if (!map || !playerMarker) return;

    const newLatLng = gameCoordsToLatLng(x, z);
    playerMarker.setLatLng(newLatLng);

    if (arrowEl) {
        arrowEl.style.transform = `rotate(${yaw}rad)`;
    }

    if (autoCenter.value) {
        packetCounter++;
        if (packetCounter >= POSITION_UPDATE_INTERVAL) {
            packetCounter = 0;
            map.panTo(newLatLng, { animate: false });
        }
    }
}

watch(
    () => [props.telemetry.PositionX, props.telemetry.PositionZ, props.telemetry.Yaw],
    ([newX, newZ, newYaw]) => {
        if (document.hidden) return
        updatePlayerMarker(newX, newZ, newYaw)
    },
);

function resetView() {
    if (!map) return;
    packetCounter = 0;
    autoCenter.value = true;
    map.setView(gameCoordsToLatLng(props.telemetry.PositionX, props.telemetry.PositionZ), MAP_SETTINGS.defaultZoom);
}

onUnmounted(() => {
    if (map) map.remove();
    arrowEl = null;
});
</script>

<template>
    <div class="track-map-container">
        <div class="map-panel">
            <div class="panel-header">
                <div class="panel-title">{{ t('map.title') }}</div>
                <div class="hdr-actions">
                    <button :class="['reset-btn', { 'auto-on': autoCenter }]" @click="autoCenter = !autoCenter">
                        ⊙ {{ autoCenter ? t('map.autoCenter') : t('map.manual') }}
                    </button>
                    <button class="reset-btn" @click="resetView">⌖ {{ t('map.recenter') }}</button>
                </div>
            </div>
            <div ref="mapContainer" class="map-viewport"></div>
        </div>
    </div>
</template>

<style>
.track-map-container {
    width: 100%;
    height: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
}

.map-panel {
    background: var(--c-bg-panel);
    border: 1px solid var(--c-border);
    border-radius: 8px;
    padding: 16px;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
}

.panel-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
    flex: 0 0 auto;
}

.panel-title {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 2px;
    color: var(--c-title);
    border-left: 2px solid var(--c-accent);
    padding-left: 6px;
}

.hdr-actions {
    display: flex;
    gap: 6px;
}

.reset-btn {
    background: #141f2d;
    border: 1px solid #223145;
    color: var(--c-dim);
    font-size: 11px;
    font-weight: bold;
    padding: 4px 12px;
    border-radius: 4px;
    cursor: pointer;
    transition: all 0.2s;
    z-index: 1000;
}

.reset-btn:hover {
    background: var(--c-border);
    border-color: rgba(var(--c-accent-rgb), 0.4);
    color: var(--c-accent);
}

.reset-btn.auto-on {
    border-color: rgba(var(--c-accent-rgb), 0.27);
    color: var(--c-accent);
    background: rgba(var(--c-accent-rgb), 0.04);
}

.map-viewport {
    flex: 1;
    background: #06090d !important;
    border: 2px solid var(--c-border);
    border-radius: 6px;
    position: relative;
    overflow: hidden;
}

.custom-leaflet-car {
    position: relative;
}

.player-arrow {
    position: absolute;
    font-size: 22px;
    color: var(--c-accent);
    transform-origin: center center;
    left: -11px;
    top: -15px;
    z-index: 10;
}

.player-pulse {
    position: absolute;
    width: 38px;
    height: 38px;
    background: rgba(var(--c-accent-rgb), 0.12);
    border: 1.5px solid var(--c-accent);
    border-radius: 50%;
    left: -19px;
    top: -19px;
    animation: none;
    pointer-events: none;
    z-index: 5;
}
/* animation: leaflet-pulse 1.8s infinite ease-out; */

.leaflet-tile {
    transition: none !important;
}

.leaflet-zoom-animated {
    will-change: transform;
}

@keyframes leaflet-pulse {
    0% {
        transform: scale(0.4);
        opacity: 1;
    }

    100% {
        transform: scale(1.5);
        opacity: 0;
    }
}
</style>
