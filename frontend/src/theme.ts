// 全專案色票：CSS 用 applyTheme() 注入的 --c-* 變數，TS/Canvas 直接 import THEME
// carClass.ts 的車輛等級色是 Forza 官方色，不在此列

export const THEME = {
  // 語義色
  accent:  '#00dfa8',
  live:    '#2ed573',
  warn:    '#ffa502',
  danger:  '#ff4757',
  info:    '#60a5fa',
  cold:    '#74b9ff',
  purple:  '#a78bfa',
  gold:    '#ffd700',

  // 背景（深 → 淺）
  bgApp:   '#0a0d11',
  bgDeep:  '#070a0e',
  bgPanel: '#0e1620',

  // 邊框
  border:       '#1a2535',
  borderLight:  '#1e2a35',
  borderStrong: '#2a3f55',

  // 文字（亮 → 暗）
  textBright:    '#ffffff',
  textPrimary:   '#c8dae8',
  textSecondary: '#8aa8be',
  textMuted:     '#5a7a90',
  dim:           '#4a6475',
  title:         '#4e6b82',
  faint:         '#3a5268',
}

function hexToRgbTriplet(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`
}

// 須在 app mount 前呼叫；--c-x-rgb 供 rgba() 調透明度用
export function applyTheme() {
  const root = document.documentElement.style
  for (const [key, hex] of Object.entries(THEME)) {
    const name = '--c-' + key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
    root.setProperty(name, hex)
    root.setProperty(name + '-rgb', hexToRgbTriplet(hex))
  }
}
