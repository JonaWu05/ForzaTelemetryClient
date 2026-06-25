# Forza Horizon 6 Telemetry Client

一個給 Forza Horizon 6 用的即時遙測 HUD。遊戲把車輛數據用 UDP 丟出來，這個程式接住之後，用儀表板、圖表、地圖把它們畫出來——轉速、胎溫、G 力、圈速、懸吊狀態通通看得到，還能把整段行駛錄下來慢慢回放分析。

一個一開始為了要刷計時賽調車子看車輛數據還有煞車input時機而產生的工具

前端UI部分使用大量AI協助生產，我自己寫的UI都好醜...


<!-- ── 主畫面截圖 ──────────────────────────────────────────────
     把 Gauge 主分頁的截圖（建議開 2–4 個面板、右上角顯示綠色 LIVE）
     存成 docs/screenshots/hero.png，下面這行就會自動顯示。
     建議寬度 1200px 以上、橫向。
─────────────────────────────────────────────────────────── -->
![主畫面](docs/screenshots/hero.png)

---

## 畫面預覽

<!-- ── 展示截圖 ────────────────────────────────────────────────
     依序把下列檔案放進 docs/screenshots/ 即可顯示。
     缺哪張就先刪掉對應那一列，補上了再加回來。
─────────────────────────────────────────────────────────── -->

| 主儀表四種風格 | 自選資訊面板 |
|:---:|:---:|
| ![儀表風格](docs/screenshots/gauges.png) | ![資訊面板](docs/screenshots/panels.png) |
| 橫條 / 指針 / 大數字 / F1 換檔燈 | INPUTS、TIRE、G-FORCE…最多 4 格 |

| 即時世界地圖 | 錄製回放 |
|:---:|:---:|
| ![地圖](docs/screenshots/map.png) | ![回放](docs/screenshots/replay.png) |
| 顯示車輛位置與朝向 | 拖曳進度條、0.5×–4× 變速 |

---

## 能做什麼

**即時儀表**
- 四種主儀表風格隨你挑：橫條、指針、極簡大數字、F1 換檔燈
- 下方面板自由組合（最多 4 格），有 10 種可以選：

| 面板 | 看什麼 |
|------|--------|
| INPUTS | 油門 / 煞車 / 離合器 / 轉向，附歷史折線圖 |
| ENGINE | 馬力、扭力、增壓、燃油，附輸出曲線 |
| TIRE | 四輪胎溫、滑移、懸吊行程 |
| LAP TIMES | 圈速、最佳圈、名次 |
| G-FORCE | 圓形 G 力圖，有殘影軌跡 |
| HANDLING BALANCE | 轉向過度 / 不足 |
| DYNAMICS | 飛機式姿態儀，看車身俯仰橫滾 |
| DATA TRACE | 速度・油門・煞車・馬力四線疊圖，分析進出彎用 |
| MAP | 小型即時地圖 |
| MINI GAUGE | 精簡轉速 + 速度 |

**錄製與回放**
- 一鍵 REC 把整段遙測全速錄成檔案
- 回放模式支援拖曳進度條、0.5×～4× 變速播放（1× = 真實速度）

**Replay 分析**（分析分頁，不需任何外部賽道資料）
- 自動切圈、抓彎，算出 delta-T 時間差曲線與每個彎的三段速 / 丟失時間
- 速度・油門・煞車・檔位數據曲線、走線疊圖（依快慢上色）
- 理論最速圈、逐圈一致性、車輛狀態調車對比
- A/B 兩份錄製對比（調車前後）、可鎖定賽道真幾何讓彎固定
- 開放 / 點對點賽道也能分析（當單圈處理）
- 原理與操作詳見 [`docs/`](docs/) 下的分析說明文件

**其他**
- 即時世界地圖，顯示車輛位置和朝向（若需自行編譯 瓦片需自行下載，見下方說明）
- 介面中英文切換 (名稱名詞未完全覆蓋)
- GPU 硬體加速開關
- 按 F8 叫出效能浮層
- 所有設定自動儲存

---

## 下載

