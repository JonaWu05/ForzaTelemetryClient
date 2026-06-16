package main

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"math"
	"testing"
)

// 組一個 324-byte 原始封包，在官方 offset 上塞已知值（對齊 parseForza）
func makePacket(raceOn int32, ts uint32, posX float32, speed float32, gear byte) []byte {
	b := make([]byte, forzaPacketSize)
	binary.LittleEndian.PutUint32(b[0:], uint32(raceOn))            // IsRaceOn
	binary.LittleEndian.PutUint32(b[4:], ts)                        // TimestampMS
	binary.LittleEndian.PutUint32(b[244:], math.Float32bits(posX))  // PositionX
	binary.LittleEndian.PutUint32(b[256:], math.Float32bits(speed)) // SpeedMps
	b[319] = gear                                                   // Gear
	return b
}

func binBlob(packets ...[]byte) *bufio.Reader {
	var buf bytes.Buffer
	buf.WriteString(recMagic)
	_ = binary.Write(&buf, binary.LittleEndian, uint32(forzaPacketSize))
	for _, p := range packets {
		buf.Write(p)
	}
	return bufio.NewReader(bytes.NewReader(buf.Bytes()))
}

func TestLoadBinaryRoundTrip(t *testing.T) {
	frames, err := loadBinaryRec(binBlob(
		makePacket(1, 1000, 12.5, 55.0, 3),
		makePacket(1, 1033, -8.25, 60.5, 4),
	), 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(frames) != 2 {
		t.Fatalf("want 2 frames, got %d", len(frames))
	}
	f := frames[0]
	if f.IsRaceOn != 1 || f.TimestampMS != 1000 || f.PositionX != 12.5 || f.SpeedMps != 55.0 || f.Gear != 3 {
		t.Errorf("frame0 mismatch: race=%d ts=%d posX=%v spd=%v gear=%d",
			f.IsRaceOn, f.TimestampMS, f.PositionX, f.SpeedMps, f.Gear)
	}
	if frames[1].PositionX != -8.25 || frames[1].Gear != 4 {
		t.Errorf("frame1 mismatch: posX=%v gear=%d", frames[1].PositionX, frames[1].Gear)
	}
}

// 錄製中途被中斷 → 檔尾殘缺一個不完整封包，應丟棄殘段、回傳已完整的圈
func TestLoadBinaryPartialTailDropped(t *testing.T) {
	// 一個完整封包後再塞 3 個垃圾 byte（不足一個封包，模擬錄製中途被砍）
	var buf bytes.Buffer
	buf.WriteString(recMagic)
	_ = binary.Write(&buf, binary.LittleEndian, uint32(forzaPacketSize))
	buf.Write(makePacket(1, 1000, 1, 2, 2))
	buf.Write([]byte{9, 9, 9})

	frames, err := loadBinaryRec(bufio.NewReader(bytes.NewReader(buf.Bytes())), 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(frames) != 1 {
		t.Fatalf("want 1 frame (partial tail dropped), got %d", len(frames))
	}
}

// 舊版 JSONL 檔仍要能載入
func TestLoadJSONLBackCompat(t *testing.T) {
	data := "{\"IsRaceOn\":1,\"TimestampMS\":5,\"PositionX\":3.5,\"Gear\":2}\n" +
		"{\"IsRaceOn\":1,\"TimestampMS\":38,\"PositionX\":4.5,\"Gear\":3}\n"
	frames, err := loadJSONLRec(bufio.NewReader(bytes.NewReader([]byte(data))))
	if err != nil {
		t.Fatal(err)
	}
	if len(frames) != 2 || frames[0].PositionX != 3.5 || frames[1].Gear != 3 {
		t.Fatalf("jsonl mismatch: %+v", frames)
	}
}
