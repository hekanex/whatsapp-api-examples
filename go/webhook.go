// Package pulsechat es la lógica pura del receptor de webhooks de PulseChat: verificar la firma, entender cada evento y
// decidir qué contestar, sin servidor, para poder probarla. Los envíos están en send.go; el servidor, en cmd/receiver.
// Solo la biblioteca estándar.
package pulsechat

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
)

// VerifySignature dice si la firma corresponde al cuerpo CRUDO. Encabezado X-PulseChat-Signature: sha256=<hex>.
// Compara en tiempo constante.
func VerifySignature(rawBody []byte, header, secret string) bool {
	if header == "" || secret == "" {
		return false
	}
	received := strings.TrimPrefix(header, "sha256=")
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(rawBody)
	expected := hex.EncodeToString(mac.Sum(nil))
	return hmac.Equal([]byte(received), []byte(expected))
}

// Envelope es una entrega: {event, version, delivery_id, timestamp, data}. Data cambia según el evento: se lee como mapa.
type Envelope struct {
	Event      string         `json:"event"`
	Version    string         `json:"version"`
	DeliveryID string         `json:"delivery_id"`
	Timestamp  any            `json:"timestamp"`
	Data       map[string]any `json:"data"`
}

// Parse lee una entrega y conserva los números tal como vinieron (json.Number): una coordenada no cambia de forma.
func Parse(raw []byte) (Envelope, error) {
	var e Envelope
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	err := dec.Decode(&e)
	return e, err
}

func str(m map[string]any, k string) string {
	switch v := m[k].(type) {
	case string:
		return v
	case json.Number:
		return v.String()
	case bool:
		return fmt.Sprint(v)
	default:
		return ""
	}
}

func obj(m map[string]any, k string) map[string]any {
	o, _ := m[k].(map[string]any)
	return o
}

func isSample(d map[string]any) bool {
	b, _ := d["sample"].(bool)
	return b
}

// Summarize da un resumen de una línea de lo que pasó: es lo que comparan las pruebas de los cinco lenguajes.
func Summarize(e Envelope) string {
	d := e.Data
	// Las entregas de ejemplo de «Probar» traen sample: true (y vienen de 000000000000): se reconocen y no se procesan.
	if isSample(d) {
		return "sample:" + str(d, "type")
	}
	switch e.Event {
	case "message.received":
		t := str(d, "type")
		switch t {
		case "text":
			return "text:" + str(d, "text")
		case "interactive":
			i := obj(d, "interactive")
			ctx := "none"
			if c := obj(d, "context"); c != nil {
				ctx = str(c, "message_id")
			}
			return fmt.Sprintf("tap:%s:%s:ctx=%s", str(i, "kind"), str(i, "id"), ctx)
		case "image", "video", "audio", "document", "sticker":
			caption := str(obj(d, "media"), "caption")
			if caption == "" {
				caption = "-"
			}
			return fmt.Sprintf("media:%s:%s", t, caption)
		case "location":
			l := obj(d, "location")
			return fmt.Sprintf("location:%s,%s", str(l, "latitude"), str(l, "longitude"))
		case "contacts":
			cs, _ := d["contacts"].([]any)
			return fmt.Sprintf("contacts:%d", len(cs))
		case "reaction":
			emoji := str(obj(d, "reaction"), "emoji")
			if emoji == "" {
				emoji = "removed"
			}
			return "reaction:" + emoji
		case "unsupported":
			return "unsupported:" + str(obj(d, "unsupported"), "evolution_type")
		default:
			return "unknown-type:" + t
		}
	case "message.sent":
		return fmt.Sprintf("sent:to=%s:delivery=%s", str(d, "to"), str(d, "delivery_id"))
	case "message.delivered", "message.read":
		return fmt.Sprintf("status:%s:%s", e.Event, str(d, "delivery_id"))
	case "message.failed":
		code := "sin-codigo"
		if w := obj(d, "whatsapp_error"); w != nil {
			code = str(w, "code")
		}
		return fmt.Sprintf("failed:%s:%s", code, str(d, "delivery_id"))
	case "instance.connected", "instance.disconnected":
		return "instance:" + strings.TrimPrefix(e.Event, "instance.")
	default:
		return "ignored:" + e.Event
	}
}

// Reply es una respuesta del ejemplo: por dónde sale ("sandbox" o "instance"), por qué línea, a quién y qué mensaje
// (el cuerpo del envío sin "to").
type Reply struct {
	Via        string
	InstanceID string
	To         string
	Message    map[string]any
}

// ReplyFor dice qué contesta este ejemplo a un evento, sin enviar nada (por eso se puede probar). nil = no contesta.
// Contesta por la misma vía por la que llegó el mensaje: la línea del evento (instance_id) o el sandbox.
func ReplyFor(e Envelope) *Reply {
	d := e.Data
	if e.Event != "message.received" || isSample(d) {
		return nil // a una muestra de «Probar» nunca se le contesta
	}
	instanceID := str(d, "instance_id")
	via := "instance"
	if instanceID == "sandbox" {
		via = "sandbox"
	}
	reply := func(m map[string]any) *Reply {
		return &Reply{Via: via, InstanceID: instanceID, To: str(d, "from"), Message: m}
	}
	switch str(d, "type") {
	case "text":
		return reply(map[string]any{
			"type":    "buttons",
			"text":    "Recibí: \"" + str(d, "text") + "\". ¿Querés avisos?",
			"buttons": []map[string]string{{"id": "sub_ok", "text": "Sí"}, {"id": "sub_no", "text": "No"}},
		})
	case "interactive":
		// El id es el que vos pusiste en el botón o en la fila de la lista: no hace falta comparar por el texto.
		i := obj(d, "interactive")
		var text string
		switch str(i, "id") {
		case "sub_ok":
			text = "¡Listo, te avisamos!"
		case "sub_no":
			text = "Está bien, no te molestamos."
		default:
			text = "Elegiste: " + str(i, "title")
		}
		return reply(map[string]any{"type": "text", "text": text})
	}
	return nil
}

// DescribeReply da la respuesta en una línea: es lo que comparan las pruebas de los cinco lenguajes.
func DescribeReply(r *Reply) string {
	if r == nil {
		return "none"
	}
	t, _ := r.Message["type"].(string)
	detail, _ := r.Message["text"].(string)
	if bs, ok := r.Message["buttons"].([]map[string]string); ok && t == "buttons" {
		ids := make([]string, len(bs))
		for i, b := range bs {
			ids[i] = b["id"]
		}
		detail = strings.Join(ids, ",")
	}
	return r.Via + ":" + t + ":" + detail
}

// Deduper recuerda los delivery_id ya vistos: la API reintenta una entrega si no le respondés 2xx, y no hay que
// procesarla dos veces. Seguro para usar desde varias goroutines.
type Deduper struct {
	mu    sync.Mutex
	max   int
	seen  map[string]struct{}
	order []string
}

// NewDeduper recuerda hasta max ids (los más viejos se olvidan primero).
func NewDeduper(max int) *Deduper {
	return &Deduper{max: max, seen: map[string]struct{}{}}
}

// Seen devuelve true si el id ya se había visto; si no, lo anota.
func (d *Deduper) Seen(id string) bool {
	d.mu.Lock()
	defer d.mu.Unlock()
	if _, ok := d.seen[id]; ok {
		return true
	}
	d.seen[id] = struct{}{}
	d.order = append(d.order, id)
	if len(d.order) > d.max {
		delete(d.seen, d.order[0])
		d.order = d.order[1:]
	}
	return false
}
