// Enviar mensajes con la API de PulseChat. Sin dependencias (usa fetch de Node 18+).
//   API_KEY=nx_live_...  (o nx_test_... para el sandbox)   API_BASE (opcional)
const BASE = process.env.API_BASE || 'https://api-pulsechat.hekanex.com/v1';

async function post(path, body, idempotencyKey) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'x-api-key': process.env.API_KEY || '', 'content-type': 'application/json', ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}) },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(json)}`);
  return json; // { status: 'queued', delivery_id } — con delivery_id unís este envío con message.sent y con el toque que responda
}

const sendText = (instanceId, to, text) => post(`/instances/${instanceId}/messages`, { type: 'text', to, text });

/** De 1 a 3 botones. El `id` de cada uno vuelve en `interactive.id` cuando la persona toca (solo Cloud API). */
const sendButtons = (instanceId, to, text, buttons) => post(`/instances/${instanceId}/messages`, { type: 'buttons', to, text, buttons });

const sendList = (instanceId, to, text, sections, button_text = 'Ver opciones') =>
  post(`/instances/${instanceId}/messages`, { type: 'list', to, text, button_text, sections });

/** Cualquier tipo: `message` es el cuerpo sin `to` (`{ type: 'cta_url', text, url, cta_text }`, `{ type: 'location_request', text }`…). */
const sendMessage = (instanceId, to, message) => post(`/instances/${instanceId}/messages`, { to, ...message });

/** Lo mismo por el sandbox (clave nx_test_): tu teléfono tiene que haber enviado `join <código>` al número del sandbox. */
const sandbox = (body) => post('/sandbox/messages', body);

module.exports = { sendText, sendButtons, sendList, sendMessage, sandbox };

if (require.main === module) {
  // node send.js 59170000000 "Hola" [instanceId]   — sin instanceId usa el sandbox
  const [to, text, instanceId] = process.argv.slice(2);
  if (!to || !text) { console.error('uso: node send.js <teléfono> "<texto>" [instanceId]'); process.exit(1); }
  (instanceId ? sendText(instanceId, to, text) : sandbox({ to, text })).then((r) => console.log(r), (e) => { console.error(e.message); process.exit(1); });
}
