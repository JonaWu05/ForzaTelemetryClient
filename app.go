// App 主結構與生命週期：欄位分屬 UDP 監聽與錄製兩組，方法實作分散在
// settings.go / udp.go / telemetry.go / recording.go
package main

import (
	"bufio"
	"context"
	"os"
	"sync"
)

type App struct {
	ctx         context.Context
	mu          sync.Mutex
	udpCancel   context.CancelFunc
	udpDone     chan struct{} // 舊監聽完全收掉（socket 已釋放）時關閉，供重啟時等待
	recMu       sync.Mutex
	recFile     *os.File
	recWriter   *bufio.Writer
	recActive   bool
	recPktCount int // 自上次 Flush 後寫入的封包數，達 recFlushEvery 就 Flush
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	_ = a.startUDP("0.0.0.0:20066")
}
