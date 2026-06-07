import { onMounted, onUnmounted, watchEffect, type Ref } from 'vue'

export function useChartCanvas(
  canvasEl: Ref<HTMLCanvasElement | null>,
  logW: number,
  logH: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  getVersion: () => number,
  getScrollOffset?: () => number | null,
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

    if (getScrollOffset) {
      const offset = getScrollOffset()
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, logW, logH)
      ctx.clip()
      if (offset !== null && offset > 0) ctx.translate(offset, 0)
      draw(ctx, logW, logH)
      ctx.restore()
      // Continue animating until scroll window ends (offset returns null)
      if (offset !== null) {
        pending = true
        rafId = requestAnimationFrame(performDraw)
      }
    } else {
      draw(ctx, logW, logH)
    }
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
