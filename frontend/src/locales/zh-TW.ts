// 繁體中文字典（基準語言）：其他語言檔以這裡的 key 集合定型，漏翻會編譯錯誤

// desc 與 rows 可帶 HTML（彩色 span），由 PanelGuide 以 v-html 渲染
export interface GuideCard {
  icon: string
  name: string
  tag: string
  desc: string
  rows: [string, string][]
  wide?: boolean
}

export const messages = {
  // ── AppHeader ──
  'header.settings': '設定',

  // ── ReplayBar ──
  'replay.load': '載入錄製檔',
  'replay.toStart': '回到開頭',
  'replay.toEnd': '跳到結尾',
  'replay.loadOther': '載入其他檔案',

  // ── PerfOverlay ──
  'perf.close': 'F8 關閉',

  // ── TrackMap ──
  'map.title': 'FORZA HORIZON 6 衛星地圖',
  'map.autoCenter': '自動置中',
  'map.manual': '手動模式',
  'map.recenter': '置中',

  // ── Panels ──
  'engine.peakHint': '（峰值 = 頂端）',
  'balance.scaleHint': '± {scale}° = 頂/底端',

  // ── SettingsPanel：語言 ──
  'settings.sectionLang': '語言',
  'settings.langLabel': '介面語言',

  // ── SettingsPanel：頂部面板 ──
  'settings.sectionTop': '頂部面板',
  'settings.gaugeToggle': 'RPM / 速度儀表',
  'settings.gaugeStyle': '儀表風格',
  'gaugeStyle.linear.label': '橫條  Linear Bar',
  'gaugeStyle.linear.desc': '水平 RPM 條 + 大速度數字',
  'gaugeStyle.analog.label': '指針  Analog Needle',
  'gaugeStyle.analog.desc': 'SVG 圓形儀表盤 + 旋轉指針',
  'gaugeStyle.minimal.label': '極簡  Minimal',
  'gaugeStyle.minimal.desc': '超大速度數字 + 底部細條',
  'gaugeStyle.f1lights.label': '賽車燈 LED Bars',
  'gaugeStyle.f1lights.desc': '15 顆燈從綠到紅，紅線時閃爍',

  // ── SettingsPanel：效能 ──
  'settings.sectionPerf': '效能',
  'settings.hwAccel': 'GPU 硬體加速',
  'settings.hwAccelOn': '由 GPU 渲染介面（省 CPU，但與遊戲搶 GPU）',
  'settings.hwAccelOff': '軟體渲染（不碰 GPU，改用 CPU）',
  'settings.hwAccelHint': '遊戲掉幀時可兩種都試：GPU 已被遊戲吃滿 → 建議「關閉」走軟體渲染；GPU 有餘裕但 CPU 吃緊 → 改「開啟」。變更後需<strong>重新啟動程式</strong>才生效。',

  // ── SettingsPanel：底部面板配置 ──
  'settings.sectionLayout': '底部面板配置',
  'settings.gaugeOn': '▬  RPM / 速度儀表（開啟）',
  'settings.gaugeOff': '⊘  儀表關閉 — 可使用 4 個面板格',
  'settings.slot': '格 {n}',
  'settings.empty': '— 空白 —',
  'settings.notSelected': '未選擇',
  'panel.inputs': '輸入',
  'panel.engine': '引擎',
  'panel.lap': '圈速',
  'panel.tire': '輪胎',
  'panel.map': '地圖',
  'panel.gforce': 'G 值',
  'panel.dynamics': '車身動態',
  'panel.balance': '操控平衡',
  'panel.minigauge': '小儀表',
  'panel.trace': '數據軌跡',

  // ── SettingsPanel：錄製 ──
  'settings.sectionRec': '錄製設定',
  'settings.recDirDesc': '儲存對話框預設開啟的資料夾',
  'settings.loading': '載入中…',
  'settings.default': '預設',
  'settings.browse': '瀏覽…',
  'settings.resetDir': '還原預設路徑',

  // ── SettingsPanel：UDP ──
  'settings.sectionUdp': 'UDP 連線設定',
  'settings.udpDesc': '對應 Forza 遊戲中「資料輸出」的 IP 與埠號',
  'settings.listenIp': '監聽 IP',
  'settings.port': '埠號 Port',
  'settings.applyUdp': '套用 UDP 設定',
  'settings.udpHint': '套用後會重啟 UDP 監聽，Forza 需設定輸出至相同埠號',

  // ── SettingsPanel：說明連結 ──
  'settings.guideTitle': '面板說明',
  'settings.guideSub': '查看所有面板的數值解讀方式',

  // ── PanelGuide ──
  'guide.back': '← 返回設定',
  'guide.title': 'HUD 面板說明',
}

