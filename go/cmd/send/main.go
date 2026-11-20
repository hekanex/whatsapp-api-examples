// Enviar un texto:  API_KEY=nx_test_... go run ./cmd/send 59170000000 "Hola" [instanceId]   (sin instanceId usa el sandbox)
package main

import (
	"fmt"
	"os"

	pulsechat "github.com/hekanex/whatsapp-api-examples/go"
)

func main() {
	if len(os.Args) < 3 {
		fmt.Fprintln(os.Stderr, `uso: go run ./cmd/send <teléfono> "<texto>" [instanceId]`)
		os.Exit(1)
	}
	to, text := os.Args[1], os.Args[2]
	var res map[string]any
	var err error
	if len(os.Args) > 3 {
		res, err = pulsechat.SendText(os.Args[3], to, text)
	} else {
		res, err = pulsechat.Sandbox(to, map[string]any{"type": "text", "text": text})
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println(res)
}
