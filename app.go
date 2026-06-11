package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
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

func (a *App) LoadSettings() string {
	path, err := a.settingsPath()
	if err != nil {
		return ""
	}
	data, err := os.ReadFile(path)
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
			var pkt ForzaTelemetry
			if err = binary.Read(bytes.NewReader(buf[:324]), binary.LittleEndian, &pkt); err != nil {
				continue
			}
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
				if a.recActive && a.recFile != nil {
					if line, merr := json.Marshal(data); merr == nil {
						a.recFile.Write(append(line, '\n'))
					}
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
