import { type Ref, onUnmounted, watch } from 'vue'
import { registerChart, unregisterChart, kickChart, type ChartReg } from './chartDriver'

const CHART_FPS = 30

export const CHART_LEN = 120
export const BUF_LEN = CHART_LEN + 1  // index 0 stays off-screen left during scroll

export function createBuf(): Float32Array {
  return new Float32Array(BUF_LEN)
}

export interface CanvasSeries {
  buf: Float32Array
  head: () => number
  color: string
  lineWidth?: number
  opacity?: number
  mapY: (v: number, ch: number) => number
  enabled?: () => boolean
}

export interface CanvasGridLine {
  yFraction: number
  color?: string
  lineWidth?: number
}

const STD_GRID: CanvasGridLine[] = [
  { yFraction: 0.25 },
  { yFraction: 0.5 },
  { yFraction: 0.75 },
]

export function useCanvasChart(
  canvasRef: Ref<HTMLCanvasElement | null>,
  series: CanvasSeries[],
  options?: { gridLines?: CanvasGridLine[] },
) {
  const grid = options?.gridLines ?? STD_GRID
  let _lastPushMs = 0

  // 快取 context 與尺寸：getContext 每幀重取有成本，而讀 clientWidth/Height
  // 會強迫瀏覽器同步 layout reflow。改為只在掛載與尺寸變動（ResizeObserver）時更新。
  let _ctx: CanvasRenderingContext2D | null = null
  let _cw = 0
  let _ch = 0
  let _ro: ResizeObserver | null = null

  function measure(canvas: HTMLCanvasElement) {
    _cw = canvas.clientWidth
    _ch = canvas.clientHeight
  }

  function draw(scrollFrac: number) {
    const canvas = canvasRef.value
    const ctx = _ctx
    if (!canvas || !ctx) return
    const cw = _cw
    const ch = _ch
    if (cw <= 0 || ch <= 0) return

    const dpr = window.devicePixelRatio || 1
    const pw = Math.round(cw * dpr)
    const ph = Math.round(ch * dpr)
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, cw, ch)

    for (const g of grid) {
      const y = ch * g.yFraction
      ctx.strokeStyle = g.color ?? '#0d1a26'
      ctx.lineWidth = g.lineWidth ?? 0.5
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(cw, y)
      ctx.stroke()
    }

    const stepW = cw / (CHART_LEN - 1)
    const scrollX = stepW * scrollFrac
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, cw, ch)
    ctx.clip()

    for (const s of series) {
      if (s.enabled && !s.enabled()) continue
      ctx.globalAlpha = s.opacity ?? 1
      ctx.strokeStyle = s.color
      ctx.lineWidth = s.lineWidth ?? 1.5
      ctx.lineJoin = 'round'
      ctx.beginPath()
      const head = s.head()
      for (let j = 0; j < BUF_LEN; j++) {
        const x = (j - 1) * stepW + scrollX
        const v = s.buf[(head + 1 + j) % BUF_LEN]
        const y = s.mapY(v, ch)
        if (j === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }

    ctx.globalAlpha = 1
    ctx.restore()
  }

  const reg: ChartReg = {
    draw,
    animStart: 0,
    intervalMs: 33,
  }

  function tryPush(now: number): boolean {
    if (document.hidden) return false
    if (now - _lastPushMs < 1000 / CHART_FPS) return false
    const interval = _lastPushMs > 0 ? Math.max(now - _lastPushMs, 16) : reg.intervalMs
    _lastPushMs = now
    kickChart(reg, now, interval)
    return true
  }

  watch(canvasRef, (canvas) => {
    _ro?.disconnect()
    _ro = null
    if (canvas) {
      _ctx = canvas.getContext('2d')
      measure(canvas)
      _ro = new ResizeObserver(() => { measure(canvas); draw(0) })
      _ro.observe(canvas)
      registerChart(reg)
      draw(0)
    } else {
      _ctx = null
      unregisterChart(reg)
    }
  })
  onUnmounted(() => {
    _ro?.disconnect()
    _ro = null
    unregisterChart(reg)
  })

  return { tryPush }
}
