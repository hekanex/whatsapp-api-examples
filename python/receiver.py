"""Receptor de webhooks de PulseChat. Sin dependencias: python receiver.py

    WEBHOOK_SECRET=whsec_...   el secreto que te mostró el panel al crear el webhook
    PORT=3000                  (opcional)
    API_KEY=nx_live_/nx_test_  (opcional) si la ponés, el ejemplo contesta por la misma vía por la que llegó el mensaje:
                               la línea del evento o el sandbox
"""
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from send import sandbox, send_message
from webhook import Deduper, reply_for, summarize, verify_signature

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
            print(f"reintento descartado: {envelope.get('delivery_id')}", flush=True)
            return  # ya lo procesaste
        print(summarize(envelope), flush=True)
        threading.Thread(target=react, args=(envelope,), daemon=True).start()

    def log_message(self, *args):  # silencia el log por request
        pass


def react(envelope: dict) -> None:
    """Lo que hace tu negocio con cada evento. Acá, un ejemplo mínimo: la decisión está en `reply_for` (webhook.py)."""
    d = envelope.get("data") or {}
    if envelope.get("event") == "message.failed" and (d.get("whatsapp_error") or {}).get("code") == 131047:
        print("Pasaron más de 24 h desde que te escribió: para hablarle hace falta una plantilla aprobada.")
        return
    r = reply_for(envelope)
    if not r or not os.environ.get("API_KEY"):
        return
    try:
        if r["via"] == "sandbox":
            sent = sandbox({"to": r["to"], **r["message"]})
        else:
            sent = send_message(r["instance_id"], r["to"], r["message"])
        print(f"  → respondí {r['message']['type']} (delivery_id {sent.get('delivery_id')})", flush=True)
    except Exception as e:  # noqa: BLE001
        print("no pude responder:", e)


if __name__ == "__main__":
    print(f"Esperando webhooks en http://localhost:{PORT}/webhook")
    ThreadingHTTPServer(("", PORT), Handler).serve_forever()
