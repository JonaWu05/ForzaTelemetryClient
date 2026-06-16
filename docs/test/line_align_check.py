r"""走線對位回歸：驗證「鎖定有幾何的賽道後，乾淨圈不會誤判出界」。

背景：玩家「圈內 DT」的原點 = gate 中心（findStartPoint 的起點）。若錄製從半途開始、
findStartPoint 退用「第一個在動的幀」，這原點不在賽道幾何的 dt=0（起終點線）上，
整圈走線會偏掉、每個彎都誤判出界。useAnalysis.ts 的 geomDtOffset 用「中位數投影法」
算出偏移校正。本腳本鏡像該邏輯，逐檔逐圈報出界彎數，乾淨圈應 ≈0。

用法：
  python docs/test/line_align_check.py                 # 預設 dataRec 全掃
  python docs/test/line_align_check.py <檔案或資料夾> [northTrack.json路徑]
"""
import json, math, os, sys, glob
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from forza_rec import load   # 共用錄製檔讀取（自動辨識二進位 FZT1 / 舊 JSONL）

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GEOM = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, "frontend", "src", "data", "northTrack.json")
G = json.load(open(GEOM, encoding="utf-8"))
geo, LAPLEN, CORN = G["geometry"], G["lapLen"], G["corners"]
gdt, cx, cz, ox, oz, ix, iz = (geo[k] for k in ("dt", "cx", "cz", "ox", "oz", "ix", "iz"))
GXMIN, GXMAX, GZMIN, GZMAX = min(cx), max(cx), min(cz), max(cz)


def d2(ax, az, bx, bz): return (ax - bx) ** 2 + (az - bz) ** 2


def find_start(F):
    for i in range(1, len(F)):
        if F[i - 1]["DistanceTraveled"] < 0 <= F[i]["DistanceTraveled"]: return i
    for i in range(1, len(F)):
        if F[i]["DistanceTraveled"] < F[i - 1]["DistanceTraveled"] - 100 and F[i]["DistanceTraveled"] < 100: return i
    for i in range(len(F)):
        if F[i]["SpeedMps"] > 2: return i


def th(F, i0):
    p0 = F[i0]
    for i in range(i0 + 1, min(len(F), i0 + 200)):
        dx, dz = F[i]["PositionX"] - p0["PositionX"], F[i]["PositionZ"] - p0["PositionZ"]
        d = math.hypot(dx, dz)
        if d > 8: return dx / d, dz / d
    n = math.hypot(p0["VelocityX"], p0["VelocityZ"]) or 1
    return p0["VelocityX"] / n, p0["VelocityZ"] / n


def detect_laps(F):
    start = find_start(F)
    if start is None: return start, []
    sx, sz = F[start]["PositionX"], F[start]["PositionZ"]
    hx, hz = th(F, start)
    along = lambda i: (F[i]["PositionX"] - sx) * hx + (F[i]["PositionZ"] - sz) * hz
    R2, AW2 = 45 * 45, 200 * 200
    cross = []; away = inv = False; bI = -1; bD = math.inf; cm = None; pa = along(start)
    for i in range(start + 1, len(F)):
        d = d2(F[i]["PositionX"], F[i]["PositionZ"], sx, sz)
        if d > AW2: away = True
        a = along(i)
        if away and d < R2:
            inv = True
            if d < bD: bD, bI = d, i
            if cm is None and pa < 0 <= a: cm = 1
        elif inv:
            if cm is not None and bI >= 0: cross.append(bI)
            inv, bD, bI, cm, away = False, math.inf, -1, None, False
        pa = a
    b = [start] + cross
    return start, [(b[k], b[k + 1]) for k in range(len(b) - 1)]


def geomAt(dt):
    n = len(gdt); i = 0
    while i < n - 1 and gdt[i + 1] <= dt: i += 1
    j = min(i + 1, n - 1); sp = gdt[j] - gdt[i]; f = (dt - gdt[i]) / sp if sp > 0 else 0
    lp = lambda A: A[i] + (A[j] - A[i]) * f
    return lp(cx), lp(cz), lp(ox), lp(oz), lp(ix), lp(iz)


