// 輕量 i18n：全域 locale ref + 字典查表；t() 讀 locale.value，切換語言時用到的元件自動重渲染
import { ref, computed } from 'vue'
import * as zhTW from '../locales/zh-TW'
import * as en from '../locales/en'

export type { GuideCard } from '../locales/zh-TW'
export type Locale = 'zh-TW' | 'en'
export type MsgKey = keyof typeof zhTW.messages

const dicts = { 'zh-TW': zhTW, 'en': en } as const

export const locale = ref<Locale>('zh-TW')

export function setLocale(l: string) {
  locale.value = l === 'en' ? 'en' : 'zh-TW'
}

// params 以 {name} 插值：t('settings.slot', { n: 2 }) →「格 2」
export function t(key: MsgKey, params?: Record<string, string | number>): string {
  let s: string = dicts[locale.value].messages[key]
  if (params) {
    for (const k in params) s = s.replace('{' + k + '}', String(params[k]))
  }
  return s
}

const guideCards = computed(() => dicts[locale.value].guideCards)

export function useI18n() {
  return { locale, setLocale, t, guideCards }
}
