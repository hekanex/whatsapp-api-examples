<?php
// Receptor de webhooks de PulseChat con el servidor de PHP:  WEBHOOK_SECRET=whsec_... php -S 0.0.0.0:3000 receiver.php
//   API_KEY=nx_live_/nx_test_  (opcional) si la ponés, el ejemplo contesta por la misma vía por la que llegó el mensaje:
//                              la línea del evento o el sandbox
// En producción, detrás de PHP-FPM: respond_now() usa fastcgi_finish_request(), y lo que tarda conviene pasarlo a una cola.
declare(strict_types=1);

require __DIR__ . '/webhook.php';
require __DIR__ . '/send.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST' || parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) !== '/webhook') {
    http_response_code(404);
    return;
}

$raw = file_get_contents('php://input'); // el cuerpo CRUDO: la firma se calcula sobre estos bytes exactos
if (!verify_signature($raw, $_SERVER['HTTP_X_PULSECHAT_SIGNATURE'] ?? null, getenv('WEBHOOK_SECRET') ?: '')) {
    log_line('firma inválida: descartado');
    http_response_code(401);
    echo 'firma inválida'; // nunca proceses un cuerpo que no verificó
    return;
}

// Respondé 2xx enseguida: si tardás o fallás, la API reintenta (5 veces) y a los 20 fallos seguidos pausa el webhook.
respond_now('ok');

$envelope = json_decode($raw, true);
$deliveryId = (string) ($envelope['delivery_id'] ?? '');
if ((new Deduper(sys_get_temp_dir() . '/pulsechat-delivery-ids.txt'))->seen($deliveryId)) {
    log_line("reintento descartado: {$deliveryId}"); // ya lo procesaste
    return;
}
log_line(summarize($envelope));
react($envelope);

/** Lo que hace tu negocio con cada evento. Acá, un ejemplo mínimo: la decisión está en reply_for (webhook.php). */
function react(array $envelope): void
{
    $d = $envelope['data'] ?? [];
    if (($envelope['event'] ?? '') === 'message.failed' && (($d['whatsapp_error']['code'] ?? null) == 131047)) {
        log_line('Pasaron más de 24 h desde que te escribió: para hablarle hace falta una plantilla aprobada.');
        return;
    }
    $r = reply_for($envelope);
    if ($r === null || !getenv('API_KEY')) {
        return;
    }
    try {
        $sent = $r['via'] === 'sandbox' ? sandbox($r['to'], $r['message']) : send_message($r['instance_id'], $r['to'], $r['message']);
        log_line("  → respondí {$r['message']['type']} (delivery_id " . ($sent['delivery_id'] ?? '-') . ')');
    } catch (Throwable $e) {
        log_line('no pude responder: ' . $e->getMessage());
    }
}

/** Manda el 200 y corta la conexión; el script sigue trabajando después. */
function respond_now(string $body): void
{
    ignore_user_abort(true);
    http_response_code(200);
    header('Content-Length: ' . strlen($body));
    header('Connection: close');
    echo $body;
    if (function_exists('fastcgi_finish_request')) {
        fastcgi_finish_request();
        return;
    }
    while (ob_get_level() > 0) {
        ob_end_flush();
    }
    flush();
}

function log_line(string $line): void
{
    file_put_contents('php://stderr', $line . "\n");
}
