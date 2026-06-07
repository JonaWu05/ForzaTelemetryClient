// Forza Horizon 6 UDP 遙測封包的完整欄位定義
// 對應 Go 後端 app.go 的 ForzaData struct，所有數值欄位皆為 number
export interface Telemetry {
  // ── Sled（基礎物理）──────────────────────────────────────────────────────
  IsRaceOn: number
  TimestampMS: number
  EngineMaxRpm: number
  EngineIdleRpm: number
  CurrentEngineRpm: number
  AccelerationX: number   // 左右 G 力原始值（m/s²）
  AccelerationY: number   // 上下
  AccelerationZ: number   // 前後 G 力原始值（m/s²）
  VelocityX: number
  VelocityY: number
  VelocityZ: number
  AngularVelocityX: number
  AngularVelocityY: number
  AngularVelocityZ: number
  Yaw: number             // 偏航角（rad）
  Pitch: number
  Roll: number
  NormSuspTravelFL: number
  NormSuspTravelFR: number
  NormSuspTravelRL: number
  NormSuspTravelRR: number
  TireSlipRatioFL: number
  TireSlipRatioFR: number
  TireSlipRatioRL: number
  TireSlipRatioRR: number
  TireSlipAngleFL: number
  TireSlipAngleFR: number
  TireSlipAngleRL: number
  TireSlipAngleRR: number
  TireCombinedSlipFL: number
  TireCombinedSlipFR: number
  TireCombinedSlipRL: number
  TireCombinedSlipRR: number
  WheelRotationSpeedFL: number
  WheelRotationSpeedFR: number
  WheelRotationSpeedRL: number
  WheelRotationSpeedRR: number
  WheelOnRumbleStripFL: number
  WheelOnRumbleStripFR: number
  WheelOnRumbleStripRL: number
  WheelOnRumbleStripRR: number
  SuspTravelMetersFL: number
  SuspTravelMetersFR: number
  SuspTravelMetersRL: number
  SuspTravelMetersRR: number
  WheelInPuddleDepthFL: number
  WheelInPuddleDepthFR: number
  WheelInPuddleDepthRL: number
  WheelInPuddleDepthRR: number
  SurfaceRumbleFL: number
  SurfaceRumbleFR: number
  SurfaceRumbleRL: number
  SurfaceRumbleRR: number
  CarOrdinal: number
  CarClass: number        // -1 = 未知，0–6 = D/C/B/A/S1/S2/X
  CarPerformanceIndex: number
  DrivetrainType: number  // 0 = FWD, 1 = RWD, 2 = AWD
  NumCylinders: number
  // ── FH6 擴充欄位 ──────────────────────────────────────────────────────────
  CarGroup: number
  SmashableVelDiff: number
  SmashableMass: number
  // ── Dash（儀表板資料）──────────────────────────────────────────────────────
  PositionX: number
  PositionY: number
  PositionZ: number
  SpeedMps: number        // 車速（m/s）
  Power: number           // 輸出功率（W）
  Torque: number          // 扭力（Nm）
  TireTempFL: number
  TireTempFR: number
  TireTempRL: number
  TireTempRR: number
  Boost: number           // 增壓（psi）
  Fuel: number            // 剩餘燃油比例 0–1
  DistanceTraveled: number
  BestLap: number         // 最佳單圈時間（秒）
  LastLap: number
  CurrentLap: number
  CurrentRaceTime: number
  LapNumber: number
  RacePosition: number
  Accel: number           // 油門 0–255
  Brake: number           // 煞車 0–255
  Clutch: number
  HandBrake: number
  Gear: number            // 11 = 空擋
  Steer: number           // 方向盤 -128–127
  NormalizedDrivingLine: number
  NormalizedAIBrakeDifference: number
  // ── 前端補充欄位 ───────────────────────────────────────────────────────────
  VehicleName: string  // 由 carOrdinals.ts 依 CarOrdinal lookup 填入
}
