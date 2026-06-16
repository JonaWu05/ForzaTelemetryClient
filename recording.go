// 遙測錄製與回放：錄成一行一筆 JSON 的檔案，回放時整檔載入
package main

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// recMagic：新版錄製檔開頭辨識碼（二進位原始封包格式）。副檔名仍 .json，靠這個內容辨識新舊格式。
const recMagic = "FZT1"

// recFlushEvery：每寫入這麼多封包就 Flush 一次。60Hz 下約 1 秒，
// 把「遊戲當掉/斷電」時的尾段損失上限壓在 ~1 秒，不必每筆都做寫盤系統呼叫。
const recFlushEvery = 60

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

// StartRecording 開新錄製檔，檔名 = 時間戳 + 車名（去掉特殊字元）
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
	a.recWriter = bufio.NewWriter(f) // 預設緩衝(~4KB)：60Hz 下每秒幾次寫盤,且未按停止就關 App 時尾段損失極小
	// 檔頭：magic + 封包大小。載入時據此辨識「二進位原始封包」格式（與舊 JSONL 並存）
	a.recWriter.WriteString(recMagic)
	_ = binary.Write(a.recWriter, binary.LittleEndian, uint32(forzaPacketSize))
	a.recActive = true
	a.recPktCount = 0
	a.recMu.Unlock()
	return nil
}

// StopRecording 收尾並回傳檔案路徑，沒在錄則回空字串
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

// LoadRecording 載入錄製檔，自動辨識格式：
//   - 開頭是 recMagic → 新版「原始封包二進位」（全速錄製、體積小、保留所有欄位）
//   - 否則 → 舊版 JSONL（一行一筆 JSON），確保既有 .json 舊檔仍可載入
func (a *App) LoadRecording(path string) ([]ForzaTelemetry, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var fileSize int64
	if fi, statErr := f.Stat(); statErr == nil {
		fileSize = fi.Size()
	}
	r := bufio.NewReader(f)
	if magic, _ := r.Peek(len(recMagic)); string(magic) == recMagic {
		return loadBinaryRec(r, fileSize)
	}
	return loadJSONLRec(r)
}

// loadBinaryRec 讀「檔頭(magic + 封包大小) + 連續 N×封包」格式。
// fileSize 為整檔位元組數（0 表示未知），用來預估筆數預先配置 slice，省去大檔反覆 realloc。
func loadBinaryRec(r *bufio.Reader, fileSize int64) ([]ForzaTelemetry, error) {
	hdr := make([]byte, len(recMagic)+4)
	if _, err := io.ReadFull(r, hdr); err != nil {
		return nil, err
	}
	size := int(binary.LittleEndian.Uint32(hdr[len(recMagic):]))
	if size < forzaPacketSize || size > 4096 {
		size = forzaPacketSize // 防呆：檔頭異常就退回官方規格大小
	}
	est := 0
	if fileSize > int64(len(hdr)) {
		est = int((fileSize - int64(len(hdr))) / int64(size))
	}
	frames := make([]ForzaTelemetry, 0, est)
	buf := make([]byte, size)
	for {
		if _, err := io.ReadFull(r, buf); err != nil {
			break // EOF 或殘缺尾段（錄製中途被中斷）→ 停止，已讀的照常回傳
		}
		frames = append(frames, parseForza(buf[:forzaPacketSize]))
	}
	return frames, nil
}

// loadJSONLRec 讀舊版一行一筆 JSON
func loadJSONLRec(r *bufio.Reader) ([]ForzaTelemetry, error) {
	var frames []ForzaTelemetry
	scanner := bufio.NewScanner(r)
	for scanner.Scan() {
		var frame ForzaTelemetry
		if json.Unmarshal(scanner.Bytes(), &frame) == nil {
			frames = append(frames, frame)
		}
	}
	return frames, scanner.Err()
}