def geom_dt_offset(F, sf, ef):
    # 鏡像 useAnalysis.ts geomDtOffset：每幀投影到中心線取幾何 dt，offset=median(圈內 dt − 幾何 dt)
    d0 = F[sf]["DistanceTraveled"]; diffs = []
    for i in range(sf, ef + 1):
        wdt = ((F[i]["DistanceTraveled"] - d0) % LAPLEN + LAPLEN) % LAPLEN
        bi = min(range(len(gdt)), key=lambda k: d2(F[i]["PositionX"], F[i]["PositionZ"], cx[k], cz[k]))
        diffs.append(((wdt - gdt[bi]) % LAPLEN + LAPLEN) % LAPLEN)
    diffs.sort(); r0 = diffs[len(diffs) // 2]
    un = sorted((r0 + ((d - r0 + LAPLEN / 2) % LAPLEN - LAPLEN / 2)) for d in diffs)
    return ((un[len(un) // 2]) % LAPLEN + LAPLEN) % LAPLEN


def lap_aborted(F, sf, ef):
    for i in range(sf + 1, ef + 1):
        if F[i]["DistanceTraveled"] < F[i - 1]["DistanceTraveled"] - 50: return True
        if d2(F[i]["PositionX"], F[i]["PositionZ"], F[i - 1]["PositionX"], F[i - 1]["PositionZ"]) > 900: return True
    return False


def off_corners(F, sf, ef, off):
    d0 = F[sf]["DistanceTraveled"]; pts = []
    for i in range(sf, ef + 1):
        dt = ((F[i]["DistanceTraveled"] - d0 - off) % LAPLEN + LAPLEN) % LAPLEN
        Cx, Cz, Ox, Oz, Ix, Iz = geomAt(dt)
        iox, ioz = Ox - Ix, Oz - Iz; w2 = iox * iox + ioz * ioz
        t = ((F[i]["PositionX"] - Ix) * iox + (F[i]["PositionZ"] - Iz) * ioz) / w2 if w2 > 0 else .5
        pts.append((dt, t))
    return sum(1 for c in CORN if any(c["dtEnter"] <= dt <= c["dtExit"] and (t < -0.05 or t > 1.05) for dt, t in pts))


def check_file(path):
    F = load(path)
    name = os.path.basename(path)
    pxmin = min(f["PositionX"] for f in F); pxmax = max(f["PositionX"] for f in F)
    if pxmax < GXMIN - 100 or pxmin > GXMAX + 100:
        print(f"\n=== {name} ===  SKIP (座標不在此賽道範圍，非北部環道)")
        return True
    start, laps = detect_laps(F)
    if not laps:
        print(f"\n=== {name} ===  no laps")
        return True
    how = "moving(半途起錄)" if F[start]["DistanceTraveled"] > 100 and F[start]["DistanceTraveled"] < LAPLEN - 10 else "line"
    off = geom_dt_offset(F, *laps[0])
    print(f"\n=== {name} ===  start via {how}  dtOffset={off:.0f}")
    ok = True
    for k, (sf, ef) in enumerate(laps):
        ab = lap_aborted(F, sf, ef)
        o_no = off_corners(F, sf, ef, 0)
        o_fix = off_corners(F, sf, ef, off)
        tag = "ABORTED" if ab else ("OUTLAP" if k == 0 else "")
        flag = ""
        if not ab and k > 0 and o_fix > 2:   # 乾淨非出場圈修正後仍 >2 彎出界 = 沒對好
            flag = "  <<FAIL"; ok = False
        print(f"  lap{k+1:>2} off:nofix={o_no:>2}/11 fixed={o_fix:>2}/11  {tag}{flag}")
    return ok


def main():
    arg = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ.get("APPDATA", ""), "ForzaTelemetryClient", "dataRec")
    files = sorted(glob.glob(os.path.join(arg, "*.json"))) if os.path.isdir(arg) else [arg]
    if not files:
        print("no files at", arg); return 1
    all_ok = all(check_file(p) for p in files)
    print("\nRESULT:", "ALL OK" if all_ok else "CHECK FAILED")
    return 0 if all_ok else 1


if __name__ == "__main__":
    sys.exit(main())
