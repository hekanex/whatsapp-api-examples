// Prueba contra los eventos comunes de fixtures/: node test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { verifySignature, summarize, createDeduper } = require('./webhook');

const fx = path.join(__dirname, '..', 'fixtures');
const { secret, signatures } = JSON.parse(fs.readFileSync(path.join(fx, 'signatures.json'), 'utf8'));
const expected = JSON.parse(fs.readFileSync(path.join(fx, 'expected.json'), 'utf8'));

let n = 0;
for (const name of Object.keys(expected)) {
  const raw = fs.readFileSync(path.join(fx, 'events', `${name}.json`)); // bytes crudos, como llegan
  assert.equal(verifySignature(raw, signatures[name], secret), true, `${name}: la firma debe verificar`);
  assert.equal(summarize(JSON.parse(raw.toString('utf8'))), expected[name], `${name}: resumen`);
  n++;
}

// una firma alterada, un cuerpo alterado y un secreto equivocado se rechazan
const raw = fs.readFileSync(path.join(fx, 'events', '02-button.json'));
assert.equal(verifySignature(Buffer.concat([raw, Buffer.from(' ')]), signatures['02-button'], secret), false);
assert.equal(verifySignature(raw, signatures['02-button'], 'otro-secreto'), false);
assert.equal(verifySignature(raw, 'sha256=00', secret), false);
assert.equal(verifySignature(raw, undefined, secret), false);

// los reintentos se descartan
const seen = createDeduper(2);
assert.equal(seen('a'), false); assert.equal(seen('a'), true); assert.equal(seen('b'), false);

console.log(`node: ${n} eventos y los rechazos, todo bien`);
