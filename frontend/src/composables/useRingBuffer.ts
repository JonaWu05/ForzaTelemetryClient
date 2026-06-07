import { ref } from 'vue'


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