export const guideCards: GuideCard[] = [
  {
    icon: '◎', name: 'GAUGE', tag: '主儀表 / 小儀表',
    desc: '頂部主儀表（橫條／指針／極簡／賽車燈 四種風格）與底部「小儀表」面板（可切 ARC 弧形／BAR 條形）共用的判讀方式。',
    rows: [
      ['弧形 / 條形填充', '目前轉速佔最高轉速的比例'],
      ['指針 / 填充顏色', '<span class="c-green">綠</span> = 正常 · <span class="c-amber">橘</span> = 75%+ · <span class="c-red">紅</span> = 90%+ 接近紅線'],
      ['中央大數字', '檔位（R=倒車、N=空檔、1–9=前進檔）'],
      ['速度數字', '目前車速（km/h）'],
      ['P 圖示', '亮起 = 手剎車作動中'],
    ],
  },
  {
    icon: '⌖', name: 'INPUTS', tag: '輸入監控',
    desc: '即時顯示控制器輸入，30 Hz 更新。',
    rows: [
      ['<span class="c-green">THR</span>', '油門 0–100%'],
      ['<span class="c-red">BRK</span>', '煞車 0–100%'],
      ['<span class="c-amber">CLT</span>', '離合器 0–100%'],
      ['<span class="c-amber">STR</span>', '轉向；條形以中心線為基準，正值往右、負值往左'],
      ['折線圖', '<span class="c-green">綠</span>=油門 · <span class="c-red">紅</span>=煞車 · <span class="c-amber">橘</span>=離合器；近 4 秒滾動歷史，右上角 ▲/▼ 可折疊'],
    ],
  },
  {
    icon: '◉', name: 'TIRE', tag: '輪胎狀態',
    desc: '四個格子對應 FL（左前）、FR（右前）、RL（左後）、RR（右後）。',
    rows: [
      ['溫度（°C）', '<span class="c-blue">藍</span> &lt;50° 冷 · <span class="c-green">綠</span> 50–90° 最佳 · <span class="c-amber">橘</span> 90–120° 過熱 · <span class="c-red">紅</span> &gt;120° 危險'],
      ['SLIP 條', '滑移率；中心=0。<span class="c-amber">橘→右</span> = 加速空轉；<span class="c-blue">藍→左</span> = 制動鎖死'],
      ['右側垂直條', '懸吊行程（0%=回彈、100%=壓縮），反映該角落載重'],
      ['右上百分比', '懸吊壓縮量數值'],
    ],
  },
  {
    icon: '⚡', name: 'ENGINE', tag: '引擎輸出',
    desc: '動力輸出、增壓與燃油，附滾動歷史折線圖。',
    rows: [
      ['POWER / HP', '目前馬力輸出；▲ 為本局峰值'],
      ['TORQUE / Nm', '目前扭力輸出；▲ 為本局峰值'],
      ['折線圖', '<span class="c-green">綠線</span> = 馬力 · <span class="c-purple">紫線</span> = 扭力（近 4 秒滾動，縱軸為各自峰值比例），右上角 ▲/▼ 可折疊'],
      ['BOOST', '渦輪增壓（bar），上限 3.0 bar'],
      ['FUEL', '剩餘燃油百分比'],
    ],
  },
  {
    icon: '⏱', name: 'LAP TIMES', tag: '圈速資訊',
    desc: '僅正式比賽有數據；自由行駛 / 開放世界顯示 <span class="mono dim">--:--.---</span>。',
    rows: [
      ['<span class="c-green">CURRENT</span>', '本圈已跑時間'],
      ['<span class="c-purple">BEST LAP</span>', '本局最佳圈速'],
      ['LAST LAP', '上一圈完成時間'],
      ['LAP', '目前圈數'],
      ['POS', '目前比賽名次'],
      ['TIME', '本局比賽總經過時間'],
    ],
  },
  {
    icon: '⊖', name: 'HANDLING BALANCE', tag: '操控平衡', wide: true,
    desc: '計算方式：<span class="mono">前軸平均滑移角 − 後軸平均滑移角</span>。半圓弧形儀表盤，指針指示目前平衡狀態。',
    rows: [
      ['<span class="c-amber">← OVER（左）</span>', '<strong>轉向過度</strong>：後輪滑移 &gt; 前輪，車尾要甩出去'],
      ['<span class="c-green">NEUTRAL（中）</span>', '前後輪負荷均衡，最理想的狀態'],
      ['<span class="c-blue">UNDER →（右）</span>', '<strong>轉向不足</strong>：前輪滑移 &gt; 後輪，車頭推出去轉不進去'],
      ['大數字 ±°', '前後滑移角差值；越大代表失衡越嚴重'],
      ['FRONT / REAR °', '各軸實際平均滑移角及本局峰值（PK）'],
      ['底部折線圖', '近 4 秒平衡歷史；中線=NEUTRAL，往上=UNDER，往下=OVER'],
    ],
  },
  {
    icon: '✕', name: 'G-FORCE', tag: 'G 力',
    desc: '圓形圖顯示當前合力向量，殘影可看出過彎 G 力曲線。',
    rows: [
      ['光點位置', '往上=加速、往下=煞車、往左/右=側向力'],
      ['圓環', '內圈=1G，外圈=2G'],
      ['LATERAL', '橫向 G 力（左 / 右）'],
      ['LONGITUDINAL', '縱向 G 力（加速 / 煞車）'],
      ['COMBINED', '合力大小，代表體感總 G 力'],
      ['顏色', '暗灰 ≤0.3G · <span class="c-green">綠</span> 0.3–0.7G · <span class="c-amber">橘</span> 0.7–1G · <span class="c-red">紅</span> &gt;1G'],
    ],
  },
  {
    icon: '✈', name: 'DYNAMICS', tag: '車身動態',
    desc: '飛機人工地平儀（ADI）概念，顯示車身姿態與懸吊狀態。',
    rows: [
      ['中央圓形儀', '<span class="c-blue">藍色</span>=車身前傾，<span class="c-amber">棕色</span>=車身後仰；地平線傾斜=車身橫滾'],
      ['金色固定準線', '代表駕駛視角，地平線相對移動顯示車身姿態'],
      ['R ±°（Roll）', '車身橫滾角，超過 ±20° 變橘色'],
      ['P ±°（Pitch）', '車身俯仰角，超過 ±10° 變橘色'],
      ['兩側垂直條', 'FL / FR / RL / RR 懸吊壓縮量，越高代表載重越大'],
    ],
  },
  {
    icon: '≈', name: 'DATA TRACE', tag: '數據軌跡',
    desc: '速度・油門・煞車・馬力四線疊圖，用於分析進出彎；點上方數值方塊可切換對應線條顯示。',
    rows: [
      ['<span class="c-blue">SPD</span>', '車速 km/h；圖例顯示本局最高速'],
      ['<span class="c-green">THR</span>', '油門 0–100%'],
      ['<span class="c-red">BRK</span>', '煞車 0–100%'],
      ['<span class="c-amber">HP</span>', '馬力 hp；圖例顯示本局峰值'],
      ['折線圖', '近 4 秒滾動歷史，各線依自身範圍縮放'],
    ],
  },
  {
    icon: '⚑', name: 'MAP', tag: 'GPS 地圖',
    desc: '在 Forza Horizon 6 世界地圖上顯示車輛即時位置與朝向。',
    rows: [
      ['<span class="c-green">▲ 箭頭</span>', '車輛位置，依車身朝向（Yaw）旋轉'],
      ['自動置中', '開啟時地圖跟隨車輛；拖曳地圖會自動切換為手動'],
      ['⌖ 置中', '立即把視角拉回車輛並恢復自動置中'],
      ['滑鼠滾輪', '縮放地圖（zoom 9–14）'],
    ],
  },
]
