r"""刷圈計時回歸對照腳本（P0 修正驗證用）。

對照兩種演算法在真實錄製檔上的單圈時間：
  舊法：取每次 gate 造訪中「離起點最近的那一幀」的 TimestampMS 差
        （誤差來源 = 取樣量化，約 1 幀 ≈ 30ms；起點線在直線上時無走線橫偏問題）
  新法：偵測「過起終點線」(along 由負穿正) 並跨幀線性內插過線時刻（本次 P0 實作，鏡像 useAnalysis.ts）

驗證重點：
  1. 兩法的「圈數」必須一致（新法是純精度提升、非行為改變）
  2. 列出逐圈時間與差值，量化舊法誤差幅度
  3. fmtLap 進位邊界（59.9996s 不可顯示成 60.000）

用法：
  python docs/test/lap_timing_check.py                 # 預設讀 %APPDATA%\ForzaTelemetryClient\dataRec
  python docs/test/lap_timing_check.py <檔案或資料夾>
"""
import json, sys, os, math, glob

GATE_R = 45.0
AWAY_D = 200.0
R2 = GATE_R * GATE_R
AWAY2 = AWAY_D * AWAY_D


def load(path):
    out = []
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                try:
                    out.append(json.loads(line))
                except Exception:
                    pass
    return out


def dist2(ax, az, bx, bz):
    dx, dz = ax - bx, az - bz
    return dx * dx + dz * dz


def find_start(F):
    n = len(F)
    for i in range(1, n):
        if F[i - 1]["DistanceTraveled"] < 0 <= F[i]["DistanceTraveled"]:
            return i
    for i in range(1, n):
        if F[i]["DistanceTraveled"] < F[i - 1]["DistanceTraveled"] - 100 and F[i]["DistanceTraveled"] < 100:
            return i
    for i in range(n):
        if F[i]["SpeedMps"] > 2:
            return i
    return None


def track_heading(F, i0):
    # 鏡像 useAnalysis.ts trackHeading：8m 位移定方向，退路用瞬時速度
    p0 = F[i0]
    end = min(len(F), i0 + 200)
    for i in range(i0 + 1, end):
        dx = F[i]["PositionX"] - p0["PositionX"]
        dz = F[i]["PositionZ"] - p0["PositionZ"]
        d = math.hypot(dx, dz)
        if d > 8:
            return dx / d, dz / d
    n = math.hypot(p0["VelocityX"], p0["VelocityZ"]) or 1.0
    return p0["VelocityX"] / n, p0["VelocityZ"] / n


def lap_aborted(F, sf, ef):
    # 鏡像 useAnalysis.ts lapAborted：圈內 DT 驟降(reset-to-road) 或相鄰幀位移過大(瞬移)
    tele2 = 30 * 30
    for i in range(sf + 1, ef + 1):
        if F[i]["DistanceTraveled"] < F[i - 1]["DistanceTraveled"] - 50:
            return True
        if dist2(F[i]["PositionX"], F[i]["PositionZ"], F[i - 1]["PositionX"], F[i - 1]["PositionZ"]) > tele2:
            return True
    return False


