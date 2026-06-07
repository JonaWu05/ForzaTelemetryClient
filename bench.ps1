<#
.SYNOPSIS
  ForzaTelemetryClient performance benchmark.
  Sends synthetic 60-PPS Forza telemetry to the running app and
  monitors its CPU / memory / IO for ~75 seconds (150 x 500 ms).

.USAGE
  1. Build the app:   wails build  (or start dev: wails dev)
  2. Launch it.
  3. Run:            .\bench.ps1
     Optional flags: -AppName "ForzaTelemetryClient" -Samples 150 -IntervalMs 500
#>
param(
    [string]$AppName    = "ForzaTelemetryClient",
    [string]$UdpHost    = "127.0.0.1",
    [int]   $UdpPort    = 20066,
    [int]   $Samples    = 150,
    [int]   $IntervalMs = 500
)

# ── Find process ──────────────────────────────────────────────────────────────
$proc = Get-Process -Name $AppName -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $proc) {
    Write-Error "Process '$AppName' not found.  Start the app first, then run bench.ps1."
    exit 1
}
Write-Host "Monitoring '$($proc.Name)'  PID=$($proc.Id)"

$numCores = [Environment]::ProcessorCount

# ── Start UDP telemetry sender in a background runspace ───────────────────────
$senderScript = {
    param([string]$host_, [int]$port_)

    Add-Type -AssemblyName System.Net.Sockets | Out-Null
    $udp = New-Object System.Net.Sockets.UdpClient
    $udp.Connect($host_, $port_)

    $intervalMs = 1000.0 / 60   # ~16.67 ms  → 60 PPS
    $t = 0.0

    # Packet field offsets (little-endian FH6 324-byte spec)
    # Sled
    $OFF_IS_RACE_ON   =   0   # int32
    $OFF_TIMESTAMP    =   4   # uint32
    $OFF_ENG_MAX_RPM  =   8   # float32
    $OFF_ENG_IDLE_RPM =  12   # float32
    $OFF_ENG_RPM      =  16   # float32
    $OFF_ACCEL_X      =  20   # float32  (lateral G * 9.81)
    $OFF_ACCEL_Z      =  28   # float32  (longitudinal G * 9.81)
    $OFF_NORM_SUSP_FL =  68   # float32 x4
    $OFF_SLIP_RATIO   =  84   # float32 x4
    $OFF_CAR_ORDINAL  = 212   # int32
    $OFF_CAR_CLASS    = 216   # int32
    # Dash
    $OFF_SPEED_MPS    = 256   # float32  (244+12)
    $OFF_POWER        = 260   # float32  (244+16) Watts
    $OFF_TORQUE       = 264   # float32  (244+20) Nm
    $OFF_TIRE_TEMP_FL = 268   # float32 x4  (244+24)
    $OFF_FUEL         = 288   # float32
    $OFF_GEAR         = 319   # uint8
    $OFF_ACCEL_BTN    = 315   # uint8
    $OFF_BRAKE_BTN    = 316   # uint8
    $OFF_STEER        = 320   # int8

    function f32b([float]$v) { [System.BitConverter]::GetBytes($v) }
    function i32b([int]$v)   { [System.BitConverter]::GetBytes([int32]$v) }
    function u32b([uint32]$v){ [System.BitConverter]::GetBytes($v) }

    $ts = [uint32]0
    $next = [datetime]::UtcNow

    while ($true) {
        $pkt = [byte[]](New-Object byte[] 324)
        $t  += $intervalMs / 1000.0
        $ts += 1

        # Full-range sweep: RPM 800–8000, G ±3, speed 0–250 kmh, fast oscillation
        $rpm    = [float](800  + 7200 * [math]::Abs([math]::Sin($t * 2.1)))
        $lat    = [float]([math]::Sin($t * 1.7) * 29.4)   # ±3 G  (3 * 9.81)
        $lon    = [float]([math]::Sin($t * 2.3) * 24.5)   # ±2.5 G
        $susp   = [float]([math]::Abs([math]::Sin($t * 2.5)))          # 0–1.0 full travel
        $speed  = [float]([math]::Abs([math]::Sin($t * 0.7)) * 250)    # 0–250 kmh
        $accel  = [byte]([math]::Max(0, [math]::Min(255, 127 + 128 * [math]::Sin($t * 3.1))))
        $brake  = [byte]([math]::Max(0, [math]::Min(255, 255 * [math]::Max(0, [math]::Sin($t * 2.8 + 1)))))
        $steer  = [byte](([int][math]::Max(-127, [math]::Min(127, 127 * [math]::Sin($t * 1.9)))) -band 0xFF)
        # Torque curve peaks at ~50% redline, falls off at high RPM (realistic shape)
        $rpmFrac  = $rpm / 8000.0
        $torqueNm = [float](150 + 550 * [math]::Sin($rpmFrac * [math]::PI))   # 150–700 Nm
        $powerW   = [float]($torqueNm * $rpm * [math]::PI / 30)                # P = T × ω

        # ── Sled ──
        (i32b 1).CopyTo($pkt, $OFF_IS_RACE_ON)
        (u32b $ts).CopyTo($pkt, $OFF_TIMESTAMP)
        (f32b 8000).CopyTo($pkt, $OFF_ENG_MAX_RPM)
        (f32b 800).CopyTo($pkt,  $OFF_ENG_IDLE_RPM)
        (f32b $rpm).CopyTo($pkt, $OFF_ENG_RPM)
        (f32b $lat).CopyTo($pkt, $OFF_ACCEL_X)
        (f32b $lon).CopyTo($pkt, $OFF_ACCEL_Z)
        # NormSuspTravel FL FR RL RR — each wheel independent phase
        (f32b $susp).CopyTo($pkt, $OFF_NORM_SUSP_FL)
        (f32b ([float]([math]::Abs([math]::Sin($t * 2.5 + 0.8))))).CopyTo($pkt, $OFF_NORM_SUSP_FL + 4)
        (f32b ([float]([math]::Abs([math]::Sin($t * 2.5 + 1.6))))).CopyTo($pkt, $OFF_NORM_SUSP_FL + 8)
        (f32b ([float]([math]::Abs([math]::Sin($t * 2.5 + 2.4))))).CopyTo($pkt, $OFF_NORM_SUSP_FL + 12)
        # TireSlipRatio x4 — full ±0.8 slip range
        (f32b ([float]([math]::Sin($t * 4.0)       * 0.8))).CopyTo($pkt, $OFF_SLIP_RATIO)
        (f32b ([float]([math]::Sin($t * 4.0 + 1.0) * 0.8))).CopyTo($pkt, $OFF_SLIP_RATIO + 4)
        (f32b ([float]([math]::Sin($t * 4.0 + 2.0) * 0.8))).CopyTo($pkt, $OFF_SLIP_RATIO + 8)
        (f32b ([float]([math]::Sin($t * 4.0 + 3.0) * 0.8))).CopyTo($pkt, $OFF_SLIP_RATIO + 12)
        # Car
        (i32b 1337).CopyTo($pkt, $OFF_CAR_ORDINAL)
        (i32b 4).CopyTo($pkt,    $OFF_CAR_CLASS)

        # ── Dash ──
        (f32b ($speed / 3.6)).CopyTo($pkt, $OFF_SPEED_MPS)
        (f32b $powerW).CopyTo($pkt,   $OFF_POWER)
        (f32b $torqueNm).CopyTo($pkt, $OFF_TORQUE)
        # TireTemp x4 — 160–320°F (71–160°C), each wheel independently overheating
        (f32b ([float](240 + 80 * [math]::Sin($t * 0.9)))).CopyTo($pkt,        $OFF_TIRE_TEMP_FL)
        (f32b ([float](240 + 80 * [math]::Sin($t * 0.9 + 1.0)))).CopyTo($pkt, $OFF_TIRE_TEMP_FL + 4)
        (f32b ([float](240 + 80 * [math]::Sin($t * 0.9 + 2.0)))).CopyTo($pkt, $OFF_TIRE_TEMP_FL + 8)
        (f32b ([float](240 + 80 * [math]::Sin($t * 0.9 + 3.0)))).CopyTo($pkt, $OFF_TIRE_TEMP_FL + 12)
        # Fuel drains slowly 1.0 → 0.0 over the test run
        (f32b ([float]([math]::Max(0, 1.0 - $t / 200.0)))).CopyTo($pkt, $OFF_FUEL)
        # Gear cycles 1–9 with RPM
        $pkt[$OFF_GEAR]      = [byte]([math]::Max(1, [math]::Min(9, [int]($rpmFrac * 9) + 1)))
        $pkt[$OFF_ACCEL_BTN] = $accel
        $pkt[$OFF_BRAKE_BTN] = $brake
        $pkt[$OFF_STEER]     = $steer

        $udp.Send($pkt, 324) | Out-Null

        # Pace to ~60 PPS
        $now  = [datetime]::UtcNow
        $next = $next.AddMilliseconds($intervalMs)
        $wait = ($next - $now).TotalMilliseconds
        if ($wait -gt 1) { Start-Sleep -Milliseconds ([int]$wait) }
    }
}

