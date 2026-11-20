"""La lógica pura del receptor: verificar la firma y entender cada evento. Sin servidor, para poder probarla."""
import hashlib
import hmac
from collections import OrderedDict


def verify_signature(raw_body: bytes, header: str | None, secret: str) -> bool:
    """¿La firma corresponde al cuerpo CRUDO? Encabezado `X-PulseChat-Signature: sha256=<hex>`. Tiempo constante."""
    if not header or not secret:
        return False
    received = header[7:] if header.startswith("sha256=") else header
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(received.encode(), expected.encode())


def summarize(envelope: dict) -> str:
    """Un resumen de una línea de lo que pasó: es lo que comparan las pruebas de los cinco lenguajes."""
    event, data = envelope.get("event"), envelope.get("data") or {}
    # Las entregas de ejemplo de «Probar» traen sample: true (y vienen de 000000000000): se reconocen y no se procesan.
    if data.get("sample") is True:
        return f"sample:{data.get('type')}"
    if event == "message.received":
        t = data.get("type")
        if t == "text":
            return f"text:{data['text']}"
        if t == "interactive":
            i, ctx = data["interactive"], data.get("context")
            return f"tap:{i['kind']}:{i['id']}:ctx={ctx['message_id'] if ctx else 'none'}"
        if t in ("image", "video", "audio", "document", "sticker"):
            return f"media:{t}:{(data.get('media') or {}).get('caption') or '-'}"
        if t == "location":
            loc = data["location"]
            return f"location:{loc['latitude']},{loc['longitude']}"
        if t == "contacts":
            return f"contacts:{len(data['contacts'])}"
        if t == "reaction":
            return f"reaction:{'removed' if data['reaction']['emoji'] == '' else data['reaction']['emoji']}"
        if t == "unsupported":
            return f"unsupported:{data['unsupported']['evolution_type']}"
        return f"unknown-type:{t}"
    if event == "message.sent":
        return f"sent:to={data['to']}:delivery={data['delivery_id']}"
    if event in ("message.delivered", "message.read"):
        return f"status:{event}:{data['delivery_id']}"
    if event == "message.failed":
        err = data.get("whatsapp_error")
        return f"failed:{err['code'] if err else 'sin-codigo'}:{data['delivery_id']}"
    if event in ("instance.connected", "instance.disconnected"):
        return f"instance:{event.split('.')[1]}"
    return f"ignored:{event}"


def reply_for(envelope: dict) -> dict | None:
    """Qué contesta este ejemplo a un evento, sin enviar nada (por eso se puede probar). None = no contesta.

    Contesta por la misma vía por la que llegó el mensaje: la línea del evento (`instance_id`) o el sandbox.
    """
    d = envelope.get("data") or {}
    if envelope.get("event") != "message.received" or d.get("sample") is True:
        return None  # a una muestra de «Probar» nunca se le contesta
    via = "sandbox" if d.get("instance_id") == "sandbox" else "instance"

    def reply(message: dict) -> dict:
        return {"via": via, "instance_id": d.get("instance_id"), "to": d.get("from"), "message": message}

    if d.get("type") == "text":
        return reply({"type": "buttons", "text": f'Recibí: "{d["text"]}". ¿Querés avisos?',
                      "buttons": [{"id": "sub_ok", "text": "Sí"}, {"id": "sub_no", "text": "No"}]})
    if d.get("type") == "interactive":
        # El `id` es el que vos pusiste en el botón o en la fila de la lista: no hace falta comparar por el texto.
        i = d["interactive"]
        text = {"sub_ok": "¡Listo, te avisamos!", "sub_no": "Está bien, no te molestamos."}.get(i["id"], f"Elegiste: {i.get('title')}")
        return reply({"type": "text", "text": text})
    return None


def describe_reply(r: dict | None) -> str:
    """La respuesta en una línea: es lo que comparan las pruebas de los cinco lenguajes."""
    if not r:
        return "none"
    m = r["message"]
    detail = ",".join(b["id"] for b in m["buttons"]) if m["type"] == "buttons" else m["text"]
    return f"{r['via']}:{m['type']}:{detail}"


class Deduper:
    """Recuerda los `delivery_id` ya vistos: la API reintenta una entrega si no le respondés 2xx."""

    def __init__(self, maximum: int = 5000):
        self._seen: "OrderedDict[str, None]" = OrderedDict()
        self._max = maximum

    def seen(self, delivery_id: str) -> bool:
        if delivery_id in self._seen:
            return True
        self._seen[delivery_id] = None
        if len(self._seen) > self._max:
            self._seen.popitem(last=False)
        return False
