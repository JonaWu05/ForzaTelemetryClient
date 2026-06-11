package main

import (
	"bufio"
	"context"
	"encoding/binary"
	"encoding/json"
	"math"
	"net"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// ForzaTelemetry 完美對齊官方 FH6 324-Byte 標準規格
type ForzaTelemetry struct {
	// ── Sled 區段 (Bytes 0–231) ──────────────────────────────────────────
	IsRaceOn             int32   `json:"IsRaceOn"`
	TimestampMS          uint32  `json:"TimestampMS"`
	EngineMaxRpm         float32 `json:"EngineMaxRpm"`
	EngineIdleRpm        float32 `json:"EngineIdleRpm"`
	CurrentEngineRpm     float32 `json:"CurrentEngineRpm"`
	AccelerationX        float32 `json:"AccelerationX"`
	AccelerationY        float32 `json:"AccelerationY"`
	AccelerationZ        float32 `json:"AccelerationZ"`
	VelocityX            float32 `json:"VelocityX"`
	VelocityY            float32 `json:"VelocityY"`
	VelocityZ            float32 `json:"VelocityZ"`
	AngularVelocityX     float32 `json:"AngularVelocityX"`
	AngularVelocityY     float32 `json:"AngularVelocityY"`
	AngularVelocityZ     float32 `json:"AngularVelocityZ"`
	Yaw                  float32 `json:"Yaw"`
	Pitch                float32 `json:"Pitch"`
	Roll                 float32 `json:"Roll"`
	NormSuspTravelFL     float32 `json:"NormSuspTravelFL"`
	NormSuspTravelFR     float32 `json:"NormSuspTravelFR"`
	NormSuspTravelRL     float32 `json:"NormSuspTravelRL"`
	NormSuspTravelRR     float32 `json:"NormSuspTravelRR"`
	TireSlipRatioFL      float32 `json:"TireSlipRatioFL"`
	TireSlipRatioFR      float32 `json:"TireSlipRatioFR"`
	TireSlipRatioRL      float32 `json:"TireSlipRatioRL"`
	TireSlipRatioRR      float32 `json:"TireSlipRatioRR"`
	WheelRotationSpeedFL float32 `json:"WheelRotationSpeedFL"`
	WheelRotationSpeedFR float32 `json:"WheelRotationSpeedFR"`
	WheelRotationSpeedRL float32 `json:"WheelRotationSpeedRL"`
	WheelRotationSpeedRR float32 `json:"WheelRotationSpeedRR"`
	WheelOnRumbleStripFL float32 `json:"-"`
	WheelOnRumbleStripFR float32 `json:"-"`
	WheelOnRumbleStripRL float32 `json:"-"`
	WheelOnRumbleStripRR float32 `json:"-"`
	WheelInPuddleDepthFL float32 `json:"-"`
	WheelInPuddleDepthFR float32 `json:"-"`
	WheelInPuddleDepthRL float32 `json:"-"`
	WheelInPuddleDepthRR float32 `json:"-"`
	SurfaceRumbleFL      float32 `json:"-"`
	SurfaceRumbleFR      float32 `json:"-"`
	SurfaceRumbleRL      float32 `json:"-"`
	SurfaceRumbleRR      float32 `json:"-"`
	TireSlipAngleFL      float32 `json:"TireSlipAngleFL"`
	TireSlipAngleFR      float32 `json:"TireSlipAngleFR"`
	TireSlipAngleRL      float32 `json:"TireSlipAngleRL"`
	TireSlipAngleRR      float32 `json:"TireSlipAngleRR"`
	TireCombinedSlipFL   float32 `json:"TireCombinedSlipFL"`
	TireCombinedSlipFR   float32 `json:"TireCombinedSlipFR"`
	TireCombinedSlipRL   float32 `json:"TireCombinedSlipRL"`
	TireCombinedSlipRR   float32 `json:"TireCombinedSlipRR"`
	SuspTravelMetersFL   float32 `json:"SuspTravelMetersFL"`
	SuspTravelMetersFR   float32 `json:"SuspTravelMetersFR"`
	SuspTravelMetersRL   float32 `json:"SuspTravelMetersRL"`
	SuspTravelMetersRR   float32 `json:"SuspTravelMetersRR"`
	CarOrdinal           int32   `json:"CarOrdinal"`
	CarClass             int32   `json:"CarClass"`
	CarPerformanceIndex  int32   `json:"CarPerformanceIndex"`
	DrivetrainType       int32   `json:"DrivetrainType"`
	NumCylinders         int32   `json:"NumCylinders"`

	// ── FH6 專屬區段 (Bytes 232–243) ──────────────────────────────────────
	CarGroup         uint32  `json:"-"`
	SmashableVelDiff float32 `json:"-"`
	SmashableMass    float32 `json:"-"`

	// ── Dash 區段 (Bytes 244–322) ──────────────────────────────────────────
	PositionX                   float32 `json:"PositionX"`
	PositionY                   float32 `json:"PositionY"`
	PositionZ                   float32 `json:"PositionZ"`
	SpeedMps                    float32 `json:"SpeedMps"`
	Power                       float32 `json:"Power"`
	Torque                      float32 `json:"Torque"`
	TireTempFL                  float32 `json:"TireTempFL"`
	TireTempFR                  float32 `json:"TireTempFR"`
	TireTempRL                  float32 `json:"TireTempRL"`
	TireTempRR                  float32 `json:"TireTempRR"`
	Boost                       float32 `json:"Boost"`
	Fuel                        float32 `json:"Fuel"`
	DistanceTraveled            float32 `json:"DistanceTraveled"`
	BestLap                     float32 `json:"BestLap"`
	LastLap                     float32 `json:"LastLap"`
	CurrentLap                  float32 `json:"CurrentLap"`
	CurrentRaceTime             float32 `json:"CurrentRaceTime"`
	LapNumber                   uint16  `json:"LapNumber"`
	RacePosition                uint8   `json:"RacePosition"`
	Accel                       uint8   `json:"Accel"`
	Brake                       uint8   `json:"Brake"`
	Clutch                      uint8   `json:"Clutch"`
	HandBrake                   uint8   `json:"HandBrake"`
	Gear                        uint8   `json:"Gear"`
	Steer                       int8    `json:"Steer"`
	NormalizedDrivingLine       int8    `json:"-"`
	NormalizedAIBrakeDifference int8    `json:"-"`

	// Byte 323: 尾端 Padding
	_ byte
}

type App struct {
	ctx       context.Context
	mu        sync.Mutex
	udpCancel context.CancelFunc
	recMu     sync.Mutex
	recFile   *os.File
	recWriter *bufio.Writer
	recEnc    *json.Encoder
	recActive bool
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	_ = a.startUDP("0.0.0.0:20066")
}

func (a *App) settingsPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "ForzaTelemetryClient", "settings.json"), nil
}

