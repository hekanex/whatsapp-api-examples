<?php
// Prueba contra los eventos comunes de fixtures/ (los mismos que usan los otros cuatro lenguajes):  php test.php
// Sin PHP instalado, con Docker desde la raíz del repo:
//   docker run --rm -v "$PWD:/app" -w /app/php php:8.3-cli php test.php
declare(strict_types=1);

require __DIR__ . '/webhook.php';

$fx = __DIR__ . '/../fixtures';
$read = fn (string $f) => json_decode((string) file_get_contents("{$fx}/{$f}"), true, 512, JSON_THROW_ON_ERROR);
$sig = $read('signatures.json');
$expected = $read('expected.json');
$replies = $read('replies.json');

$fallas = 0;
$check = function (bool $ok, string $msg) use (&$fallas): void {
    if (!$ok) {
        $fallas++;
        fwrite(STDERR, "FALLA: {$msg}\n");
    }
};

$n = 0;
foreach ($expected as $name => $summary) {
    $raw = (string) file_get_contents("{$fx}/events/{$name}.json"); // bytes crudos, como llegan
    $check(verify_signature($raw, $sig['signatures'][$name], $sig['secret']), "{$name}: la firma debe verificar");
    $envelope = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    $got = summarize($envelope);
    $check($got === $summary, "{$name}: resumen «{$got}», se esperaba «{$summary}»");
    $reply = describe_reply(reply_for($envelope));
    $check($reply === $replies[$name], "{$name}: respuesta «{$reply}», se esperaba «{$replies[$name]}»");
    $n++;
}
$check($n === 18 && count($replies) === $n, "eventos: {$n}, respuestas esperadas: " . count($replies));

// una firma alterada, un cuerpo alterado y un secreto equivocado se rechazan
$raw = (string) file_get_contents("{$fx}/events/02-button.json");
$header = $sig['signatures']['02-button'];
$check(!verify_signature($raw . ' ', $header, $sig['secret']), 'cuerpo alterado');
$check(!verify_signature($raw, $header, 'otro-secreto'), 'secreto equivocado');
$check(!verify_signature($raw, 'sha256=00', $sig['secret']), 'firma mala');
$check(!verify_signature($raw, null, $sig['secret']), 'sin firma');

// los reintentos se descartan
$file = tempnam(sys_get_temp_dir(), 'pulsechat-dedupe-');
$d = new Deduper($file, 2);
$check(!$d->seen('a') && $d->seen('a') && !$d->seen('b'), 'un reintento se reconoce por su delivery_id');
unlink($file);

// la respuesta sale por la línea del evento y al teléfono que escribió
$r = reply_for(json_decode((string) file_get_contents("{$fx}/events/01-text.json"), true));
$check(($r['instance_id'] ?? null) === 'inst-uuid-1' && ($r['to'] ?? null) === '000000000000', 'línea y destinatario de la respuesta');

if ($fallas > 0) {
    fwrite(STDERR, "php: {$fallas} fallas\n");
    exit(1);
}
echo "php: {$n} eventos, sus respuestas y los rechazos, todo bien\n";