1. 去 [Releases](../../releases) 下載最新的 `.exe`，執行
2. 照下面把遊戲的資料輸出打開
3. 進遊戲開車，程式右上角從 `IDLE` 變綠色 `LIVE` 就通了


### 遊戲端設定

1. 進入 FH6 → **設定 → 輔助與選項 → HUD 和遊戲性**
2. 捲到最下面找 **資料外流**（Data Out）
3. **資料外流** → 開啟
4. **IP 位址** → 填 `127.0.0.1`（遊戲和 HUD 在同一台電腦的情況）
5. **連接埠** → `20066`

> 遊戲跑在另一台電腦或 Xbox？IP 改填「執行 HUD 那台電腦」的區網 IP（`ipconfig` 查 IPv4 位址），埠號一樣。

## 使用說明

上方四個分頁：

- **Gauge** — 主畫面。儀表 + 自選面板
- **Data** — 所有原始遙測數值的總表，找數據來這
- **Map** — 全螢幕地圖，可縮放、拖曳、自動跟車
- **Analysis** — 載入錄製檔做圈速 / delta-T / 逐彎 / 走線 / 調車分析

右上角 ⚙ 進設定頁，可以調：

- 介面語言（中文 / English）還沒有改完全部的名詞
- 儀表開關和風格
- 下方面板要放哪幾個
- GPU 硬體加速（改了要重開程式）
- 錄製檔預設資料夾
- UDP 監聽 IP / 埠號

設定頁最下面有「面板說明」，每個面板的數值怎麼讀都寫在裡面。

**錄製回放**：最下方那條就是。LIVE 模式按 `● REC` 開錄、`■ STOP` 停；切到 REPLAY 模式載入檔案就能播放，支援變速和拖曳跳轉。

---

## 地圖

地圖底圖用的是 FH6 世界地圖瓦片。**repo 裡不附**。自行編譯想用地圖功能的話，可以從 [fh6-tel](https://github.com/search?q=fh6-tel) 等社群專案自行下載，放到：

```
frontend/public/maps/{z}/{y}/{x}.jpg    # z = 9–14
```

沒放瓦片也完全不影響其他功能，只是地圖分頁沒有底圖而已。

---

## 常見問題

**一直顯示 IDLE，連不上？**
- 遊戲端的 Data Out 確認是「開啟」，埠號跟程式設定頁裡的一致（預設 20066）
- 同一台電腦：IP 填 `127.0.0.1`；跨機器：填 HUD 電腦的區網 IP
- 跨機器連不上多半是 Windows 防火牆擋了 UDP，去防火牆設定放行本程式

**遊戲變卡？**
- 設定頁 → 效能 → 試著切換「GPU 硬體加速」。GPU 被遊戲吃滿就關掉走軟體渲染；GPU 有餘裕但 CPU 緊就開著
- 按 F8 看效能浮層，確認是不是 HUD 的問題

**圈速都是 --:--.--- ？**
- 正常。只有正式比賽才有圈速資料，自由行駛 / 開放世界沒有

---

## 自行編譯

要先裝：[Go 1.23+](https://go.dev/)、[Node.js 20+](https://nodejs.org/)、[Wails CLI](https://wails.io/docs/gettingstarted/installation)

```bash
go install github.com/wailsapp/wails/v2/cmd/wails@latest

git clone https://github.com/JonaWu05/ForzaTelemetryClient.git
cd ForzaTelemetryClient

wails dev      # 開發模式，改前端即時熱更新
wails build    # 打包 .exe，輸出在 build/bin/
```

---

## Tech Stack

- [Wails v2](https://wails.io/) — Go + Web 的桌面應用框架
- Go — UDP 封包接收與解析（FH6 324-byte Car Dash 格式）
- [Vue 3](https://vuejs.org/) + [TypeScript](https://www.typescriptlang.org/) + [Vite](https://vitejs.dev/)
- Canvas 2D 圖表、[Leaflet](https://leafletjs.com/) 地圖

---

## License

[MIT](LICENSE) — 僅涵蓋本專案的程式碼。Forza Horizon 6 及其美術資產（含地圖）版權屬於 Playground Games / Microsoft。
