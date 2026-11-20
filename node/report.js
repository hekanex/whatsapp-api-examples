// Revisa lo que guardó el receptor (LOG_FILE) y dice si la integración quedó completa. Sin teléfonos ni textos en la salida.
//   node report.js prueba.jsonl
const fs = require('node:fs');

const file = process.argv[2];
if (!file) { console.error('uso: node report.js <archivo.jsonl>'); process.exit(1); }
const rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const fresh = rows.filter((r) => !r.retry).map((r) => r.envelope);
const real = fresh.filter((e) => !(e.data && e.data.sample === true));

const count = (list, key) => list.reduce((acc, x) => ((acc[key(x)] = (acc[key(x)] || 0) + 1), acc), {});
const received = real.filter((e) => e.event === 'message.received');
const kind = (e) => (e.data.type === 'interactive' ? `interactive/${e.data.interactive.kind}` : e.data.type);

console.log(`entregas: ${rows.length} (reintentos descartados: ${rows.length - fresh.length}, muestras de «Probar»: ${fresh.length - real.length})`);
console.log('eventos:', count(real, (e) => e.event));
console.log('mensajes recibidos por tipo:', count(received, kind));

// Cada toque debería apuntar (context.message_id) a un envío tuyo. message.sent trae message_id y delivery_id; también
// message.delivered y message.read, así que sirven para unirlo si message.sent no llegó.
const sentById = new Map();
for (const e of real) {
  if (!['message.sent', 'message.delivered', 'message.read'].includes(e.event) || !e.data.message_id) continue;
  const prev = sentById.get(e.data.message_id);
  if (!prev || (prev.event !== 'message.sent' && e.event === 'message.sent')) sentById.set(e.data.message_id, { event: e.event, delivery_id: e.data.delivery_id });
}
const taps = received.filter((e) => e.data.type === 'interactive');
let closed = 0;
for (const t of taps) {
  const ctx = t.data.context && t.data.context.message_id;
  const sent = ctx && sentById.get(ctx);
  if (sent) closed++;
  const link = sent ? `envío con delivery_id ${sent.delivery_id ?? '-'} (por ${sent.event})` : ctx ? 'un envío que no avisó nada' : 'sin context';
  console.log(`  toque ${t.data.interactive.kind} id=${t.data.interactive.id} → ${link}`);
}
const sentEvents = real.filter((e) => e.event === 'message.sent').length;
if (!sentEvents && taps.length) console.log('  ojo: no llegó ningún message.sent');
console.log(`toques unidos a su envío: ${closed} de ${taps.length}`);

const media = received.filter((e) => e.data.media && e.data.media.caption);
console.log(`medios con leyenda: ${media.length} · con push_name: ${received.filter((e) => e.data.push_name).length} de ${received.length}`);
const failed = real.filter((e) => e.event === 'message.failed');
if (failed.length) console.log('fallas:', count(failed, (e) => (e.data.whatsapp_error ? e.data.whatsapp_error.code : 'sin-codigo')));
