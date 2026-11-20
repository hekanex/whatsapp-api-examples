<?php
// Enviar mensajes con la API de PulseChat. Sin dependencias (los streams de PHP).
//   API_KEY=nx_live_...  (o nx_test_... para el sandbox)   API_BASE (opcional)
//   php send.php 59170000000 "Hola" [instanceId]      # sin instanceId usa el sandbox
declare(strict_types=1);

/** Devuelve la respuesta de la API, por ejemplo ['status' => 'queued', 'delivery_id' => …]: con el delivery_id unís el envío con message.sent y con el toque que lo responda. */
function api_post(string $path, array $body): array
{
    $base = getenv('API_BASE') ?: 'https://api-pulsechat.hekanex.com/v1';
    $context = stream_context_create(['http' => [
        'method' => 'POST',
        'header' => 'x-api-key: ' . (getenv('API_KEY') ?: '') . "\r\ncontent-type: application/json\r\n",
        'content' => json_encode($body, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
        'timeout' => 15,
        'ignore_errors' => true, // para leer el cuerpo también en un 4xx o 5xx
    ]]);
    $raw = @file_get_contents($base . $path, false, $context);
    $headers = function_exists('http_get_last_response_headers') ? (http_get_last_response_headers() ?? []) : ($http_response_header ?? []);
    $status = preg_match('#^HTTP/\S+\s+(\d{3})#', $headers[0] ?? '', $m) ? (int) $m[1] : 0;
    if ($raw === false || $status < 200 || $status >= 300) {
        throw new RuntimeException("{$status} " . ($raw === false ? 'sin respuesta' : $raw));
    }
    return json_decode($raw, true) ?? [];
}

function send_text(string $instanceId, string $to, string $text): array
{
    return api_post("/instances/{$instanceId}/messages", ['type' => 'text', 'to' => $to, 'text' => $text]);
}

/** De 1 a 3 botones. El `id` de cada uno vuelve en `interactive.id` cuando la persona toca (solo Cloud API). */
function send_buttons(string $instanceId, string $to, string $text, array $buttons): array
{
    return api_post("/instances/{$instanceId}/messages", ['type' => 'buttons', 'to' => $to, 'text' => $text, 'buttons' => $buttons]);
}

/** Cualquier tipo: `$message` es el cuerpo sin `to` (['type' => 'cta_url', 'text' => …, 'url' => …, 'cta_text' => …], …). */
function send_message(string $instanceId, string $to, array $message): array
{
    return api_post("/instances/{$instanceId}/messages", ['to' => $to] + $message);
}

/** Lo mismo por el sandbox (clave nx_test_): tu teléfono tiene que haber enviado `join <código>`. */
function sandbox(string $to, array $message): array
{
    return api_post('/sandbox/messages', ['to' => $to] + $message);
}

if (PHP_SAPI === 'cli' && realpath($argv[0] ?? '') === __FILE__) {
    if ($argc < 3) {
        fwrite(STDERR, "uso: php send.php <teléfono> \"<texto>\" [instanceId]\n");
        exit(1);
    }
    [, $to, $text] = $argv;
    $res = isset($argv[3]) ? send_text($argv[3], $to, $text) : sandbox($to, ['type' => 'text', 'text' => $text]);
    echo json_encode($res, JSON_UNESCAPED_UNICODE), "\n";
}
