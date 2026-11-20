// Receptor de webhooks de PulseChat. Sin dependencias: node receiver.js
//   WEBHOOK_SECRET=whsec_...   el secreto que te mostró el panel al crear el webhook
//   PORT=3000                  (opcional)
//   API_KEY / INSTANCE_ID      (opcionales) si los ponés, el ejemplo responde a lo que le escriben
const http = require('node:http');
const { verifySignature, summarize, createDeduper } = require('./webhook');
const { sendText, sendButtons } = require('./send');

const SECRET = process.env.WEBHOOK_SECRET || '';
const PORT = Number(process.env.PORT) || 3000;
const alreadySeen = createDeduper();

http.createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/webhook') { res.writeHead(404).end(); return; }
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const raw = Buffer.concat(chunks); // el cuerpo CRUDO: la firma se calcula sobre estos bytes exactos
    if (!verifySignature(raw, req.headers['x-pulsechat-signature'], SECRET)) {
      res.writeHead(401).end('firma inválida'); // nunca proceses un cuerpo que no verificó
      return;
    }
    // Respondé 2xx enseguida: si tardás o fallás, la API reintenta (5 veces) y a los 20 fallos seguidos pausa el webhook.
    res.writeHead(200).end('ok');

    const envelope = JSON.parse(raw.toString('utf8'));
    if (alreadySeen(envelope.delivery_id)) return; // un reintento de algo que ya procesaste
    console.log(summarize(envelope));
    react(envelope).catch((e) => console.error('no pude responder:', e.message));
  });
}).listen(PORT, () => console.log(`Esperando webhooks en http://localhost:${PORT}/webhook`));

/** Lo que hace tu negocio con cada evento. Acá, un ejemplo mínimo. */
async function react(envelope) {
  const { INSTANCE_ID, API_KEY } = process.env;
  if (!INSTANCE_ID || !API_KEY) return;
  const d = envelope.data;
  if (d.sample === true) return; // una muestra de «Probar»: nunca se responde
  if (envelope.event === 'message.received' && d.type === 'text') {
    await sendButtons(INSTANCE_ID, d.from, `Recibí: "${d.text}". ¿Querés avisos?`, [{ id: 'sub_ok', text: 'Sí' }, { id: 'sub_no', text: 'No' }]);
  } else if (envelope.event === 'message.received' && d.type === 'interactive') {
    // El `id` es el que vos pusiste en el botón: no hace falta comparar por el texto.
    await sendText(INSTANCE_ID, d.from, d.interactive.id === 'sub_ok' ? '¡Listo, te avisamos!' : 'Está bien, no te molestamos.');
  } else if (envelope.event === 'message.failed' && d.whatsapp_error && d.whatsapp_error.code === 131047) {
    console.warn('Pasaron más de 24 h desde que te escribió: para hablarle hace falta una plantilla aprobada.');
  }
}
