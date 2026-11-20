// Receptor de webhooks de PulseChat. Sin dependencias: node receiver.js
//   WEBHOOK_SECRET=whsec_...   el secreto que te mostró el panel al crear el webhook
//   PORT=3000                  (opcional)
//   API_KEY=nx_live_/nx_test_  (opcional) si la ponés, el ejemplo contesta por la misma vía por la que llegó el mensaje:
//                              la línea del evento o el sandbox
//   LOG_FILE=prueba.jsonl      (opcional) guarda cada entrega verificada, una por línea, para revisarla con report.js.
//                              Trae teléfonos y textos: no lo subas a ningún repositorio.
const fs = require('node:fs');
const http = require('node:http');
const { verifySignature, summarize, createDeduper, replyFor } = require('./webhook');
const { sendMessage, sandbox } = require('./send');

const SECRET = process.env.WEBHOOK_SECRET || '';
const PORT = Number(process.env.PORT) || 3000;
const LOG_FILE = process.env.LOG_FILE || '';
const alreadySeen = createDeduper();

http.createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/webhook') { res.writeHead(404).end(); return; }
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const raw = Buffer.concat(chunks); // el cuerpo CRUDO: la firma se calcula sobre estos bytes exactos
    if (!verifySignature(raw, req.headers['x-pulsechat-signature'], SECRET)) {
      console.warn('firma inválida: descartado');
      res.writeHead(401).end('firma inválida'); // nunca proceses un cuerpo que no verificó
      return;
    }
    // Respondé 2xx enseguida: si tardás o fallás, la API reintenta (5 veces) y a los 20 fallos seguidos pausa el webhook.
    res.writeHead(200).end('ok');

    const envelope = JSON.parse(raw.toString('utf8'));
    const retry = alreadySeen(envelope.delivery_id);
    if (LOG_FILE) fs.appendFileSync(LOG_FILE, JSON.stringify({ at: new Date().toISOString(), retry, envelope }) + '\n');
    if (retry) { console.log(`reintento descartado: ${envelope.delivery_id}`); return; } // ya lo procesaste
    console.log(summarize(envelope));
    react(envelope).catch((e) => console.error('no pude responder:', e.message));
  });
}).listen(PORT, () => console.log(`Esperando webhooks en http://localhost:${PORT}/webhook`));

/** Lo que hace tu negocio con cada evento. Acá, un ejemplo mínimo: la decisión está en `replyFor` (webhook.js). */
async function react(envelope) {
  const d = envelope.data || {};
  if (envelope.event === 'message.failed' && d.whatsapp_error && d.whatsapp_error.code === 131047) {
    console.warn('Pasaron más de 24 h desde que te escribió: para hablarle hace falta una plantilla aprobada.');
    return;
  }
  const r = replyFor(envelope);
  if (!r || !process.env.API_KEY) return;
  const sent = r.via === 'sandbox' ? await sandbox({ to: r.to, ...r.message }) : await sendMessage(r.instanceId, r.to, r.message);
  console.log(`  → respondí ${r.message.type} (delivery_id ${sent.delivery_id})`);
}