$rs = [System.Management.Automation.Runspaces.RunspaceFactory]::CreateRunspace()
$rs.Open()
$ps = [System.Management.Automation.PowerShell]::Create()
$ps.Runspace = $rs
[void]$ps.AddScript($senderScript).AddArgument($UdpHost).AddArgument($UdpPort)
$asyncResult = $ps.BeginInvoke()

Write-Host "Sending synthetic 60-PPS telemetry → ${UdpHost}:${UdpPort}"
Write-Host "Warming up (2 s)..."
Start-Sleep -Milliseconds 2000

# ── Sample loop ───────────────────────────────────────────────────────────────
$cpuSamples = [System.Collections.Generic.List[double]]::new()
$peakWS     = 0.0
$peakPriv   = 0.0
$totalIOR   = 0L
$totalIOW   = 0L
$prevIOR    = 0L
$prevIOW    = 0L
$firstIO    = $true

$prevCpuMs  = $proc.TotalProcessorTime.TotalMilliseconds
$prevWall   = [datetime]::UtcNow
$startWall  = $prevWall

for ($i = 0; $i -lt $Samples; $i++) {
    Start-Sleep -Milliseconds $IntervalMs

    $proc.Refresh()
    if ($proc.HasExited) { Write-Warning "Process exited after $i samples."; break }

    $now  = [datetime]::UtcNow
    $wall = ($now - $prevWall).TotalMilliseconds
    $prevWall = $now

    # CPU %  (delta CPU-time / delta wall-time / num-cores)
    $currCpu   = $proc.TotalProcessorTime.TotalMilliseconds
    $cpuDelta  = $currCpu - $prevCpuMs
    $prevCpuMs = $currCpu
    $cpuPct    = [math]::Round($cpuDelta / $wall / $numCores * 100, 1)
    $cpuSamples.Add($cpuPct)

    # Memory
    $ws   = [math]::Round($proc.WorkingSet64     / 1MB, 2)
    $priv = [math]::Round($proc.PrivateMemorySize64 / 1MB, 2)
    if ($ws   -gt $peakWS)   { $peakWS   = $ws }
    if ($priv -gt $peakPriv) { $peakPriv = $priv }

    # IO via WMI (one call per sample is acceptable)
    $wmi = Get-CimInstance Win32_Process -Filter "ProcessId = $($proc.Id)" `
           -Property ReadTransferCount, WriteTransferCount -ErrorAction SilentlyContinue
    if ($wmi) {
        $ior = [long]$wmi.ReadTransferCount
        $iow = [long]$wmi.WriteTransferCount
        if (-not $firstIO) { $totalIOR += $ior - $prevIOR; $totalIOW += $iow - $prevIOW }
        $prevIOR = $ior; $prevIOW = $iow; $firstIO = $false
    }

    $pct = [math]::Round(($i + 1) / $Samples * 100)
    Write-Progress -Activity "Benchmarking $($proc.Name)" `
        -PercentComplete $pct `
        -Status ("Sample {0}/{1}  CPU={2,5}%" -f ($i + 1), $Samples, $cpuPct)
}

Write-Progress -Completed -Activity "Done"

# Stop sender
$ps.Stop() | Out-Null
$rs.Close()

# ── Statistics ────────────────────────────────────────────────────────────────
$duration = ([datetime]::UtcNow - $startWall).TotalSeconds
$arr    = $cpuSamples.ToArray() | Sort-Object
$cpuAvg = [math]::Round(($arr | Measure-Object -Average).Average, 1)
$cpuMin = [math]::Round(($arr | Measure-Object -Minimum).Minimum, 1)
$cpuMax = [math]::Round(($arr | Measure-Object -Maximum).Maximum, 1)
$p95idx = [math]::Min([math]::Floor($arr.Count * 0.95), $arr.Count - 1)
$cpuP95 = [math]::Round($arr[$p95idx], 1)

$iorKB   = [math]::Round($totalIOR / 1KB, 2)
$iowKB   = [math]::Round($totalIOW / 1KB, 2)
$iorRate = if ($duration -gt 0) { [math]::Round($iorKB / $duration, 2) } else { 0 }
$iowRate = if ($duration -gt 0) { [math]::Round($iowKB / $duration, 2) } else { 0 }

# Compute simulated HP/Nm peaks from the sender formula (rpm range 800–8000, maxRpm=8000)
$simPeakNm = 0.0; $simPeakHP = 0.0; $simPeakRpmForNm = 0; $simPeakRpmForHP = 0
for ($r = 800; $r -le 8000; $r += 50) {
    $nm = 150 + 550 * [math]::Sin(($r / 8000.0) * [math]::PI)
    $hp = $nm * $r * [math]::PI / 30 / 745.7
    if ($nm -gt $simPeakNm) { $simPeakNm = $nm; $simPeakRpmForNm = $r }
    if ($hp -gt $simPeakHP) { $simPeakHP = $hp; $simPeakRpmForHP = $r }
}
$simPeakNm = [math]::Round($simPeakNm, 0)
$simPeakHP = [math]::Round($simPeakHP, 0)

$sep = "=" * 74
Write-Host ""
Write-Host $sep
Write-Host ("SUMMARY   {0} samples  duration={1}s  [60PPS sinusoidal]" -f $arr.Count, $duration.ToString('F3'))
Write-Host $sep
Write-Host ("CPU        min={0}%     avg={1}%     p95={2}%     max={3}%" -f $cpuMin, $cpuAvg, $cpuP95, $cpuMax)
Write-Host ("Memory     peak working set={0} MB         peak private={1} MB" -f $peakWS, $peakPriv)
Write-Host ("IO Read    total={0} KB        avg rate={1} KB/s" -f $iorKB, $iorRate)
Write-Host ("IO Write   total={0} KB        avg rate={1} KB/s" -f $iowKB, $iowRate)
Write-Host ("Simulated  rpm=800-8000   peak hp={0} HP @ {1} rpm  peak torque={2} Nm @ {3} rpm" -f $simPeakHP, $simPeakRpmForHP, $simPeakNm, $simPeakRpmForNm)
Write-Host $sep
