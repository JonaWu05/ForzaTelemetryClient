// 遙測錄製與回放：錄成一行一筆 JSON 的檔案，回放時整檔載入
package main

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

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
	a.recWriter = bufio.NewWriter(f)
	a.recEnc = json.NewEncoder(a.recWriter)
	a.recActive = true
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
