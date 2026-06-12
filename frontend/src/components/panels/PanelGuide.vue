// 使用說明頁面：卡片內容來自語言字典 guideCards，文字含彩色 span 故以 v-html 渲染
<script lang="ts" setup>
import { useI18n } from '../../composables/useI18n'

const emit = defineEmits<{ 'back': [] }>()
const { t, guideCards } = useI18n()
</script>

<template>
  <div class="guide-root">
    <div class="guide-header">
      <button class="back-btn" @click="emit('back')">{{ t('guide.back') }}</button>
      <div class="guide-title">{{ t('guide.title') }}</div>
      <div class="guide-sub">Forza Horizon 6 Telemetry Client</div>
    </div>

    <div class="guide-grid">
      <div v-for="card in guideCards" :key="card.name" class="guide-card" :class="{ wide: card.wide }">
        <div class="card-head">
          <span class="card-icon">{{ card.icon }}</span>
          <span class="card-name">{{ card.name }}</span>
          <span class="card-tag">{{ card.tag }}</span>
        </div>
        <p class="card-desc" v-html="card.desc"></p>
        <table class="card-table">
          <tbody>
            <tr v-for="(row, i) in card.rows" :key="i">
              <td v-html="row[0]"></td>
              <td v-html="row[1]"></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped>
.guide-root {
  padding: 20px 24px 32px;
  max-width: 960px;
  margin: 0 auto;
}

.guide-header {
  margin-bottom: 24px;
  border-left: 3px solid var(--c-accent);
  padding-left: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.back-btn {
  background: transparent;
  border: none;
  color: var(--c-dim);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.5px;
  cursor: pointer;
  padding: 0;
  text-align: left;
  margin-bottom: 4px;
  transition: color 0.2s;
}
.back-btn:hover { color: var(--c-accent); }

.guide-title {
  font-size: 20px;
  font-weight: 800;
  color: var(--c-text-bright);
  letter-spacing: 1px;
}

.guide-sub {
  font-size: 11px;
  color: var(--c-dim);
  font-weight: 600;
  letter-spacing: 2px;
  margin-top: 3px;
  text-transform: uppercase;
}

.guide-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}

.guide-card {
  background: var(--c-bg-panel);
  border: 1px solid var(--c-border);
  border-radius: 8px;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.guide-card.wide {
  grid-column: 1 / -1;
}

.card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  border-bottom: 1px solid #131e2b;
  padding-bottom: 10px;
}

.card-icon {
  font-size: 14px;
  color: var(--c-accent);
  flex-shrink: 0;
}

.card-name {
  font-size: 13px;
  font-weight: 800;
  color: var(--c-text-bright);
  letter-spacing: 1px;
  font-family: 'Consolas', monospace;
}

.card-tag {
  font-size: 10px;
  color: var(--c-dim);
  font-weight: 600;
  letter-spacing: 1px;
  margin-left: auto;
}

.card-desc {
  font-size: 12px;
  color: var(--c-text-secondary);
  line-height: 1.6;
}

.card-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.card-table tr {
  border-top: 1px solid #0d1824;
}

.card-table tr:first-child {
  border-top: none;
}

.card-table td {
  padding: 5px 4px;
  vertical-align: top;
  color: var(--c-text-secondary);
  line-height: 1.5;
}

.card-table td:first-child {
  color: var(--c-text-primary);
  font-weight: 700;
  white-space: nowrap;
  padding-right: 14px;
  width: 1%;
}

/* v-html 內容沒有 scoped 屬性，需 :deep */
:deep(.c-green)  { color: var(--c-accent); }
:deep(.c-amber)  { color: var(--c-warn); }
:deep(.c-red)    { color: var(--c-danger); }
:deep(.c-blue)   { color: var(--c-info); }
:deep(.c-purple) { color: var(--c-purple); }
</style>
