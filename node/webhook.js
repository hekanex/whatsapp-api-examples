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

/** Un resumen de una línea de lo que pasó: es lo que comparan las pruebas de los cinco lenguajes. */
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

/**
 * Qué contesta este ejemplo a un evento, sin enviar nada (por eso se puede probar). `null` = no contesta.
 * Contesta por la misma vía por la que llegó el mensaje: la línea del evento (`instance_id`) o el sandbox.
 */
function replyFor(envelope) {
  const { event, data: d = {} } = envelope;
  if (event !== 'message.received' || d.sample === true) return null; // a una muestra de «Probar» nunca se le contesta
  const via = d.instance_id === 'sandbox' ? 'sandbox' : 'instance';
  const reply = (message) => ({ via, instanceId: d.instance_id, to: d.from, message });
  if (d.type === 'text') {
    return reply({ type: 'buttons', text: `Recibí: "${d.text}". ¿Querés avisos?`, buttons: [{ id: 'sub_ok', text: 'Sí' }, { id: 'sub_no', text: 'No' }] });
  }
  if (d.type === 'interactive') {
    // El `id` es el que vos pusiste en el botón o en la fila de la lista: no hace falta comparar por el texto.
    const { id, title } = d.interactive;
    const text = id === 'sub_ok' ? '¡Listo, te avisamos!' : id === 'sub_no' ? 'Está bien, no te molestamos.' : `Elegiste: ${title}`;
    return reply({ type: 'text', text });
  }
  return null;
}

/** La respuesta en una línea: es lo que comparan las pruebas de los cinco lenguajes. */
function describeReply(r) {
  if (!r) return 'none';
  const m = r.message;
  return `${r.via}:${m.type}:${m.type === 'buttons' ? m.buttons.map((b) => b.id).join(',') : m.text}`;
}

module.exports = { verifySignature, summarize, createDeduper, replyFor, describeReply };
