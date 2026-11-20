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
    """Un resumen de una línea de lo que pasó: es lo que comparan las pruebas de los tres lenguajes."""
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
