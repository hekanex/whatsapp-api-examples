// La lógica pura del receptor: verificar la firma y entender cada evento. Sin servidor, para poder probarla.
const { createHmac, timingSafeEqual } = require('node:crypto');

/** ¿La firma corresponde al cuerpo CRUDO? Encabezado `X-PulseChat-Signature: sha256=<hex>`. Comparación en tiempo constante. */
function verifySignature(rawBody, header, secret) {
  if (!header || !secret) return false;
  const received = header.startsWith('sha256=') ? header.slice(7) : header;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(received), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Un resumen de una línea de lo que pasó: es lo que comparan las pruebas de los tres lenguajes. */
function summarize(envelope) {
  const { event, data = {} } = envelope;
  // Las entregas de ejemplo de «Probar» traen sample: true (y vienen de 000000000000): se reconocen y no se procesan.
  if (data.sample === true) return `sample:${data.type}`;
  switch (event) {
    case 'message.received':
      switch (data.type) {
        case 'text': return `text:${data.text}`;
        case 'interactive': return `tap:${data.interactive.kind}:${data.interactive.id}:ctx=${data.context ? data.context.message_id : 'none'}`;
        case 'image': case 'video': case 'audio': case 'document': case 'sticker':
          return `media:${data.type}:${(data.media && data.media.caption) || '-'}`;
        case 'location': return `location:${data.location.latitude},${data.location.longitude}`;
        case 'contacts': return `contacts:${data.contacts.length}`;
        case 'reaction': return `reaction:${data.reaction.emoji === '' ? 'removed' : data.reaction.emoji}`;
        case 'unsupported': return `unsupported:${data.unsupported.evolution_type}`;
        default: return `unknown-type:${data.type}`;
      }
    case 'message.sent': return `sent:to=${data.to}:delivery=${data.delivery_id}`;
    case 'message.delivered': case 'message.read': return `status:${event}:${data.delivery_id}`;
    case 'message.failed': return `failed:${data.whatsapp_error ? data.whatsapp_error.code : 'sin-codigo'}:${data.delivery_id}`;
    case 'instance.connected': case 'instance.disconnected': return `instance:${event.split('.')[1]}`;
    default: return `ignored:${event}`;
  }
}

/** Recuerda los `delivery_id` ya vistos: la API reintenta una entrega si no le respondés 2xx, y no hay que procesarla dos veces. */
function createDeduper(max = 5000) {
  const seen = new Set();
  return (id) => {
    if (seen.has(id)) return true;
    seen.add(id);
    if (seen.size > max) seen.delete(seen.values().next().value);
    return false;
  };
}

module.exports = { verifySignature, summarize, createDeduper };
