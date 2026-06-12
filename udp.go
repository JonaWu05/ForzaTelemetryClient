// UDP 監聽：收 Forza 封包、解析後以 30Hz 推給前端
package main

import (
	"context"
	"net"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// SetUDPConfig 綁定給前端——用新位址重啟 UDP 監聽
func (a *App) SetUDPConfig(ip, port string) string {
	addr := ip + ":" + port
	if err := a.startUDP(addr); err != nil {
		return "error: " + err.Error()
	}
	return "ok"
}

// startUDP 先綁 socket 讓錯誤立刻浮現，成功才交給監聽 goroutine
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

// listenForza 內部兩個 goroutine 分工：一個全速收包只留最新一筆，
// 主迴圈每 33ms（對齊前端 30Hz）才推送一次，避免無效推送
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
					// Encode 直接把 JSON + '\n' 寫進緩衝，每幀零中間配置
					_ = a.recEnc.Encode(data)
				}
				a.recMu.Unlock()
			} else {
				pktMu.Unlock()
			}
		}
	}
}
