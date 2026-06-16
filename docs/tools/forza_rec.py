# -*- coding: utf-8 -*-
"""Forza 錄製檔讀取（docs 下各分析腳本共用）。

自動辨識兩種格式：
  新版 = 檔頭 b"FZT1" + 封包大小(uint32 LE) + 連續 N×原始封包（全速二進位錄製）
  舊版 = JSONL，每行一筆遙測 JSON

offset / 型別對齊後端 telemetry.go 的 parseForza 與 recording.go 的 loadBinaryRec；
回傳 list[dict]，鍵名與舊 JSONL 完全一致，呼叫端不必區分格式。
"""
import json, struct

REC_MAGIC = b"FZT1"
PKT_SIZE  = 324   # FH6 官方封包大小

# (欄位名, byte offset, struct 格式) — 對齊 telemetry.go parseForza。
# struct: <i=int32 <I=uint32 <f=float32 <H=uint16 <B=uint8 <b=int8
_FIELDS = [
    ("IsRaceOn", 0, "<i"), ("TimestampMS", 4, "<I"),
    ("EngineMaxRpm", 8, "<f"), ("EngineIdleRpm", 12, "<f"), ("CurrentEngineRpm", 16, "<f"),
    ("AccelerationX", 20, "<f"), ("AccelerationY", 24, "<f"), ("AccelerationZ", 28, "<f"),
    ("VelocityX", 32, "<f"), ("VelocityY", 36, "<f"), ("VelocityZ", 40, "<f"),
    ("AngularVelocityX", 44, "<f"), ("AngularVelocityY", 48, "<f"), ("AngularVelocityZ", 52, "<f"),
    ("Yaw", 56, "<f"), ("Pitch", 60, "<f"), ("Roll", 64, "<f"),
    ("NormSuspTravelFL", 68, "<f"), ("NormSuspTravelFR", 72, "<f"), ("NormSuspTravelRL", 76, "<f"), ("NormSuspTravelRR", 80, "<f"),
    ("TireSlipRatioFL", 84, "<f"), ("TireSlipRatioFR", 88, "<f"), ("TireSlipRatioRL", 92, "<f"), ("TireSlipRatioRR", 96, "<f"),
    ("WheelRotationSpeedFL", 100, "<f"), ("WheelRotationSpeedFR", 104, "<f"), ("WheelRotationSpeedRL", 108, "<f"), ("WheelRotationSpeedRR", 112, "<f"),
    ("TireSlipAngleFL", 164, "<f"), ("TireSlipAngleFR", 168, "<f"), ("TireSlipAngleRL", 172, "<f"), ("TireSlipAngleRR", 176, "<f"),
    ("TireCombinedSlipFL", 180, "<f"), ("TireCombinedSlipFR", 184, "<f"), ("TireCombinedSlipRL", 188, "<f"), ("TireCombinedSlipRR", 192, "<f"),
    ("SuspTravelMetersFL", 196, "<f"), ("SuspTravelMetersFR", 200, "<f"), ("SuspTravelMetersRL", 204, "<f"), ("SuspTravelMetersRR", 208, "<f"),
    ("CarOrdinal", 212, "<i"), ("CarClass", 216, "<i"), ("CarPerformanceIndex", 220, "<i"), ("DrivetrainType", 224, "<i"), ("NumCylinders", 228, "<i"),
    ("PositionX", 244, "<f"), ("PositionY", 248, "<f"), ("PositionZ", 252, "<f"),
    ("SpeedMps", 256, "<f"), ("Power", 260, "<f"), ("Torque", 264, "<f"),
    ("TireTempFL", 268, "<f"), ("TireTempFR", 272, "<f"), ("TireTempRL", 276, "<f"), ("TireTempRR", 280, "<f"),
    ("Boost", 284, "<f"), ("Fuel", 288, "<f"), ("DistanceTraveled", 292, "<f"),
    ("BestLap", 296, "<f"), ("LastLap", 300, "<f"), ("CurrentLap", 304, "<f"), ("CurrentRaceTime", 308, "<f"),
    ("LapNumber", 312, "<H"), ("RacePosition", 314, "<B"),
    ("Accel", 315, "<B"), ("Brake", 316, "<B"), ("Clutch", 317, "<B"), ("HandBrake", 318, "<B"), ("Gear", 319, "<B"),
    ("Steer", 320, "<b"),
]


def _parse_packet(b):
    return {name: struct.unpack_from(fmt, b, off)[0] for name, off, fmt in _FIELDS}


def load(path):
    """讀錄製檔，回傳 list[dict]；自動辨識新版二進位(FZT1)或舊版 JSONL。"""
    with open(path, "rb") as f:
        data = f.read()
    if data[:len(REC_MAGIC)] == REC_MAGIC:
        size = struct.unpack_from("<I", data, len(REC_MAGIC))[0]
        if size < PKT_SIZE or size > 4096:      # 防呆：檔頭異常退回官方大小
            size = PKT_SIZE
        rows, off = [], len(REC_MAGIC) + 4
        while off + size <= len(data):           # 殘缺尾段（錄製中途被砍）直接丟棄
            rows.append(_parse_packet(data[off:off + PKT_SIZE]))
            off += size
        return rows
    # 舊版 JSONL
    out = []
    for line in data.decode("utf-8").splitlines():
        s = line.strip()
        if s:
            try:
                out.append(json.loads(s))
            except Exception:
                pass
    return out
