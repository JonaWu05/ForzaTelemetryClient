// 使用說明頁面：顯示 UDP 設定步驟與各面板功能說明，含返回設定頁按鈕
<script lang="ts" setup>
const emit = defineEmits<{ 'back': [] }>()
</script>

<template>
  <div class="guide-root">
    <div class="guide-header">
      <button class="back-btn" @click="emit('back')">← 返回設定</button>
      <div class="guide-title">HUD 面板說明</div>
      <div class="guide-sub">Forza Horizon 6 Telemetry Client</div>
    </div>

    <div class="guide-grid">

      <!-- GAUGE -->
      <div class="guide-card">
        <div class="card-head">
          <span class="card-icon">◎</span>
          <span class="card-name">GAUGE</span>
          <span class="card-tag">小儀表 / 大儀表</span>
        </div>
        <p class="card-desc">主要轉速儀表，小儀表可切換 ARC / BAR 兩種樣式。</p>
        <table class="card-table">
          <tbody>
            <tr><td>弧形 / 條形填充</td><td>目前轉速佔最高轉速的比例</td></tr>
            <tr>
              <td>指針 / 填充顏色</td>
              <td>
                <span class="c-green">綠</span> = 正常 ·
                <span class="c-amber">橘</span> = 75%+ ·
                <span class="c-red">紅</span> = 90%+ 接近紅線
              </td>
            </tr>
            <tr><td>中央大數字</td><td>檔位（R=倒車、N=空檔、1–9=前進檔）</td></tr>
            <tr><td>速度數字</td><td>目前車速（km/h）</td></tr>
            <tr><td>P 圖示</td><td>亮起 = 手剎車作動中</td></tr>
          </tbody>
        </table>
      </div>

      <!-- INPUTS -->
      <div class="guide-card">
        <div class="card-head">
          <span class="card-icon">⌖</span>
          <span class="card-name">INPUTS</span>
          <span class="card-tag">輸入監控</span>
        </div>
        <p class="card-desc">即時顯示控制器輸入，30 Hz 更新。</p>
        <table class="card-table">
          <tbody>
            <tr><td><span class="c-green">THR</span></td><td>油門 0–100%</td></tr>
            <tr><td><span class="c-red">BRK</span></td><td>煞車 0–100%</td></tr>
            <tr><td><span class="c-amber">CLT</span></td><td>離合器 0–100%</td></tr>
            <tr><td><span class="c-amber">STR</span></td><td>轉向；條形以中心線為基準，正值往右、負值往左</td></tr>
            <tr>
              <td>折線圖</td>
              <td>
                <span class="c-green">綠</span>=油門 ·
                <span class="c-red">紅</span>=煞車 ·
                <span class="c-amber">橘</span>=離合器；近 4 秒滾動歷史，右上角 ▲/▼ 可折疊
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- TIRE -->
      <div class="guide-card">
        <div class="card-head">
          <span class="card-icon">◉</span>
          <span class="card-name">TIRE</span>
          <span class="card-tag">輪胎狀態</span>
        </div>
        <p class="card-desc">四個格子對應 FL（左前）、FR（右前）、RL（左後）、RR（右後）。</p>
        <table class="card-table">
          <tbody>
            <tr>
              <td>溫度（°C）</td>
              <td>
                <span class="c-blue">藍</span> &lt;50° 冷 ·
                <span class="c-green">綠</span> 50–90° 最佳 ·
                <span class="c-amber">橘</span> 90–120° 過熱 ·
                <span class="c-red">紅</span> &gt;120° 危險
              </td>
            </tr>
            <tr>
              <td>SLIP 條</td>
              <td>
                滑移率；中心=0。
                <span class="c-amber">橘→右</span> = 加速空轉；
                <span class="c-blue">藍→左</span> = 制動鎖死
              </td>
            </tr>
            <tr><td>右側垂直條</td><td>懸吊行程（0%=回彈、100%=壓縮），反映該角落載重</td></tr>
            <tr><td>右上百分比</td><td>懸吊壓縮量數值</td></tr>
          </tbody>
        </table>
      </div>

      <!-- ENGINE -->
      <div class="guide-card">
        <div class="card-head">
          <span class="card-icon">⚡</span>
          <span class="card-name">ENGINE</span>
          <span class="card-tag">引擎輸出</span>
        </div>
        <p class="card-desc">動力輸出、增壓與燃油，附滾動歷史折線圖。</p>
        <table class="card-table">
          <tbody>
            <tr><td>POWER / HP</td><td>目前馬力輸出；▲ 為本局峰值</td></tr>
            <tr><td>TORQUE / Nm</td><td>目前扭力輸出；▲ 為本局峰值</td></tr>
            <tr>
              <td>折線圖</td>
              <td>
                <span class="c-green">綠線</span> = 馬力 ·
                <span class="c-purple">紫線</span> = 扭力（近 4 秒滾動，縱軸為各自峰值比例），右上角 ▲/▼ 可折疊
              </td>
            </tr>
            <tr><td>BOOST</td><td>渦輪增壓（bar），上限 3.0 bar</td></tr>
            <tr><td>FUEL</td><td>剩餘燃油百分比</td></tr>
          </tbody>
        </table>
      </div>

      <!-- LAP TIMES -->
      <div class="guide-card">
        <div class="card-head">
          <span class="card-icon">⏱</span>
          <span class="card-name">LAP TIMES</span>
          <span class="card-tag">圈速資訊</span>
        </div>
        <p class="card-desc">
          僅正式比賽有數據；自由行駛 / 開放世界顯示 <span class="mono dim">--:--.---</span>。
        </p>
        <table class="card-table">
          <tbody>
            <tr><td><span class="c-green">CURRENT</span></td><td>本圈已跑時間</td></tr>
            <tr><td><span class="c-purple">BEST LAP</span></td><td>本局最佳圈速</td></tr>
            <tr><td>LAST LAP</td><td>上一圈完成時間</td></tr>
            <tr><td>LAP</td><td>目前圈數</td></tr>
            <tr><td>POS</td><td>目前比賽名次</td></tr>
            <tr><td>TIME</td><td>本局比賽總經過時間</td></tr>
          </tbody>
        </table>
      </div>

      <!-- HANDLING BALANCE -->
      <div class="guide-card wide">
        <div class="card-head">
          <span class="card-icon">⊖</span>
          <span class="card-name">HANDLING BALANCE</span>
          <span class="card-tag">操控平衡</span>
        </div>
        <p class="card-desc">
          計算方式：<span class="mono">前軸平均滑移角 − 後軸平均滑移角</span>。
          半圓弧形儀表盤，指針指示目前平衡狀態。
        </p>
        <table class="card-table">
          <tbody>
            <tr>
              <td><span class="c-amber">← OVER（左）</span></td>
              <td><strong>轉向過度</strong>：後輪滑移 &gt; 前輪，車尾要甩出去</td>
            </tr>
            <tr>
              <td><span class="c-green">NEUTRAL（中）</span></td>
              <td>前後輪負荷均衡，最理想的狀態</td>
            </tr>
            <tr>
              <td><span class="c-blue">UNDER →（右）</span></td>
              <td><strong>轉向不足</strong>：前輪滑移 &gt; 後輪，車頭推出去轉不進去</td>
            </tr>
            <tr><td>大數字 ±°</td><td>前後滑移角差值；越大代表失衡越嚴重</td></tr>
            <tr><td>FRONT / REAR °</td><td>各軸實際平均滑移角及本局峰值（PK）</td></tr>
            <tr><td>底部折線圖</td><td>近 4 秒平衡歷史；中線=NEUTRAL，往上=UNDER，往下=OVER</td></tr>
          </tbody>
        </table>
      </div>

      <!-- G-FORCE -->
      <div class="guide-card">
        <div class="card-head">
          <span class="card-icon">✕</span>
          <span class="card-name">G-FORCE</span>
          <span class="card-tag">G 力</span>
        </div>
        <p class="card-desc">圓形圖顯示當前合力向量，殘影可看出過彎 G 力曲線。</p>
        <table class="card-table">
          <tbody>
            <tr><td>光點位置</td><td>往上=加速、往下=煞車、往左/右=側向力</td></tr>
            <tr><td>圓環</td><td>內圈=1G，外圈=2G</td></tr>
            <tr><td>LATERAL</td><td>橫向 G 力（左 / 右）</td></tr>
            <tr><td>LONGITUDINAL</td><td>縱向 G 力（加速 / 煞車）</td></tr>
            <tr><td>COMBINED</td><td>合力大小，代表體感總 G 力</td></tr>
            <tr>
              <td>顏色</td>
              <td>
                暗灰 ≤0.3G ·
                <span class="c-green">綠</span> 0.3–0.7G ·
                <span class="c-amber">橘</span> 0.7–1G ·
                <span class="c-red">紅</span> &gt;1G
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- DYNAMICS -->
      <div class="guide-card">
        <div class="card-head">
          <span class="card-icon">✈</span>
          <span class="card-name">DYNAMICS</span>
          <span class="card-tag">車身動態</span>
        </div>
        <p class="card-desc">飛機人工地平儀（ADI）概念，顯示車身姿態與懸吊狀態。</p>
        <table class="card-table">
          <tbody>
            <tr>
              <td>中央圓形儀</td>
              <td>
                <span class="c-blue">藍色</span>=車身前傾，<span class="c-amber">棕色</span>=車身後仰；
                地平線傾斜=車身橫滾
              </td>
            </tr>
            <tr><td>金色固定準線</td><td>代表駕駛視角，地平線相對移動顯示車身姿態</td></tr>
            <tr><td>R ±°（Roll）</td><td>車身橫滾角，超過 ±20° 變橘色</td></tr>
            <tr><td>P ±°（Pitch）</td><td>車身俯仰角，超過 ±10° 變橘色</td></tr>
            <tr><td>兩側垂直條</td><td>FL / FR / RL / RR 懸吊壓縮量，越高代表載重越大</td></tr>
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
  border-left: 3px solid #00dfa8;
  padding-left: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.back-btn {
  background: transparent;
  border: none;
  color: #4a6475;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.5px;
  cursor: pointer;
  padding: 0;
  text-align: left;
  margin-bottom: 4px;
  transition: color 0.2s;
}
.back-btn:hover { color: #00dfa8; }

.guide-title {
  font-size: 20px;
  font-weight: 800;
  color: #ffffff;
  letter-spacing: 1px;
}

.guide-sub {
  font-size: 11px;
  color: #4a6475;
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
  background: #0e1620;
  border: 1px solid #1a2535;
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
  color: #00dfa8;
  flex-shrink: 0;
}

.card-name {
  font-size: 13px;
  font-weight: 800;
  color: #ffffff;
  letter-spacing: 1px;
  font-family: 'Consolas', monospace;
}

.card-tag {
  font-size: 10px;
  color: #4a6475;
  font-weight: 600;
  letter-spacing: 1px;
  margin-left: auto;
}

.card-desc {
  font-size: 12px;
  color: #8aa8be;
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
  color: #8aa8be;
  line-height: 1.5;
}

.card-table td:first-child {
  color: #c8dae8;
  font-weight: 700;
  white-space: nowrap;
  padding-right: 14px;
  width: 1%;
}

.card-note {
  font-size: 11px;
  color: #4a6475;
  font-style: italic;
}

.c-green  { color: #00dfa8; }
.c-amber  { color: #ffa502; }
.c-red    { color: #ff4757; }
.c-blue   { color: #60a5fa; }
.c-purple { color: #a78bfa; }
</style>
