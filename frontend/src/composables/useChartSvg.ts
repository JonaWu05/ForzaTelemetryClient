import { type Ref, onUnmounted } from 'vue'
import { chartFps } from './useChartSettings'

export const CHART_LEN = 120
export const BUF_LEN = CHART_LEN + 1  // index 0 stays off-screen left during scroll

export function createBuf(): Float32Array {
  return new Float32Array(BUF_LEN)
}

// Precompute SVG x-coordinate strings once — never recalculated per frame.
export function makeXStrings(cw: number): readonly string[] {
  const STEP_W = cw / (CHART_LEN - 1)
  return Array.from({ length: BUF_LEN }, (_, j) => ((j - 1) * STEP_W).toFixed(1))
}

// Reused across calls — safe because JS is single-threaded and join() copies before return.
const _buildParts = new Array<string>(BUF_LEN)

// Build SVG polyline points string from a ring buffer.
// head = index of most recently written element.
// j=0 → oldest (off-screen left), j=BUF_LEN-1 → newest (right edge).
export function buildPoints(
  buf: Float32Array,
  head: number,
  xStrs: readonly string[],
  mapY: (v: number) => string,
): string {
  for (let j = 0; j < BUF_LEN; j++) {
    _buildParts[j] = `${xStrs[j]},${mapY(buf[(head + 1 + j) % BUF_LEN])}`
  }
  return _buildParts.join(' ')
}

// Manages RAF scroll animation and push-rate throttling.
// Skips all work when document is hidden (game in foreground fullscreen).
export function useSvgAnim(chartGroup: Ref<SVGGElement | null>, stepW: number) {
  let _rafId = 0, _animStart = 0, _intervalMs = 33, _lastPushMs = 0

  function animFrame() {
    if (document.hidden) { _rafId = 0; return }
    const elapsed = performance.now() - _animStart
    const t = Math.min(elapsed / _intervalMs, 1)
    const x = stepW * (1 - t)
    const g = chartGroup.value
    if (g) {
      if (x > 0.01) g.setAttribute('transform', `translate(${x.toFixed(2)},0)`)
      else g.removeAttribute('transform')
    }
    _rafId = t < 1 ? requestAnimationFrame(animFrame) : 0
  }

  // Call on each telemetry tick. Returns true if the push was accepted (rate not exceeded).
  function tryPush(now: number): boolean {
    if (document.hidden) return false
    if (now - _lastPushMs < 1000 / chartFps.value) return false
    _intervalMs = _lastPushMs > 0 ? Math.max(now - _lastPushMs, 16) : _intervalMs
    _lastPushMs = now
    if (_rafId) cancelAnimationFrame(_rafId)
    _animStart = now
    _rafId = requestAnimationFrame(animFrame)
    return true
  }

  onUnmounted(() => { if (_rafId) cancelAnimationFrame(_rafId) })

  return { tryPush }
}
