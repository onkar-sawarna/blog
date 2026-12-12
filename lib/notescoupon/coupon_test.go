package notescoupon

import "testing"

func TestOff(t *testing.T) {
	raw := "ONKAR_50=*:50, ONKAR_100=*:100, LLD=objects-as-they-show-up-in-a-request, NET=computer-networks:50, OPEN"

	cases := []struct {
		code, id string
		off      int
		ok       bool
	}{
		{"onkar_50", "computer-networks", 50, true},
		{"ONKAR_100", "objects-as-they-show-up-in-a-request", 100, true},
		{"onkar100", "computer-networks", 100, true},
		{"LLD", "objects-as-they-show-up-in-a-request", 100, true},
		{"LLD", "computer-networks", 0, false},
		{"NET", "computer-networks", 50, true},
		{"NET", "objects-as-they-show-up-in-a-request", 0, false},
		{"OPEN", "computer-networks", 100, true},
		{"nope", "computer-networks", 0, false},
		{"onkar_50", "", 0, false},
	}
	for _, c := range cases {
		off, ok := Off(raw, c.code, c.id)
		if ok != c.ok || off != c.off {
			t.Fatalf("%s %s: got %d %v want %d %v", c.code, c.id, off, ok, c.off, c.ok)
		}
		if Unlocks(raw, c.code, c.id) != (c.ok && c.off >= 100) {
			t.Fatalf("unlocks %s %s", c.code, c.id)
		}
	}
}

func TestOffDefaultWhenEnvEmpty(t *testing.T) {
	off, ok := Off("", "onkar_100", "computer-networks")
	if !ok || off != 100 {
		t.Fatalf("free code got %d %v", off, ok)
	}
	off, ok = Off("", "onkar_50", "objects-as-they-show-up-in-a-request")
	if !ok || off != 50 {
		t.Fatalf("half off got %d %v", off, ok)
	}
}

func TestPayPaise(t *testing.T) {
	if PayPaise(4900, 50) != 2450 {
		t.Fatalf("half of 49 rupees")
	}
	if PayPaise(4900, 100) != 0 {
		t.Fatalf("free")
	}
	if PayPaise(4900, 0) != 4900 {
		t.Fatalf("no off")
	}
}