// webviewDataPath returns a fixed WebView2 user-data folder. Without this, WebView2
// defaults to %APPDATA%\<exe-name>, so every renamed build (ForzaTelemetryClient_0.1.0,
// _fix_0.0.5, …) spawns its own cache folder. Pinning it keeps a single shared folder.
func (a *App) webviewDataPath() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "" // empty → fall back to Wails default
	}
	return filepath.Join(dir, "ForzaTelemetryClient", "WebView2")
}

// readSettingsRaw reads the raw settings.json bytes. Shared by LoadSettings and
// WebviewGpuDisabled so the path + read logic lives in one place.
func (a *App) readSettingsRaw() ([]byte, error) {
	path, err := a.settingsPath()
	if err != nil {
		return nil, err
	}
	return os.ReadFile(path)
}

// WebviewGpuDisabled is read at startup (before the window is created) to decide
// whether the WebView2 runs on software rendering. Defaults to true — software
// rendering avoids competing for a GPU that the game may already have maxed out.
// Changing the setting only takes effect after an app restart.
func (a *App) WebviewGpuDisabled() bool {
	data, err := a.readSettingsRaw()
	if err != nil {
		return true
	}
	var s struct {
		DisableGpu *bool `json:"disableGpu"`
	}
	if json.Unmarshal(data, &s) != nil || s.DisableGpu == nil {
		return true
	}
	return *s.DisableGpu
}

func (a *App) LoadSettings() string {
	data, err := a.readSettingsRaw()
	if err != nil {
		return ""
	}
	return string(data)
}

func (a *App) SaveSettings(data string) error {
	path, err := a.settingsPath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		return err
	}
	return os.WriteFile(path, []byte(data), 0644)
}

// SetUDPConfig is bound to the frontend — restarts the UDP listener with a new address.
func (a *App) SetUDPConfig(ip, port string) string {
	addr := ip + ":" + port
	if err := a.startUDP(addr); err != nil {
		return "error: " + err.Error()
	}
	return "ok"
}