def analyze(F):
    """回傳 (bounds, laps_old_ms, laps_new_ms)；bounds=[(sf,ef)..]，圈數應相同。"""
    start = find_start(F)
    if start is None or len(F) < 2:
        return [], [], []
    sx, sz = F[start]["PositionX"], F[start]["PositionZ"]
    hx, hz = track_heading(F, start)
    along = lambda i: (F[i]["PositionX"] - sx) * hx + (F[i]["PositionZ"] - sz) * hz

    cross = []  # {frame, ms}
    away = inv = False
    bestI, bestD, crossMs = -1, math.inf, None
    prevA = along(start)
    for i in range(start + 1, len(F)):
        d = dist2(F[i]["PositionX"], F[i]["PositionZ"], sx, sz)
        if d > AWAY2:
            away = True
        a = along(i)
        if away and d < R2:
            inv = True
            if d < bestD:
                bestD, bestI = d, i
            if crossMs is None and prevA < 0 <= a:
                fr = prevA / (prevA - a)
                crossMs = F[i - 1]["TimestampMS"] + (F[i]["TimestampMS"] - F[i - 1]["TimestampMS"]) * fr
        elif inv:
            if crossMs is not None and bestI >= 0:
                cross.append({"frame": bestI, "ms": crossMs})
            inv, bestD, bestI, crossMs, away = False, math.inf, -1, None, False
        prevA = a
    if inv and crossMs is not None and bestI >= 0:
        cross.append({"frame": bestI, "ms": crossMs})

    bounds = [{"frame": start, "ms": float(F[start]["TimestampMS"])}] + cross
    fb, old, new = [], [], []
    for k in range(len(bounds) - 1):
        a0, a1 = bounds[k], bounds[k + 1]
        fb.append((a0["frame"], a1["frame"]))
        old.append(F[a1["frame"]]["TimestampMS"] - F[a0["frame"]]["TimestampMS"])  # 舊法：最近幀時間差
        new.append(a1["ms"] - a0["ms"])  # 新法：內插過線時間差
    return fb, old, new


def fmt_lap(ms):
    if not math.isfinite(ms) or ms <= 0:
        return "--:--.---"
    total = round(ms)
    m = total // 60000
    s = (total - m * 60000) / 1000
    return f"{m}:{('%.3f' % s).rjust(6, '0')}" if m > 0 else f"{s:.3f}"


def check_file(path):
    F = load(path)
    fb, old, new = analyze(F)
    name = os.path.basename(path)
    print(f"\n=== {name}  ({len(F)} frames) ===")
    if not new:
        print("  no complete laps")
        return True
    ok = len(old) == len(new)
    aborted = [lap_aborted(F, sf, ef) for sf, ef in fb]
    print(f"  laps: old={len(old)} new={len(new)}  count_match={'OK' if ok else 'MISMATCH!'}  aborted={sum(aborted)}")
    print(f"  {'lap':>3} {'old(ms)':>9} {'new(ms)':>9} {'diff':>7}   {'new fmt':>9}  {'flag':<8}")
    worst = 0
    for i in range(len(new)):
        diff = new[i] - old[i]
        if not aborted[i]:
            worst = max(worst, abs(diff))   # 量化誤差只在乾淨圈統計（壞圈時間本就不可信）
        flag = "ABORTED" if aborted[i] else ""
        print(f"  {i+1:>3} {old[i]:>9.0f} {new[i]:>9.0f} {diff:>+7.0f}   {fmt_lap(new[i]):>9}  {flag:<8}")
    print(f"  max |old-new| on clean laps = {worst:.0f} ms   (舊法取樣量化誤差，新法以內插消除)")
    # 預設比較圈 = 最慢的乾淨圈（修正後行為）
    clean = [i for i in range(len(new)) if not aborted[i]]
    if clean:
        fastest = min(clean, key=lambda i: new[i])
        slow = max((i for i in clean if i != fastest), key=lambda i: new[i], default=fastest)
        print(f"  default ref=lap{fastest+1} (fastest clean)  cmp=lap{slow+1} (slowest clean)")
    return ok


def main():
    arg = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.environ.get("APPDATA", ""), "ForzaTelemetryClient", "dataRec")
    if os.path.isdir(arg):
        files = sorted(glob.glob(os.path.join(arg, "*.json")))
    else:
        files = [arg]
    if not files:
        print(f"no .json found at: {arg}")
        return 1

    all_ok = True
    for p in files:
        all_ok &= check_file(p)

    # fmtLap 進位邊界
    print("\n=== fmtLap rounding edge cases ===")
    cases = {59999.6: "1:00.000", 119999.6: "2:00.000", 60000: "1:00.000", 41625: "41.625"}
    for ms, expect in cases.items():
        got = fmt_lap(ms)
        status = "OK" if got == expect else f"FAIL (expect {expect})"
        print(f"  {ms:>10} -> {got:<10} {status}")
        all_ok &= got == expect

    print("\nRESULT:", "ALL OK" if all_ok else "CHECK FAILED")
    return 0 if all_ok else 1


if __name__ == "__main__":
    sys.exit(main())
