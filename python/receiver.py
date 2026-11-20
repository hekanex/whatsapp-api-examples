"""Receptor de webhooks de PulseChat. Sin dependencias: python receiver.py

    WEBHOOK_SECRET=whsec_...   el secreto que te mostró el panel al crear el webhook
    PORT=3000                  (opcional)
    API_KEY / INSTANCE_ID      (opcionales) si los ponés, el ejemplo responde a lo que le escriben
"""
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from send import send_buttons, send_text
from webhook import Deduper, summarize, verify_signature

SECRET = os.environ.get("WEBHOOK_SECRET", "")
PORT = int(os.environ.get("PORT", "3000"))
deduper = Deduper()


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/webhook":
            self.send_response(404); self.end_headers(); return
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))  # el cuerpo CRUDO: la firma es sobre estos bytes
        if not verify_signature(raw, self.headers.get("X-PulseChat-Signature"), SECRET):
            self.send_response(401); self.end_headers(); self.wfile.write("firma inválida".encode()); return  # nunca proceses lo que no verificó
        # Respondé 2xx enseguida: si tardás o fallás, la API reintenta (5 veces) y a los 20 fallos seguidos pausa el webhook.
        self.send_response(200); self.end_headers(); self.wfile.write(b"ok")
        envelope = json.loads(raw)
        if deduper.seen(envelope.get("delivery_id", "")):
            return  # un reintento de algo que ya procesaste
        print(summarize(envelope), flush=True)
        threading.Thread(target=react, args=(envelope,), daemon=True).start()

    def log_message(self, *args):  # silencia el log por request
        pass


def react(envelope: dict) -> None:
    """Lo que hace tu negocio con cada evento. Acá, un ejemplo mínimo."""
    instance_id, d = os.environ.get("INSTANCE_ID"), envelope.get("data", {})
    if not instance_id or not os.environ.get("API_KEY"):
        return
    if d.get("sample") is True:  # una muestra de «Probar»: nunca se responde
        return
    try:
        if envelope["event"] == "message.received" and d["type"] == "text":
            send_buttons(instance_id, d["from"], f'Recibí: "{d["text"]}". ¿Querés avisos?', [{"id": "sub_ok", "text": "Sí"}, {"id": "sub_no", "text": "No"}])
        elif envelope["event"] == "message.received" and d["type"] == "interactive":
            # El `id` es el que vos pusiste en el botón: no hace falta comparar por el texto.
            send_text(instance_id, d["from"], "¡Listo, te avisamos!" if d["interactive"]["id"] == "sub_ok" else "Está bien, no te molestamos.")
        elif envelope["event"] == "message.failed" and (d.get("whatsapp_error") or {}).get("code") == 131047:
            print("Pasaron más de 24 h desde que te escribió: para hablarle hace falta una plantilla aprobada.")
    except Exception as e:  # noqa: BLE001
        print("no pude responder:", e)


if __name__ == "__main__":
    print(f"Esperando webhooks en http://localhost:{PORT}/webhook")
    ThreadingHTTPServer(("", PORT), Handler).serve_forever()
