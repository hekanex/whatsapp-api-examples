package pulsechat

// Enviar mensajes con la API de PulseChat (net/http, sin SDK).
//   API_KEY=nx_live_...  (o nx_test_... para el sandbox)   API_BASE (opcional)

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"time"
)

var httpClient = &http.Client{Timeout: 15 * time.Second}

func apiBase() string {
	if b := os.Getenv("API_BASE"); b != "" {
		return b
	}
	return "https://api-pulsechat.hekanex.com/v1"
}

// Post manda un cuerpo a la API y devuelve su respuesta, por ejemplo {"status":"queued","delivery_id":...}: con el
// delivery_id unís este envío con message.sent y con el toque que lo responda.
func Post(path string, body map[string]any) (map[string]any, error) {
	buf, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequest(http.MethodPost, apiBase()+path, bytes.NewReader(buf))
	if err != nil {
		return nil, err
	}
	req.Header.Set("x-api-key", os.Getenv("API_KEY"))
	req.Header.Set("content-type", "application/json")
	res, err := httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode >= 300 {
		return nil, fmt.Errorf("%d %s", res.StatusCode, raw)
	}
	out := map[string]any{}
	_ = json.Unmarshal(raw, &out)
	return out, nil
}

// SendText manda un texto por una línea tuya.
func SendText(instanceID, to, text string) (map[string]any, error) {
	return Post("/instances/"+instanceID+"/messages", map[string]any{"type": "text", "to": to, "text": text})
}

// SendButtons manda de 1 a 3 botones. El id de cada uno vuelve en interactive.id cuando la persona toca (solo Cloud API).
func SendButtons(instanceID, to, text string, buttons []map[string]string) (map[string]any, error) {
	return Post("/instances/"+instanceID+"/messages", map[string]any{"type": "buttons", "to": to, "text": text, "buttons": buttons})
}

// SendMessage manda cualquier tipo: message es el cuerpo sin "to" ({"type": "cta_url", "text", "url", "cta_text"}, …).
func SendMessage(instanceID, to string, message map[string]any) (map[string]any, error) {
	return Post("/instances/"+instanceID+"/messages", withTo(to, message))
}

// Sandbox manda lo mismo por el sandbox (clave nx_test_): tu teléfono tiene que haber enviado `join <código>`.
func Sandbox(to string, message map[string]any) (map[string]any, error) {
	return Post("/sandbox/messages", withTo(to, message))
}

func withTo(to string, message map[string]any) map[string]any {
	body := map[string]any{"to": to}
	for k, v := range message {
		body[k] = v
	}
	return body
}
