// Receptor de webhooks de PulseChat. Sin dependencias:  WEBHOOK_SECRET=whsec_... go run ./cmd/receiver
//
//	PORT=3000                  (opcional)
//	API_KEY=nx_live_/nx_test_  (opcional) si la ponés, el ejemplo contesta por la misma vía por la que llegó el mensaje:
//	                           la línea del evento o el sandbox
package main

import (
	"fmt"
	"io"
	"log"
	"net/http"
	"os"

	pulsechat "github.com/hekanex/whatsapp-api-examples/go"
)

func main() {
	secret := os.Getenv("WEBHOOK_SECRET")
	port := os.Getenv("PORT")
	if port == "" {
		port = "3000"
	}
	seen := pulsechat.NewDeduper(5000)

	http.HandleFunc("/webhook", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.NotFound(w, r)
			return
		}
		raw, err := io.ReadAll(r.Body) // el cuerpo CRUDO: la firma se calcula sobre estos bytes exactos
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if !pulsechat.VerifySignature(raw, r.Header.Get("X-PulseChat-Signature"), secret) {
			http.Error(w, "firma inválida", http.StatusUnauthorized) // nunca proceses un cuerpo que no verificó
			return
		}
		// Respondé 2xx enseguida: si tardás o fallás, la API reintenta (5 veces) y a los 20 fallos seguidos pausa el webhook.
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))

		e, err := pulsechat.Parse(raw)
		if err != nil {
			log.Println("cuerpo inválido:", err)
			return
		}
		if seen.Seen(e.DeliveryID) {
			log.Println("reintento descartado:", e.DeliveryID) // ya lo procesaste
			return
		}
		fmt.Println(pulsechat.Summarize(e))
		go react(e) // lo que tarda va aparte: la respuesta HTTP sale al terminar el handler
	})

	log.Printf("Esperando webhooks en http://localhost:%s/webhook", port)
	log.Fatal(http.ListenAndServe(":"+port, nil))
}

// react es lo que hace tu negocio con cada evento. Acá, un ejemplo mínimo: la decisión está en pulsechat.ReplyFor.
func react(e pulsechat.Envelope) {
	if e.Event == "message.failed" {
		if w, ok := e.Data["whatsapp_error"].(map[string]any); ok && fmt.Sprint(w["code"]) == "131047" {
			log.Println("Pasaron más de 24 h desde que te escribió: para hablarle hace falta una plantilla aprobada.")
		}
		return
	}
	r := pulsechat.ReplyFor(e)
	if r == nil || os.Getenv("API_KEY") == "" {
		return
	}
	var res map[string]any
	var err error
	if r.Via == "sandbox" {
		res, err = pulsechat.Sandbox(r.To, r.Message)
	} else {
		res, err = pulsechat.SendMessage(r.InstanceID, r.To, r.Message)
	}
	if err != nil {
		log.Println("no pude responder:", err)
		return
	}
	fmt.Printf("  → respondí %v (delivery_id %v)\n", r.Message["type"], res["delivery_id"])
}
