import { ref, computed, isRef, type Ref, type ComputedRef } from 'vue'


export function useRingBuffer<T>(length: number, init: () => T) {
  const buffer = Array.from({ length }, init)
  const out = Array.from({ length }, init)
  let _writeIdx = 0
  const version = ref(0)

  function push(item: T): void {
    buffer[_writeIdx] = item
    _writeIdx = (_writeIdx + 1) % length
    version.value++
  }

  function readOrdered(): T[] {
    for (let i = 0; i < length; i++) {
      out[i] = buffer[(_writeIdx + i) % length]
    }
    return out
  }

  return {
    push,
    buffer,
    get writeIdx() { return _writeIdx },
    version,
    length,
    readOrdered,
  }
}

interface NumberRing {
  version: Ref<number>
  readOrdered: () => number[]
  length: number
}


export function toChartPoints(
  ring: NumberRing,
  chartW: number,
  chartH: number,
  maxRef: Ref<number> | number,
  margin = 2
): ComputedRef<string> {
  const { length } = ring
  const preX = Array.from({ length }, (_, i) => Math.round((i / (length - 1)) * chartW))
  return computed(() => {
    ring.version.value
    const mx = isRef(maxRef) ? maxRef.value : maxRef
    const ordered = ring.readOrdered()
    let pts = ''
    for (let i = 0; i < length; i++) {
      if (i > 0) pts += ' '
      pts += `${preX[i]},${Math.round(chartH - (ordered[i] / mx) * (chartH - margin))}`
    }
    return pts
  })
}
