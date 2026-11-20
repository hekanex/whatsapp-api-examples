// Prueba del receptor por HTTP: levanta receiver.js, le manda entregas firmadas (y una con la firma mala y un reintento)
// y revisa el registro y el reporte. Sin red externa ni API_KEY: no contesta a nadie.   node test-receiver.js
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const fx = path.join(__dirname, '..', 'fixtures');
const { secret, signatures } = JSON.parse(fs.readFileSync(path.join(fx, 'signatures.json'), 'utf8'));
const PORT = 3000 + Math.floor(Math.random() * 2000) + 1000;
const LOG = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pulsechat-')), 'prueba.jsonl');

async function main() {
  const env = { ...process.env, WEBHOOK_SECRET: secret, PORT: String(PORT), LOG_FILE: LOG };
  delete env.API_KEY; // nunca contesta en la prueba
  const child = spawn(process.execPath, [path.join(__dirname, 'receiver.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (c) => (out += c));
  child.stderr.on('data', (c) => (out += c));
  try {
    await waitFor(() => out.includes('Esperando webhooks'));
    const post = (name, signature = signatures[name]) =>
      fetch(`http://localhost:${PORT}/webhook`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-pulsechat-signature': signature },
        body: fs.readFileSync(path.join(fx, 'events', `${name}.json`)),
      }).then((r) => r.status);

    assert.equal(await post('11-sent'), 200);
    assert.equal(await post('02-button'), 200);
    assert.equal(await post('02-button'), 200, 'un reintento también se contesta 200'); // y se descarta
    assert.equal(await post('04-image'), 200);
    assert.equal(await post('17-sample'), 200);
    assert.equal(await post('03-list', 'sha256=00'), 401, 'firma mala');
    await waitFor(() => out.includes('reintento descartado'));

    const lines = fs.readFileSync(LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(lines.length, 5, 'solo se guarda lo que verificó');
    assert.deepEqual(lines.map((l) => l.retry), [false, false, true, false, false]);
    assert.match(out, /tap:button_reply:sub_ok:ctx=wamid\.ENVIO1/);

    const report = execFileSync(process.execPath, [path.join(__dirname, 'report.js'), LOG], { encoding: 'utf8' });
    assert.match(report, /reintentos descartados: 1, muestras de «Probar»: 1/);
    assert.match(report, /toques unidos a su envío: 1 de 1/);
    assert.match(report, /medios con leyenda: 1/);
    assert.doesNotMatch(report, /000000000000/, 'el reporte no muestra teléfonos');
    console.log('node: receptor por HTTP, registro y reporte, todo bien');
  } finally {
    child.kill();
    fs.rmSync(path.dirname(LOG), { recursive: true, force: true });
  }
}

function waitFor(cond, ms = 5000) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => (cond() ? resolve() : Date.now() - t0 > ms ? reject(new Error('timeout esperando al receptor')) : setTimeout(tick, 20));
    tick();
  });
}

main().catch((e) => { console.error(e); process.exit(1); });
