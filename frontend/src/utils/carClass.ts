export interface CarClassInfo {
  label: string
  bg: string
  fg: string
}

export function getCarClassInfo(pi: number): CarClassInfo {
  if (pi >= 999) return { label: 'X',  bg: '#22c55e', fg: '#000' }
  if (pi >= 901) return { label: 'R',  bg: '#ff4500', fg: '#fff' }
  if (pi >= 801) return { label: 'S2', bg: '#06c8c8', fg: '#000' }
  if (pi >= 701) return { label: 'S1', bg: '#7c3aed', fg: '#fff' }
  if (pi >= 601) return { label: 'A',  bg: '#e8005a', fg: '#fff' }
  if (pi >= 501) return { label: 'B',  bg: '#e03030', fg: '#fff' }
  if (pi >= 401) return { label: 'C',  bg: '#f5c400', fg: '#000' }
  if (pi > 0)    return { label: 'D',  bg: '#00b4f0', fg: '#000' }
  return { label: '?', bg: '#3a4a5a', fg: '#aaa' }
}
