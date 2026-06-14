// FH6 世界座標 ↔ 瓦片地圖的共用校正（與 TrackMap.vue 同一組常數，來自 fh6-tel 的 FH6_JAPAN preset）
// 兩點校正：world(PositionX, PositionZ) → z=14 絕對像素 → 自訂 CRS(1,0,1,0) 下的 Leaflet 座標
import L from 'leaflet'

const CAL_SCALE_X = 0.37236
const CAL_SCALE_Z = 0.37224
const CAL_ORIGIN_X = 2_089_530
const CAL_ORIGIN_Z = 2_088_863
const Z14_FACTOR = 16384 // 2^14

// 標準 XYZ 瓦片金字塔（gdal2tiles）左上原點、Y 往下遞增，故用 (1,0,1,0) 不翻轉 Y
export function makeMapCRS(): L.CRS {
  return L.Util.extend({}, L.CRS.Simple, {
    transformation: new L.Transformation(1, 0, 1, 0),
  }) as L.CRS
}

export function gameToLatLng(gameX: number, gameZ: number): L.LatLng {
  const pixelX = gameX * CAL_SCALE_X + CAL_ORIGIN_X
  const pixelY = -gameZ * CAL_SCALE_Z + CAL_ORIGIN_Z
  return new L.LatLng(pixelY / Z14_FACTOR, pixelX / Z14_FACTOR)
}

// 瓦片只到 z14，但 maxZoom 開到 17 → 放大時底圖自動上採樣（會糊），向量走線仍清晰
export const TILE_OPTS = { minZoom: 9, maxNativeZoom: 14, maxZoom: 17 }
// 本機 fh6-tel 瓦片（frontend/public/maps）
export const TILE_URL = '/maps/{z}/{y}/{x}.jpg'
