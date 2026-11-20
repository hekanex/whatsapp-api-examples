"""Enviar mensajes con la API de PulseChat. Sin dependencias (urllib).

    API_KEY=nx_live_...  (o nx_test_... para el sandbox)   API_BASE (opcional)
    python send.py 59170000000 "Hola" [instanceId]      # sin instanceId usa el sandbox
"""
import json
import os
import sys
import urllib.error
import urllib.request

BASE = os.environ.get("API_BASE", "https://api-pulsechat.hekanex.com/v1")


def post(path: str, body: dict, idempotency_key: str | None = None) -> dict:
    headers = {"x-api-key": os.environ.get("API_KEY", ""), "content-type": "application/json"}
    if idempotency_key:
        headers["idempotency-key"] = idempotency_key
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=15) as res:
            return json.loads(res.read() or b"{}")  # {"status": "queued", "delivery_id": ...}
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{e.code} {e.read().decode()}") from None


def send_text(instance_id: str, to: str, text: str) -> dict:
    return post(f"/instances/{instance_id}/messages", {"type": "text", "to": to, "text": text})


def send_buttons(instance_id: str, to: str, text: str, buttons: list[dict]) -> dict:
    """De 1 a 3 botones. El `id` de cada uno vuelve en `interactive.id` cuando la persona toca (solo Cloud API)."""
    return post(f"/instances/{instance_id}/messages", {"type": "buttons", "to": to, "text": text, "buttons": buttons})


def send_list(instance_id: str, to: str, text: str, sections: list[dict], button_text: str = "Ver opciones") -> dict:
    return post(f"/instances/{instance_id}/messages", {"type": "list", "to": to, "text": text, "button_text": button_text, "sections": sections})


def send_message(instance_id: str, to: str, message: dict) -> dict:
    """Cualquier tipo: `message` es el cuerpo sin `to` ({"type": "cta_url", "text", "url", "cta_text"}, …)."""
    return post(f"/instances/{instance_id}/messages", {"to": to, **message})


def sandbox(body: dict) -> dict:
    """Lo mismo por el sandbox (clave nx_test_): tu teléfono tiene que haber enviado `join <código>`."""
    return post("/sandbox/messages", body)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit('uso: python send.py <teléfono> "<texto>" [instanceId]')
    to, text = sys.argv[1], sys.argv[2]
    print(send_text(sys.argv[3], to, text) if len(sys.argv) > 3 else sandbox({"to": to, "text": text}))
