// ADI（人工地平線）計算 composable：將遙測 Roll/Pitch（rad）轉為度數與 SVG Y 軸偏移，並預先計算俯仰刻度線與坡度刻度位置
import { computed, reactive, watchEffect, type Ref } from 'vue'

const TO_DEG = 180 / Math.PI

export const PITCH_LINES = [
  { deg: 30, halfW: 14 },
  { deg: 20, halfW: 20 },
  { deg: 10, halfW: 26 },
  { deg: -10, halfW: 26 },
  { deg: -20, halfW: 20 },
  { deg: -30, halfW: 14 },
].map(({ deg, halfW }) => ({ y: 100 - deg * 2.5, halfW, label: Math.abs(deg), deg }))

function polarTop(angleDeg: number, r: number): [number, number] {
  const rad = (angleDeg - 90) * (Math.PI / 180)
  return [100 + r * Math.cos(rad), 100 + r * Math.sin(rad)]
}

export const BANK_TICKS = [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60].map(deg => {
  const isLong = [30, 45, 60].includes(Math.abs(deg))
  const [x1, y1] = polarTop(deg, 86)
  const [x2, y2] = polarTop(deg, isLong ? 78 : 82)
  return { x1, y1, x2, y2 }
})

export function useAdi(telemetry: Ref<any> | { value: any }) {
  const rollDeg    = computed(() => telemetry.value.Roll  * TO_DEG)
  const pitchDeg   = computed(() => telemetry.value.Pitch * TO_DEG)
  const pitchOffset = computed(() => Math.max(-72, Math.min(72, pitchDeg.value * 2.5)))

  const suspLeft  = reactive([{ id: 'FL', v: 0 }, { id: 'RL', v: 0 }])
  const suspRight = reactive([{ id: 'FR', v: 0 }, { id: 'RR', v: 0 }])

  watchEffect(() => {
    suspLeft[0].v  = telemetry.value.NormSuspTravelFL
    suspLeft[1].v  = telemetry.value.NormSuspTravelRL
    suspRight[0].v = telemetry.value.NormSuspTravelFR
    suspRight[1].v = telemetry.value.NormSuspTravelRR
  })

  return { rollDeg, pitchDeg, pitchOffset, suspLeft, suspRight }
}

export function suspColor(v: number): string {
  if (v > 0.8) return '#ff4757'
  if (v > 0.5) return '#ffa502'
  return '#00ffbb'
}

export function gColor(g: number): string {
  if (g > 1.0) return '#ff4757'
  if (g > 0.7) return '#ffa502'
  if (g > 0.3) return '#2ed573'
  return '#4a6475'
}

export function tempCol(c: number): string {
  if (c > 120) return '#ff4757'
  if (c > 90)  return '#ffa502'
  if (c > 50)  return '#2ed573'
  return '#74b9ff'
}

export function slipCol(v: number): string {
  const a = Math.abs(v)
  if (a > 0.3) return '#ff4757'
  if (a > 0.1) return '#ffa502'
  return '#4a6475'
}
