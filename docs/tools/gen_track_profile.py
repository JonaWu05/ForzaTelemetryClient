#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
從「內、外邊界兩份錄製檔」產生賽道鎖定設定檔(TrackProfile JSON)。

方法(為什麼這樣可行,詳見 docs/賽道設定檔產生.md):
  - FH6 的 DistanceTraveled 是「投影到賽道中心的賽道參數」,跟車/走線無關
    (實測:內圈、外圈單圈長都一樣 5954)。所以同一個 DT,內外圈就是同一橫截面的兩邊。
  - 用 `DT mod 單圈長` 對齊內外圈 → 每站取中點 = 真‧賽道中心線;左右距離 = 路寬。
  - 在真中心線上算曲率 → 真幾何 apex(車無關,不是玩家走線猜的)。

用法:
  python gen_track_profile.py --outer 外圈.json --inner 內圈.json --name "北部環道" --out northTrack.json

輸出的 JSON 直接放到 frontend/src/data/ 並在 officialTracks.ts 匯入即可。
產生後務必在 App 裡疊圖目視確認:彎位置、L/R 方向、輪廓是否貼合。
"""
import json, math, argparse, statistics

# ── 可調參數 ──────────────────────────────────────────────────────────────
NST            = 480     # 中心線取樣站數(整圈切幾段)
EDGE_SMOOTH    = 5       # 內外緣平滑視窗(站)
CENTER_SMOOTH  = 7       # 中心線平滑視窗
CURV_SMOOTH    = 9       # 曲率平滑視窗
CURV_WIN_M     = 16      # 量行進方向變化的前後弧長(公尺):越大越平滑、越濾雜訊
MIN_RADIUS_M   = 300     # 曲率半徑 < 此值才算一個彎候選(越小越嚴,抓越少)
APEX_MIN_SEP_M = 50      # 兩個 apex 至少相距(公尺),避免同一彎抓多個
CORNER_FLOOR   = 0.4     # 由 apex 往兩側展開到「曲率掉到峰值×此值」當進/出彎邊界
CORNER_MAX_M   = 380     # 進/出彎單側展開上限(公尺)
DOWNSAMPLE     = 3       # 幾何(畫圖用)降採樣:每 N 站取一點


def load(fn):
    """讀 JSONL(每行一筆遙測)。"""
    rows = []
    with open(fn, encoding="utf-8") as f:
        for line in f:
            s = line.strip()
            if s:
                rows.append(json.loads(s))
    return rows


def hyp(ax, az, bx, bz):
    return math.hypot(ax - bx, az - bz)


def movavg(v, w):
    out, h = [], w // 2
    for i in range(len(v)):
        lo, hi = max(0, i - h), min(len(v) - 1, i + h)
        out.append(sum(v[lo:hi + 1]) / (hi - lo + 1))
    return out


def find_start(fr):
    """起點(只為估單圈長用,偏移不影響 DT mod 對齊)。"""
    for i in range(1, len(fr)):
        if fr[i - 1]["DistanceTraveled"] < 0 and fr[i]["DistanceTraveled"] >= 0:
            return i
    for i in range(1, len(fr)):
        if fr[i]["DistanceTraveled"] < fr[i - 1]["DistanceTraveled"] - 100 and fr[i]["DistanceTraveled"] < 100:
            return i
    for i in range(len(fr)):
        if fr[i].get("SpeedMps", 0) > 2:
            return i
    return 0


def lap_length(fr):
    """單圈 DistanceTraveled 長度 = 幾何繞回起點的各圈 DT 跨度中位數(對錨點偏移穩健)。"""
    si = find_start(fr)
    sx, sz = fr[si]["PositionX"], fr[si]["PositionZ"]
    cross, away, bd, bi, vis = [si], False, 1e18, -1, False
    for i in range(si, len(fr)):
        d = hyp(fr[i]["PositionX"], fr[i]["PositionZ"], sx, sz)
        if d > 200:
            away = True
        if away and d < 45:
            vis = True
            if d < bd:
                bd, bi = d, i
        elif vis:
            cross.append(bi); vis, bd, bi, away = False, 1e18, -1, False
    if vis and bi > 0:
        cross.append(bi)
    spans = [fr[b]["DistanceTraveled"] - fr[a]["DistanceTraveled"] for a, b in zip(cross, cross[1:])]
    if not spans:
        raise SystemExit("偵測不到完整圈,無法估單圈長(這份檔有繞完整圈嗎?)")
    return statistics.median(spans)


def edge_line(fr, L, step):
    """把一份邊界檔用 DT mod 單圈長 鋪到各站,取平均位置 → 一條邊界折線。"""
    sx, sz, c = [0.0] * NST, [0.0] * NST, [0] * NST
    for f in fr:
        st = int(round((f["DistanceTraveled"] % L) / step)) % NST
        sx[st] += f["PositionX"]; sz[st] += f["PositionZ"]; c[st] += 1
    xs = [sx[i] / c[i] if c[i] else 0.0 for i in range(NST)]
    zs = [sz[i] / c[i] if c[i] else 0.0 for i in range(NST)]
    for i in range(NST):           # 沒取樣到的站用前一站補
        if c[i] == 0:
            xs[i], zs[i] = xs[i - 1], zs[i - 1]
    return movavg(xs, EDGE_SMOOTH), movavg(zs, EDGE_SMOOTH)


def build(outer_fr, inner_fr, name):
    L = lap_length(inner_fr)        # 內外圈單圈長一致,取一份即可
    step = L / NST
    ox, oz = edge_line(outer_fr, L, step)
    ix, iz = edge_line(inner_fr, L, step)
    cx = movavg([(ox[i] + ix[i]) / 2 for i in range(NST)], CENTER_SMOOTH)
    cz = movavg([(oz[i] + iz[i]) / 2 for i in range(NST)], CENTER_SMOOTH)

    # 中心線總弧長(公尺)→ 把「公尺」參數換算成「站」,跟賽道長度無關
    arc_m = sum(hyp(cx[(i + 1) % NST], cz[(i + 1) % NST], cx[i], cz[i]) for i in range(NST))
    per_m = NST / arc_m             # 每公尺幾站
    win = max(2, round(CURV_WIN_M * per_m))

    # 有號曲率(rad/m):前後各取 ~CURV_WIN_M 公尺量方向變化 / 弧長
    k = [0.0] * NST
    for i in range(NST):
        a, b = (i - win) % NST, (i + win) % NST
        hin = math.atan2(cz[i] - cz[a], cx[i] - cx[a])
        hout = math.atan2(cz[b] - cz[i], cx[b] - cx[i])
        d = hout - hin
        while d > math.pi:  d -= 2 * math.pi
        while d < -math.pi: d += 2 * math.pi
        arc = 0.0; j = a
        while j != b:
            arc += hyp(cx[(j + 1) % NST], cz[(j + 1) % NST], cx[j], cz[j]); j = (j + 1) % NST
        k[i] = d / arc if arc > 0 else 0.0
    k = movavg(k, CURV_SMOOTH)

    # apex = |曲率| 的局部高峰且半徑 < MIN_RADIUS_M
    kmin = 1.0 / MIN_RADIUS_M
    sep = max(1, round(APEX_MIN_SEP_M * per_m))
    apex, i = [], 0
    while i < NST:
        v = abs(k[i])
        if (v >= kmin and v >= abs(k[(i - 1) % NST]) and v >= abs(k[(i + 1) % NST])
                and v > abs(k[(i - 2) % NST]) and v > abs(k[(i + 2) % NST])):
            apex.append(i); i += sep; continue
        i += 1

    # 每個 apex 往兩側展開出進/出彎範圍
    cap = round(CORNER_MAX_M * per_m)
    cs = []
    for a in apex:
        peak, fl, lo, hi, c = abs(k[a]), abs(k[a]) * CORNER_FLOOR, a, a, 0
        while c < cap and abs(k[(lo - 1) % NST]) > fl: lo = (lo - 1) % NST; c += 1
        c = 0
        while c < cap and abs(k[(hi + 1) % NST]) > fl: hi = (hi + 1) % NST; c += 1
        cs.append([lo, a, hi, "L" if k[a] > 0 else "R"])
    cs.sort(key=lambda c: c[1] * step)
    for j in range(1, len(cs)):    # 中點切開相鄰彎,避免進/出彎重疊
        mid = int(round((cs[j - 1][1] + cs[j][1]) / 2))
        if cs[j][0] < mid: cs[j][0] = mid
        if cs[j - 1][2] > mid: cs[j - 1][2] = mid
    corners = [{"dtEnter": round(c[0] * step), "dtApex": round(c[1] * step),
                "dtExit": round(c[2] * step), "dir": c[3]} for c in cs]

    # 幾何(畫真賽道用)降採樣
    idx = list(range(0, NST, DOWNSAMPLE))
    geom = {
        "dt": [round(i * step) for i in idx],
        "cx": [round(cx[i], 1) for i in idx], "cz": [round(cz[i], 1) for i in idx],
        "ox": [round(ox[i], 1) for i in idx], "oz": [round(oz[i], 1) for i in idx],
        "ix": [round(ix[i], 1) for i in idx], "iz": [round(iz[i], 1) for i in idx],
    }
    width = [hyp(ox[i], oz[i], ix[i], iz[i]) for i in range(NST)]
    return {
        "name": name, "lapLen": round(L),
        "startX": round(cx[0], 1), "startZ": round(cz[0], 1),
        "geometry": geom, "corners": corners,
    }, width, arc_m


def main():
    ap = argparse.ArgumentParser(description="從內外圈邊界檔產生賽道設定檔 JSON")
    ap.add_argument("--outer", required=True, help="沿外邊界繞一圈的錄製檔")
    ap.add_argument("--inner", required=True, help="沿內邊界繞一圈的錄製檔")
    ap.add_argument("--name", required=True, help="賽道名稱")
    ap.add_argument("--out", default="track.json", help="輸出 JSON 路徑")
    a = ap.parse_args()

    profile, width, arc_m = build(load(a.outer), load(a.inner), a.name)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(profile, f, ensure_ascii=False)

    print(f"[{a.name}] 單圈={profile['lapLen']}DT(座標弧長~{arc_m:.0f}m)  起點=({profile['startX']},{profile['startZ']})")
    print(f"路寬: 中位={statistics.median(width):.1f}m  範圍={min(width):.1f}~{max(width):.1f}m"
          f"  ← 真實賽道應 ~12-15m,差太多代表內外圈沒貼好或對齊有問題")
    print(f"偵測到 {len(profile['corners'])} 個彎:")
    for n, c in enumerate(profile["corners"], 1):
        print(f"  T{n:2d} {c['dir']}  apex={c['dtApex']:5d}  ({c['dtEnter']}~{c['dtExit']})")
    print(f"已寫出 {a.out}")


if __name__ == "__main__":
    main()
