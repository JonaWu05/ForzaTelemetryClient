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

        $rpm   = [float](3000 + 3000 * [math]::Abs([math]::Sin($t * 0.8)))
        $lat   = [float]([math]::Sin($t * 0.7) * 8)
        $lon   = [float]([math]::Sin($t * 1.3) * 6)
        $susp  = [float]([math]::Abs([math]::Sin($t * 1.1)) * 0.7)
        $speed = [float](30 + 20 * [math]::Sin($t * 0.3))
        $accel = [byte]([math]::Max(0, [math]::Min(255, 128 + 127 * [math]::Sin($t * 1.2))))
        $brake = [byte]([math]::Max(0, [math]::Min(255, 60  * [math]::Max(0, [math]::Sin($t * 0.9 + 1)))))
        $steer = [byte](([int][math]::Max(-127, [math]::Min(127, 80 * [math]::Sin($t * 0.5)))) -band 0xFF)

        # ── Sled ──
        (i32b 1).CopyTo($pkt, $OFF_IS_RACE_ON)
        (u32b $ts).CopyTo($pkt, $OFF_TIMESTAMP)
        (f32b 8000).CopyTo($pkt, $OFF_ENG_MAX_RPM)
        (f32b 800).CopyTo($pkt,  $OFF_ENG_IDLE_RPM)
        (f32b $rpm).CopyTo($pkt, $OFF_ENG_RPM)
        (f32b $lat).CopyTo($pkt, $OFF_ACCEL_X)
        (f32b $lon).CopyTo($pkt, $OFF_ACCEL_Z)
        # NormSuspTravel FL FR RL RR
        (f32b $susp).CopyTo($pkt,              $OFF_NORM_SUSP_FL)
        (f32b ([float]($susp * 0.9))).CopyTo($pkt, $OFF_NORM_SUSP_FL + 4)
        (f32b ([float]($susp * 0.8))).CopyTo($pkt, $OFF_NORM_SUSP_FL + 8)
        (f32b ([float]($susp * 0.95))).CopyTo($pkt,$OFF_NORM_SUSP_FL + 12)
        # TireSlipRatio x4
        (f32b ([float]([math]::Sin($t * 2)     * 0.2))).CopyTo($pkt, $OFF_SLIP_RATIO)
        (f32b ([float]([math]::Sin($t * 2 + 1) * 0.2))).CopyTo($pkt, $OFF_SLIP_RATIO + 4)
        (f32b ([float]([math]::Sin($t * 2 + 2) * 0.2))).CopyTo($pkt, $OFF_SLIP_RATIO + 8)
        (f32b ([float]([math]::Sin($t * 2 + 3) * 0.2))).CopyTo($pkt, $OFF_SLIP_RATIO + 12)
        # Car
        (i32b 1337).CopyTo($pkt, $OFF_CAR_ORDINAL)
        (i32b 4).CopyTo($pkt,    $OFF_CAR_CLASS)

        # ── Dash ──
        (f32b ($speed / 3.6)).CopyTo($pkt, $OFF_SPEED_MPS)
        # TireTemp x4 (Fahrenheit, ~212±18 F ≈ 100±10 °C)
        (f32b ([float](212 + 18 * [math]::Sin($t)))).CopyTo($pkt,     $OFF_TIRE_TEMP_FL)
        (f32b ([float](212 + 18 * [math]::Sin($t + 1)))).CopyTo($pkt, $OFF_TIRE_TEMP_FL + 4)
        (f32b ([float](212 + 18 * [math]::Sin($t + 2)))).CopyTo($pkt, $OFF_TIRE_TEMP_FL + 8)
        (f32b ([float](212 + 18 * [math]::Sin($t + 3)))).CopyTo($pkt, $OFF_TIRE_TEMP_FL + 12)
        (f32b 0.8).CopyTo($pkt, $OFF_FUEL)
        $pkt[$OFF_GEAR]     = 3
        $pkt[$OFF_ACCEL_BTN]= $accel
        $pkt[$OFF_BRAKE_BTN]= $brake
        $pkt[$OFF_STEER]    = $steer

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

$sep = "═" * 74
""
$sep
"SUMMARY   $($arr.Count) samples  duration=$($duration.ToString('F3'))s"
$sep
"CPU        min={0}%     avg={1}%     p95={2}%     max={3}%" -f $cpuMin, $cpuAvg, $cpuP95, $cpuMax
"Memory     peak working set={0} MB         peak private={1} MB" -f $peakWS, $peakPriv
"IO Read    total={0} KB        avg rate={1} KB/s" -f $iorKB, $iorRate
"IO Write   total={0} KB        avg rate={1} KB/s" -f $iowKB, $iowRate
$sep