// startUDP binds the UDP socket first to detect errors immediately, then hands
// the open connection to the listener goroutine.
func (a *App) startUDP(addr string) error {
	udpAddr, err := net.ResolveUDPAddr("udp", addr)
	if err != nil {
		return err
	}
	conn, err := net.ListenUDP("udp", udpAddr)
	if err != nil {
		return err
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	if a.udpCancel != nil {
		a.udpCancel()
	}
	listenCtx, cancel := context.WithCancel(a.ctx)
	a.udpCancel = cancel
	go a.listenForza(listenCtx, conn)
	return nil
}

// f32 reads a little-endian float32 at byte offset off.
func f32(b []byte, off int) float32 {
	return math.Float32frombits(binary.LittleEndian.Uint32(b[off:]))
}

// parseForza decodes a 324-byte FH6 packet by fixed byte offsets — zero reflection,
// zero allocation. Only fields that are forwarded to the frontend / recorded are
// read; the `json:"-"` padding fields are intentionally skipped.
func parseForza(b []byte) ForzaTelemetry {
	var p ForzaTelemetry
	// ── Sled ──
	p.IsRaceOn = int32(binary.LittleEndian.Uint32(b[0:]))
	p.TimestampMS = binary.LittleEndian.Uint32(b[4:])
	p.EngineMaxRpm = f32(b, 8)
	p.EngineIdleRpm = f32(b, 12)
	p.CurrentEngineRpm = f32(b, 16)
	p.AccelerationX = f32(b, 20)
	p.AccelerationY = f32(b, 24)
	p.AccelerationZ = f32(b, 28)
	p.VelocityX = f32(b, 32)
	p.VelocityY = f32(b, 36)
	p.VelocityZ = f32(b, 40)
	p.AngularVelocityX = f32(b, 44)
	p.AngularVelocityY = f32(b, 48)
	p.AngularVelocityZ = f32(b, 52)
	p.Yaw = f32(b, 56)
	p.Pitch = f32(b, 60)
	p.Roll = f32(b, 64)
	p.NormSuspTravelFL = f32(b, 68)
	p.NormSuspTravelFR = f32(b, 72)
	p.NormSuspTravelRL = f32(b, 76)
	p.NormSuspTravelRR = f32(b, 80)
	p.TireSlipRatioFL = f32(b, 84)
	p.TireSlipRatioFR = f32(b, 88)
	p.TireSlipRatioRL = f32(b, 92)
	p.TireSlipRatioRR = f32(b, 96)
	p.WheelRotationSpeedFL = f32(b, 100)
	p.WheelRotationSpeedFR = f32(b, 104)
	p.WheelRotationSpeedRL = f32(b, 108)
	p.WheelRotationSpeedRR = f32(b, 112)
	// b[116..164): WheelOnRumbleStrip / WheelInPuddleDepth / SurfaceRumble — unused
	p.TireSlipAngleFL = f32(b, 164)
	p.TireSlipAngleFR = f32(b, 168)
	p.TireSlipAngleRL = f32(b, 172)
	p.TireSlipAngleRR = f32(b, 176)
	p.TireCombinedSlipFL = f32(b, 180)
	p.TireCombinedSlipFR = f32(b, 184)
	p.TireCombinedSlipRL = f32(b, 188)
	p.TireCombinedSlipRR = f32(b, 192)
	p.SuspTravelMetersFL = f32(b, 196)
	p.SuspTravelMetersFR = f32(b, 200)
	p.SuspTravelMetersRL = f32(b, 204)
	p.SuspTravelMetersRR = f32(b, 208)
	p.CarOrdinal = int32(binary.LittleEndian.Uint32(b[212:]))
	p.CarClass = int32(binary.LittleEndian.Uint32(b[216:]))
	p.CarPerformanceIndex = int32(binary.LittleEndian.Uint32(b[220:]))
	p.DrivetrainType = int32(binary.LittleEndian.Uint32(b[224:]))
	p.NumCylinders = int32(binary.LittleEndian.Uint32(b[228:]))
	// b[232..244): CarGroup / SmashableVelDiff / SmashableMass — unused
	// ── Dash ──
	p.PositionX = f32(b, 244)
	p.PositionY = f32(b, 248)
	p.PositionZ = f32(b, 252)
	p.SpeedMps = f32(b, 256)
	p.Power = f32(b, 260)
	p.Torque = f32(b, 264)
	p.TireTempFL = f32(b, 268)
	p.TireTempFR = f32(b, 272)
	p.TireTempRL = f32(b, 276)
	p.TireTempRR = f32(b, 280)
	p.Boost = f32(b, 284)
	p.Fuel = f32(b, 288)
	p.DistanceTraveled = f32(b, 292)
	p.BestLap = f32(b, 296)
	p.LastLap = f32(b, 300)
	p.CurrentLap = f32(b, 304)
	p.CurrentRaceTime = f32(b, 308)
	p.LapNumber = binary.LittleEndian.Uint16(b[312:])
	p.RacePosition = b[314]
	p.Accel = b[315]
	p.Brake = b[316]
	p.Clutch = b[317]
	p.HandBrake = b[318]
	p.Gear = b[319]
	p.Steer = int8(b[320])
	// b[321..324): NormalizedDrivingLine / NormalizedAIBrakeDifference / padding — unused
	return p
}

func (a *App) listenForza(ctx context.Context, conn *net.UDPConn) {
	defer conn.Close()

	go func() {
		<-ctx.Done()
		conn.Close()
	}()

	buf := make([]byte, 1024)
	ticker := time.NewTicker(33 * time.Millisecond)
	defer ticker.Stop()

	var (
		pktMu   sync.Mutex
		current ForzaTelemetry
		hasNew  bool
	)

	go func() {
		for {
			n, _, err := conn.ReadFromUDP(buf)
			if err != nil {
				return
			}
			if n < 324 {
				continue
			}
			pkt := parseForza(buf[:324])
			if pkt.IsRaceOn == 1 {
				pktMu.Lock()
				current = pkt
				hasNew = true
				pktMu.Unlock()
			}
		}
	}()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			pktMu.Lock()
			if hasNew {
				data := current
				hasNew = false
				pktMu.Unlock()
				runtime.EventsEmit(a.ctx, "forza-data", data)
				a.recMu.Lock()
				if a.recActive && a.recEnc != nil {
					// Encode writes the JSON object followed by '\n', straight into
					// the buffered writer — no intermediate []byte per frame.
					_ = a.recEnc.Encode(data)
				}
				a.recMu.Unlock()
			} else {
				pktMu.Unlock()
			}
		}
	}
}

