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

// startUDP 先停掉舊監聽並等它釋放 socket，再綁新位址——否則沿用同一個埠重綁時
// 舊 socket 還佔著，net.ListenUDP 會以「address already in use」失敗。
func (a *App) startUDP(addr string) error {
	udpAddr, err := net.ResolveUDPAddr("udp", addr)
	if err != nil {
		return err
	}

	a.mu.Lock()
	defer a.mu.Unlock()

	if a.udpCancel != nil {
		a.udpCancel()
		if a.udpDone != nil {
			<-a.udpDone // 等舊 listenForza 把 conn 關閉、埠釋放後才往下綁
		}
	}

	conn, err := net.ListenUDP("udp", udpAddr)
	if err != nil {
		a.udpCancel = nil
		a.udpDone = nil
		return err
	}

	listenCtx, cancel := context.WithCancel(a.ctx)
	done := make(chan struct{})
	a.udpCancel = cancel
	a.udpDone = done
	go a.listenForza(listenCtx, conn, done)
	return nil
}

// listenForza 內部兩個 goroutine 分工：
//
//	收包 goroutine：全速收包 → 全速錄製(寫原始封包)，並只留最新一筆給 UI
//	主迴圈：每 33ms（對齊前端 30Hz）把最新一筆推送一次，避免無效推送
func (a *App) listenForza(ctx context.Context, conn *net.UDPConn, done chan struct{}) {
	defer close(done) // 最後才執行（defer LIFO）：確保 conn 已關閉、埠已釋放後才通知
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
			if n < forzaPacketSize {
				continue
			}
			pkt := parseForza(buf[:forzaPacketSize])
			if pkt.IsRaceOn != 1 {
				continue
			}
			// 全速錄製：每個 race 封包的原始位元組直接寫入（不經 UI 的 33ms 節流，保留 60Hz）。
			// Write 會同步複製進緩衝，回傳後 buf 才被下次 ReadFromUDP 覆蓋，故安全。
			a.recMu.Lock()
			if a.recActive && a.recWriter != nil {
				_, _ = a.recWriter.Write(buf[:forzaPacketSize])
				a.recPktCount++
				if a.recPktCount >= recFlushEvery {
					a.recWriter.Flush() // 約每秒落盤一次，限縮當掉/斷電時的尾段損失
					a.recPktCount = 0
				}
			}
			a.recMu.Unlock()
			// UI：只留最新一筆，由 ticker 節流推送
			pktMu.Lock()
			current = pkt
			hasNew = true
			pktMu.Unlock()
		}
	}()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			// 只負責「推送 UI」(對齊前端 30Hz)；錄製已移到收包 goroutine 全速寫入
			pktMu.Lock()
			if hasNew {
				data := current
				hasNew = false
				pktMu.Unlock()
				runtime.EventsEmit(a.ctx, "forza-data", data)
			} else {
				pktMu.Unlock()
			}
		}
	}
}
