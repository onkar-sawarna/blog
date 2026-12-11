package notescoupon

import (
	"crypto/subtle"
	"strconv"
	"strings"
)

// Off is the percent taken off the price. 100 means the file is free.
//
// NOTES_COUPONS is a comma list of CODE=scope[:off].
// scope is * (or all) for every note, or a note id.
// off defaults to 100. A bare CODE, with no equals, is 100% off every note.
func Off(raw, code, noteID string) (int, bool) {
	code = norm(code)
	noteID = strings.TrimSpace(noteID)
	if code == "" || noteID == "" {
		return 0, false
	}
	for _, part := range strings.Split(raw, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		got, rest, hasScope := strings.Cut(part, "=")
		got = norm(got)
		if got == "" || !same(got, code) {
			continue
		}
		if !hasScope {
			return 100, true
		}
		scope, offStr, hasOff := strings.Cut(strings.TrimSpace(rest), ":")
		scope = strings.TrimSpace(scope)
		off := 100
		if hasOff {
			n, err := strconv.Atoi(strings.TrimSpace(offStr))
			if err != nil || n < 1 || n > 100 {
				continue
			}
			off = n
		}
		if scope == "" || scope == "*" || strings.EqualFold(scope, "all") {
			return off, true
		}
		if strings.EqualFold(scope, noteID) {
			return off, true
		}
	}
	return 0, false
}

// Unlocks reports whether code may download noteID with no payment.
func Unlocks(raw, code, noteID string) bool {
	off, ok := Off(raw, code, noteID)
	return ok && off >= 100
}

func PayPaise(base, off int) int {
	if off >= 100 {
		return 0
	}
	if off <= 0 || base <= 0 {
		return base
	}
	n := base * (100 - off) / 100
	if n < 100 {
		return 100
	}
	return n
}

func norm(s string) string {
	var b strings.Builder
	for _, r := range strings.TrimSpace(s) {
		switch {
		case r >= 'a' && r <= 'z':
			b.WriteRune(r - 32)
		case r >= 'A' && r <= 'Z', r >= '0' && r <= '9':
			b.WriteRune(r)
		}
	}
	return b.String()
}

func same(a, b string) bool {
	if len(a) != len(b) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}
