// 玩家自製賽道設定檔：放在 appdata 的 tracks 資料夾，exe 啟動讀取、可讀寫。
// 內建賽道仍烤進前端 bundle；這裡只管玩家自己畫的（或用腳本產生丟進來的）。
package main

import (
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func (a *App) GetTracksDir() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "ForzaTelemetryClient", "tracks")
}

// 只去掉檔名非法字元，保留中文等 unicode（賽道名常是中文）
var illegalFsChars = regexp.MustCompile(`[<>:"/\\|?*\x00-\x1f]`)

func trackFileName(name string) string {
	s := illegalFsChars.ReplaceAllString(strings.TrimSpace(name), "_")
	if s == "" {
		s = "track"
	}
	return s + ".json"
}

// ListTrackProfiles 讀 tracks/ 底下所有 *.json，回傳各檔原始 JSON 文字（已驗證合法）
func (a *App) ListTrackProfiles() ([]string, error) {
	dir := a.GetTracksDir()
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return []string{}, nil // 還沒建資料夾就是沒有自製賽道
		}
		return nil, err
	}
	out := []string{}
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(strings.ToLower(e.Name()), ".json") {
			continue
		}
		b, err := os.ReadFile(filepath.Join(dir, e.Name()))
		if err == nil && json.Valid(b) {
			out = append(out, string(b))
		}
	}
	return out, nil
}

// SaveTrackProfile 把一份設定檔（JSON 文字）寫進 tracks/<name>.json
func (a *App) SaveTrackProfile(name string, content string) error {
	if !json.Valid([]byte(content)) {
		return errors.New("invalid track JSON")
	}
	dir := a.GetTracksDir()
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, trackFileName(name)), []byte(content), 0644)
}

// DeleteTrackProfile 刪掉 tracks/<name>.json
func (a *App) DeleteTrackProfile(name string) error {
	err := os.Remove(filepath.Join(a.GetTracksDir(), trackFileName(name)))
	if os.IsNotExist(err) {
		return nil
	}
	return err
}

// OpenTracksFolder 在檔案總管開啟 tracks 資料夾（讓玩家把腳本產生的賽道丟進來）
func (a *App) OpenTracksFolder() error {
	dir := a.GetTracksDir()
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	if err := exec.Command("explorer", dir).Start(); err != nil {
		runtime.LogError(a.ctx, "open tracks folder: "+err.Error())
	}
	return nil
}
