// 設定檔讀寫與版本資訊，設定存於 %APPDATA%\ForzaTelemetryClient\
package main

import (
	_ "embed"
	"encoding/json"
	"os"
	"path/filepath"
)

func (a *App) settingsPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "ForzaTelemetryClient", "settings.json"), nil
}

// webviewDataPath 固定 WebView2 的快取資料夾。
func (a *App) webviewDataPath() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "" // 空字串 → 退回 Wails 預設
	}
	return filepath.Join(dir, "ForzaTelemetryClient", "WebView2")
}

// readSettingsRaw 讀原始 settings.json，供 LoadSettings 與 WebviewGpuDisabled 共用
func (a *App) readSettingsRaw() ([]byte, error) {
	path, err := a.settingsPath()
	if err != nil {
		return nil, err
	}
	return os.ReadFile(path)
}

// WebviewGpuDisabled 在視窗建立前讀取，決定 WebView2 是否走軟體渲染。
// 預設 true——軟體渲染不會跟可能已被遊戲吃滿的 GPU 搶資源。改設定需重啟才生效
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

//go:embed wails.json
var wailsConfig []byte

// GetVersion 版本號以 wails.json 的 info.productVersion 為唯一來源
func (a *App) GetVersion() string {
	var cfg struct {
		Info struct {
			ProductVersion string `json:"productVersion"`
		} `json:"info"`
	}
	if json.Unmarshal(wailsConfig, &cfg) != nil {
		return ""
	}
	return cfg.Info.ProductVersion
}
