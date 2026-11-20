// Genera los eventos de ejemplo (cuerpos CRUDOS, tal como los manda la API) y sus firmas. Todo con datos inventados, y el
// teléfono es 000000000000, que no puede existir: si alguien reenvía estos eventos a un receptor que contesta solo, no le escribe a nadie.
// Correr: node fixtures/make-fixtures.js   — los tres ejemplos se prueban contra estos mismos archivos.
const fs = require('fs');
const path = require('path');
const { createHmac } = require('crypto');

const SECRET = 'whsec_test_ejemplo';
const T = '2026-11-21T14:03:11Z';
const base = { instance_id: 'inst-uuid-1', from: '000000000000', from_user_id: null, push_name: 'Ana', timestamp: 1763733791, context: null };
const rec = (n, data) => ({ event: 'message.received', version: 'v2', delivery_id: `dlv-${n}`, timestamp: T, data: { ...base, message_id: `wamid.IN${n}`, text: null, ...data } });

const events = {
  '01-text': [rec('01', { type: 'text', text: 'Hola, ¿tienen cupos?' }), 'text:Hola, ¿tienen cupos?'],
  '02-button': [rec('02', { type: 'interactive', text: 'Sí, suscribime', context: { message_id: 'wamid.ENVIO1' }, interactive: { kind: 'button_reply', id: 'sub_ok', title: 'Sí, suscribime' } }), 'tap:button_reply:sub_ok:ctx=wamid.ENVIO1'],
  '03-list': [rec('03', { type: 'interactive', text: 'Chiquitos', context: { message_id: 'wamid.ENVIO2' }, interactive: { kind: 'list_reply', id: 'prov_chiquitos', title: 'Chiquitos', description: 'Santa Cruz' } }), 'tap:list_reply:prov_chiquitos:ctx=wamid.ENVIO2'],
  '04-image': [rec('04', { type: 'image', text: 'Mi pedido', media: { mime_type: 'image/jpeg', caption: 'Mi pedido' } }), 'media:image:Mi pedido'],
  '05-document': [rec('05', { type: 'document', media: { mime_type: 'application/pdf', file_name: 'cotizacion.pdf' } }), 'media:document:-'],
  '06-location': [rec('06', { type: 'location', location: { latitude: -17.7833, longitude: -63.1821, name: 'Plaza 24 de Septiembre' } }), 'location:-17.7833,-63.1821'],
  '07-contacts': [rec('07', { type: 'contacts', contacts: [{ name: 'Beto', vcard: 'BEGIN:VCARD' }] }), 'contacts:1'],
  '08-reaction': [rec('08', { type: 'reaction', reaction: { emoji: '👍', message_id: 'wamid.ENVIO1' } }), 'reaction:👍'],
  '09-reaction-removed': [rec('09', { type: 'reaction', reaction: { emoji: '', message_id: 'wamid.ENVIO1' } }), 'reaction:removed'],
  '10-unsupported': [rec('10', { type: 'unsupported', unsupported: { evolution_type: 'pollCreationMessage' } }), 'unsupported:pollCreationMessage'],
  '11-sent': [{ event: 'message.sent', version: 'v2', delivery_id: 'dlv-11', timestamp: T, data: { instance_id: 'inst-uuid-1', message_id: 'wamid.ENVIO1', to: '000000000000', to_user_id: null, timestamp: 1763733785, type: 'text', text: '¿Seguimos?', context: null, delivery_id: 'abcdef123456' } }, 'sent:to=000000000000:delivery=abcdef123456'],
  '12-delivered': [{ event: 'message.delivered', version: 'v2', delivery_id: 'dlv-12', timestamp: T, data: { instance_id: 'inst-uuid-1', message_id: 'wamid.ENVIO1', delivery_id: 'abcdef123456' } }, 'status:message.delivered:abcdef123456'],
  '13-failed': [{ event: 'message.failed', version: 'v2', delivery_id: 'dlv-13', timestamp: T, data: { instance_id: 'inst-uuid-1', message_id: 'wamid.ENVIO3', delivery_id: 'zzz999', whatsapp_error: { code: 131047, title: 'Re-engagement message' } } }, 'failed:131047:zzz999'],
  '14-disconnected': [{ event: 'instance.disconnected', version: 'v2', delivery_id: 'dlv-14', timestamp: T, data: { instance_id: 'inst-uuid-1', status: 'close' } }, 'instance:disconnected'],
  '15-sandbox-button': [rec('15', { instance_id: 'sandbox', sandbox: true, type: 'interactive', text: 'No', context: { message_id: 'wamid.SBX1' }, interactive: { kind: 'button_reply', id: 'sub_no', title: 'No' } }), 'tap:button_reply:sub_no:ctx=wamid.SBX1'],
  '17-sample': [rec('17', { sample: true, type: 'interactive', text: 'Sí, suscribime', context: { message_id: 'wamid.SAMPLE-ENVIO' }, interactive: { kind: 'button_reply', id: 'sub_ok', title: 'Sí, suscribime' } }), 'sample:interactive'],
  '16-unknown-event': [{ event: 'flow.completed', version: 'v2', delivery_id: 'dlv-16', timestamp: T, data: {} }, 'ignored:flow.completed'],
  '18-sandbox-text': [rec('18', { instance_id: 'sandbox', sandbox: true, type: 'text', text: 'Hola desde el sandbox' }), 'text:Hola desde el sandbox'],
};

// Qué contesta el ejemplo a cada evento (`replyFor` en los tres lenguajes): por dónde, de qué tipo y con qué ids o texto.
// Se contesta por la misma vía por la que llegó: la línea del evento (`instance_id`) o el sandbox. Al resto, nada.
const replies = {
  '01-text': 'instance:buttons:sub_ok,sub_no',
  '02-button': 'instance:text:¡Listo, te avisamos!',
  '03-list': 'instance:text:Elegiste: Chiquitos',
  '15-sandbox-button': 'sandbox:text:Está bien, no te molestamos.',
  '18-sandbox-text': 'sandbox:buttons:sub_ok,sub_no',
};

const dir = path.join(__dirname, 'events');
fs.mkdirSync(dir, { recursive: true });
const signatures = {}, expected = {}, expectedReplies = {};
for (const [name, [obj, summary]] of Object.entries(events)) {
  const raw = JSON.stringify(obj); // cuerpo crudo exacto: sin salto de línea final
  fs.writeFileSync(path.join(dir, `${name}.json`), raw, 'utf8');
  signatures[name] = 'sha256=' + createHmac('sha256', SECRET).update(raw, 'utf8').digest('hex');
  expected[name] = summary;
  expectedReplies[name] = replies[name] || 'none';
}
fs.writeFileSync(path.join(__dirname, 'signatures.json'), JSON.stringify({ secret: SECRET, signatures }, null, 2));
fs.writeFileSync(path.join(__dirname, 'expected.json'), JSON.stringify(expected, null, 2));
fs.writeFileSync(path.join(__dirname, 'replies.json'), JSON.stringify(expectedReplies, null, 2));
console.log(`${Object.keys(events).length} eventos generados`);
