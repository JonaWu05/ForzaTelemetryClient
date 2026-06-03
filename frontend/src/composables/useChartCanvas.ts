import { onMounted, onUnmounted, watchEffect, type Ref } from 'vue'

export function useChartCanvas(
  canvasEl: Ref<HTMLCanvasElement | null>,
  logW: number,
  logH: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  getVersion: () => number
): void {
  let rafId = 0
  let pending = false
  let lastCanvas: HTMLCanvasElement | null = null
  let stopWatch: (() => void) | null = null

  function setupCanvas(canvas: HTMLCanvasElement) {
    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    canvas.width  = Math.round((rect.width  || logW) * dpr)
    canvas.height = Math.round((rect.height || logH) * dpr)
  }

  function performDraw() {
    pending = false
    rafId = 0
    const canvas = canvasEl.value
    if (!canvas || document.hidden) return
    if (canvas !== lastCanvas) {
      setupCanvas(canvas)
      lastCanvas = canvas
    }
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(canvas.width / logW, 0, 0, canvas.height / logH, 0, 0)
    ctx.clearRect(0, 0, logW, logH)
    draw(ctx, logW, logH)
  }

  function scheduleDraw() {
    if (pending || document.hidden) return
    pending = true
    rafId = requestAnimationFrame(performDraw)
  }

  function onVisibility() {
    if (!document.hidden) scheduleDraw()
  }

  function onResize() {
    lastCanvas = null
    scheduleDraw()
  }

  onMounted(() => {
    // Fire whenever ring version or canvas element changes (replaces permanent RAF loop)
    stopWatch = watchEffect(() => {
      getVersion()
      canvasEl.value
      scheduleDraw()
    })
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('resize', onResize)
  })

  onUnmounted(() => {
    stopWatch?.()
    if (rafId) cancelAnimationFrame(rafId)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('resize', onResize)
  })
}
