// Manda un mensaje de cada tipo, para probar tu integración de punta a punta:
//   API_KEY=nx_test_... node try-all.js <teléfono>                 por el sandbox (tu teléfono hizo `join <código>`)
//   API_KEY=nx_live_... node try-all.js <teléfono> <instanceId>    por una línea tuya
// Después tocá los botones, elegí de la lista y mandá tu ubicación: con el receptor corriendo (LOG_FILE=prueba.jsonl)
// `node report.js prueba.jsonl` te dice qué llegó y si cada toque quedó unido a su envío.
const { sendMessage, sandbox } = require('./send');

const MESSAGES = [
  { type: 'text', text: 'Prueba 1 de 6: un texto.' },
  { type: 'buttons', text: 'Prueba 2 de 6: ¿querés avisos?', buttons: [{ id: 'sub_ok', text: 'Sí' }, { id: 'sub_no', text: 'No' }] },
  {
    type: 'list', text: 'Prueba 3 de 6: elegí una provincia.', button_text: 'Ver provincias',
    sections: [{ title: 'Santa Cruz', rows: [{ id: 'prov_chiquitos', title: 'Chiquitos' }, { id: 'prov_velasco', title: 'José Miguel de Velasco' }] }],
  },
  { type: 'cta_url', text: 'Prueba 4 de 6: un botón con enlace.', url: 'https://api-pulsechat.hekanex.com/api/docs', cta_text: 'Ver la API' },
  { type: 'location_request', text: 'Prueba 5 de 6: mandame tu ubicación.' },
  { type: 'location', latitude: -17.7833, longitude: -63.1821, name: 'Plaza 24 de Septiembre', address: 'Santa Cruz de la Sierra' },
];

async function main() {
  const [to, instanceId] = process.argv.slice(2);
  if (!to) { console.error('uso: node try-all.js <teléfono> [instanceId]   (sin instanceId usa el sandbox)'); process.exit(1); }
  for (const m of MESSAGES) {
    const r = instanceId ? await sendMessage(instanceId, to, m) : await sandbox({ to, ...m });
    console.log(`${m.type.padEnd(17)} ${r.status}  delivery_id=${r.delivery_id ?? '-'}`);
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