func (a *App) GetDefaultRecDir() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "ForzaTelemetryClient", "dataRec")
}

func (a *App) OpenFolderDialog(defaultDir string) string {
	path, err := runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title:            "選擇錄製儲存資料夾",
		DefaultDirectory: defaultDir,
	})
	if err != nil {
		return ""
	}
	return path
}

func (a *App) StartRecording(recDir string, carName string) error {
	if recDir == "" {
		recDir = a.GetDefaultRecDir()
	}
	if err := os.MkdirAll(recDir, 0755); err != nil {
		return err
	}
	safe := regexp.MustCompile(`[^a-zA-Z0-9_\-]`).ReplaceAllString(
		strings.ReplaceAll(strings.TrimSpace(carName), " ", "_"), "")
	ts := time.Now().Format("20060102_150405")
	var name string
	if safe != "" {
		name = ts + "_" + safe + ".json"
	} else {
		name = ts + ".json"
	}
	f, err := os.Create(filepath.Join(recDir, name))
	if err != nil {
		return err
	}
	a.recMu.Lock()
	a.recFile = f
	a.recWriter = bufio.NewWriter(f)
	a.recEnc = json.NewEncoder(a.recWriter)
	a.recActive = true
	a.recMu.Unlock()
	return nil
}

func (a *App) StopRecording() string {
	a.recMu.Lock()
	defer a.recMu.Unlock()
	if !a.recActive || a.recFile == nil {
		return ""
	}
	path := a.recFile.Name()
	if a.recWriter != nil {
		a.recWriter.Flush()
		a.recWriter = nil
	}
	a.recEnc = nil
	a.recFile.Close()
	a.recFile = nil
	a.recActive = false
	return path
}

func (a *App) OpenRecordingDialog(defaultDir string) string {
	if defaultDir == "" {
		defaultDir = a.GetDefaultRecDir()
	}
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title:            "載入錄製檔案",
		DefaultDirectory: defaultDir,
		Filters:          []runtime.FileFilter{{DisplayName: "ForzaRec (*.json)", Pattern: "*.json"}},
	})
	if err != nil {
		return ""
	}
	return path
}

func (a *App) LoadRecording(path string) ([]ForzaTelemetry, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var frames []ForzaTelemetry
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		var frame ForzaTelemetry
		if json.Unmarshal(scanner.Bytes(), &frame) == nil {
			frames = append(frames, frame)
		}
	}
	return frames, scanner.Err()
}
