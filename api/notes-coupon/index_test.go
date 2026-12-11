package handler

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCouponLookup(t *testing.T) {
	t.Setenv("NOTES_COUPONS", "ONKAR_50=*:50,ONKAR_100=*:100")

	req := httptest.NewRequest(http.MethodGet, "/api/notes-coupon?code=onkar_50&id=computer-networks", nil)
	rec := httptest.NewRecorder()
	Handler(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("code %d body %s", rec.Code, rec.Body.String())
	}
	var got struct {
		OK  bool `json:"ok"`
		Off int  `json:"off"`
	}
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	if !got.OK || got.Off != 50 {
		t.Fatalf("got %+v", got)
	}

	bad := httptest.NewRequest(http.MethodGet, "/api/notes-coupon?code=nope&id=computer-networks", nil)
	badRec := httptest.NewRecorder()
	Handler(badRec, bad)
	if badRec.Code != http.StatusForbidden {
		t.Fatalf("bad code %d", badRec.Code)
	}
}
