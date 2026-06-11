// 全域 chart 動畫驅動器：所有 canvas 圖表共用「單一」requestAnimationFrame 迴圈，
// 並把重繪上限 cap 在 RENDER_FPS——避免在高更新率螢幕（如 144Hz）上每秒重畫上百次。
// 捲動動畫 60fps 已完全滑順，資料仍維持各 chart 自己的推送頻率（30Hz）。

const RENDER_FPS = 60
const MIN_FRAME_MS = 1000 / RENDER_FPS

export interface ChartReg {
  // scrollFrac 為「一個資料步距」的比例（1→0），實際像素位移由 draw 自行換算。
  draw: (scrollFrac: number) => void
  animStart: number
  intervalMs: number
}

const charts = new Set<ChartReg>()
let rafId = 0
let lastRenderTs = 0

function frame(ts: number) {
  rafId = 0
  if (document.hidden || charts.size === 0) return   // 隱藏／無圖表時停擺，下次 kick 再啟動
  if (ts - lastRenderTs < MIN_FRAME_MS) {
    rafId = requestAnimationFrame(frame)             // 未到重繪時間：跳過這幀但維持迴圈
    return
  }
  lastRenderTs = ts

  let active = false
  for (const c of charts) {
    const t = Math.min((ts - c.animStart) / c.intervalMs, 1)
    c.draw(1 - t)
    if (t < 1) active = true
  }
  if (active) rafId = requestAnimationFrame(frame)
}

export function registerChart(reg: ChartReg) {
  charts.add(reg)
}

export function unregisterChart(reg: ChartReg) {
  charts.delete(reg)
  if (charts.size === 0 && rafId) {
    cancelAnimationFrame(rafId)
    rafId = 0
  }
}

// kickChart：某個 chart 收到新資料，重置其捲動起點並（必要時）啟動共用迴圈。
export function kickChart(reg: ChartReg, now: number, intervalMs: number) {
  reg.animStart = now
  reg.intervalMs = intervalMs
  if (!rafId && !document.hidden) {
    rafId = requestAnimationFrame(frame)
  }
}
