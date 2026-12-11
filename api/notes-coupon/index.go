package handler

import (
	"encoding/json"
	"net/http"
	"os"
	"strings"

	"github.com/onkar-sawarna/blog/lib/notescoupon"
	"github.com/onkar-sawarna/blog/lib/notespec"
)

func Handler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET")
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	id := strings.TrimSpace(r.URL.Query().Get("id"))
	code := strings.TrimSpace(r.URL.Query().Get("code"))
	if _, ok := notespec.ByID(id); !ok {
		http.Error(w, "Unknown note", http.StatusNotFound)
		return
	}
	off, ok := notescoupon.Off(env("NOTES_COUPONS"), code, id)
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if !ok {
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(map[string]any{"ok": false})
		return
	}
	_ = json.NewEncoder(w).Encode(map[string]any{"ok": true, "off": off, "id": id})
}

func env(name string) string {
	v := strings.TrimSpace(os.Getenv(name))
	return strings.Trim(v, `"'`)
}
