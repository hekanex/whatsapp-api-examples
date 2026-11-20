package pulsechat

// Prueba contra los eventos comunes de fixtures/ (los mismos que usan los otros cuatro lenguajes):  go test ./...

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

var fx = filepath.Join("..", "fixtures")

func readJSON(t *testing.T, name string, v any) {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(fx, name))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, v); err != nil {
		t.Fatal(err)
	}
}

func readEvent(t *testing.T, name string) []byte {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(fx, "events", name+".json")) // bytes crudos, como llegan
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

type signatures struct {
	Secret     string            `json:"secret"`
	Signatures map[string]string `json:"signatures"`
}

func TestTodosLosEventos(t *testing.T) {
	var sig signatures
	var expected, replies map[string]string
	readJSON(t, "signatures.json", &sig)
	readJSON(t, "expected.json", &expected)
	readJSON(t, "replies.json", &replies)
	n := 0
	for name, summary := range expected {
		raw := readEvent(t, name)
		if !VerifySignature(raw, sig.Signatures[name], sig.Secret) {
			t.Errorf("%s: la firma debe verificar", name)
		}
		e, err := Parse(raw)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if got := Summarize(e); got != summary {
			t.Errorf("%s: resumen %q, se esperaba %q", name, got, summary)
		}
		if got := DescribeReply(ReplyFor(e)); got != replies[name] {
			t.Errorf("%s: respuesta %q, se esperaba %q", name, got, replies[name])
		}
		n++
	}
	if n != 18 || len(replies) != n {
		t.Errorf("eventos: %d, respuestas esperadas: %d", n, len(replies))
	}
}

func TestRechazos(t *testing.T) {
	var sig signatures
	readJSON(t, "signatures.json", &sig)
	raw := readEvent(t, "02-button")
	header := sig.Signatures["02-button"]
	if VerifySignature(append(append([]byte{}, raw...), ' '), header, sig.Secret) {
		t.Error("cuerpo alterado")
	}
	if VerifySignature(raw, header, "otro-secreto") {
		t.Error("secreto equivocado")
	}
	if VerifySignature(raw, "sha256=00", sig.Secret) {
		t.Error("firma mala")
	}
	if VerifySignature(raw, "", sig.Secret) {
		t.Error("sin firma")
	}
}

func TestReintentos(t *testing.T) {
	d := NewDeduper(2)
	if d.Seen("a") || !d.Seen("a") || d.Seen("b") {
		t.Error("un reintento se reconoce por su delivery_id")
	}
}

func TestRespondePorLaLineaDelEvento(t *testing.T) {
	e, err := Parse(readEvent(t, "01-text"))
	if err != nil {
		t.Fatal(err)
	}
	r := ReplyFor(e)
	if r == nil || r.InstanceID != "inst-uuid-1" || r.To != "000000000000" {
		t.Errorf("respuesta: %+v", r)
	}
}
