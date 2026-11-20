<?php
// La lógica pura del receptor: verificar la firma, entender cada evento y decidir qué contestar. Sin servidor, para poder
// probarla. Sin dependencias (PHP 8.1 o más).
declare(strict_types=1);

/** ¿La firma corresponde al cuerpo CRUDO? Encabezado `X-PulseChat-Signature: sha256=<hex>`. Comparación en tiempo constante. */
function verify_signature(string $rawBody, ?string $header, string $secret): bool
{
    if ($header === null || $header === '' || $secret === '') {
        return false;
    }
    $received = str_starts_with($header, 'sha256=') ? substr($header, 7) : $header;
    return hash_equals(hash_hmac('sha256', $rawBody, $secret), $received);
}

/** Un resumen de una línea de lo que pasó: es lo que comparan las pruebas de los cinco lenguajes. */
function summarize(array $envelope): string
{
    $event = $envelope['event'] ?? '';
    $d = $envelope['data'] ?? [];
    // Las entregas de ejemplo de «Probar» traen sample: true (y vienen de 000000000000): se reconocen y no se procesan.
    if (($d['sample'] ?? null) === true) {
        return 'sample:' . ($d['type'] ?? '');
    }
    switch ($event) {
        case 'message.received':
            $type = $d['type'] ?? '';
            switch ($type) {
                case 'text':
                    return 'text:' . $d['text'];
                case 'interactive':
                    $i = $d['interactive'];
                    $ctx = $d['context']['message_id'] ?? 'none';
                    return "tap:{$i['kind']}:{$i['id']}:ctx={$ctx}";
                case 'image':
                case 'video':
                case 'audio':
                case 'document':
                case 'sticker':
                    $caption = $d['media']['caption'] ?? '';
                    return "media:{$type}:" . ($caption === '' ? '-' : $caption);
                case 'location':
                    return 'location:' . $d['location']['latitude'] . ',' . $d['location']['longitude'];
                case 'contacts':
                    return 'contacts:' . count($d['contacts']);
                case 'reaction':
                    $emoji = $d['reaction']['emoji'];
                    return 'reaction:' . ($emoji === '' ? 'removed' : $emoji);
                case 'unsupported':
                    return 'unsupported:' . $d['unsupported']['evolution_type'];
                default:
                    return 'unknown-type:' . $type;
            }
        case 'message.sent':
            return "sent:to={$d['to']}:delivery={$d['delivery_id']}";
        case 'message.delivered':
        case 'message.read':
            return "status:{$event}:{$d['delivery_id']}";
        case 'message.failed':
            $code = isset($d['whatsapp_error']) ? (string) $d['whatsapp_error']['code'] : 'sin-codigo';
            return "failed:{$code}:{$d['delivery_id']}";
        case 'instance.connected':
        case 'instance.disconnected':
            return 'instance:' . explode('.', $event)[1];
        default:
            return 'ignored:' . $event;
    }
}

/**
 * Qué contesta este ejemplo a un evento, sin enviar nada (por eso se puede probar). null = no contesta.
 * Contesta por la misma vía por la que llegó el mensaje: la línea del evento (`instance_id`) o el sandbox.
 */
function reply_for(array $envelope): ?array
{
    $d = $envelope['data'] ?? [];
    if (($envelope['event'] ?? '') !== 'message.received' || ($d['sample'] ?? null) === true) {
        return null; // a una muestra de «Probar» nunca se le contesta
    }
    $reply = fn (array $message): array => [
        'via' => ($d['instance_id'] ?? '') === 'sandbox' ? 'sandbox' : 'instance',
        'instance_id' => $d['instance_id'] ?? null,
        'to' => $d['from'] ?? null,
        'message' => $message,
    ];
    switch ($d['type'] ?? '') {
        case 'text':
            return $reply([
                'type' => 'buttons',
                'text' => 'Recibí: "' . $d['text'] . '". ¿Querés avisos?',
                'buttons' => [['id' => 'sub_ok', 'text' => 'Sí'], ['id' => 'sub_no', 'text' => 'No']],
            ]);
        case 'interactive':
            // El `id` es el que vos pusiste en el botón o en la fila de la lista: no hace falta comparar por el texto.
            $i = $d['interactive'];
            $text = match ($i['id']) {
                'sub_ok' => '¡Listo, te avisamos!',
                'sub_no' => 'Está bien, no te molestamos.',
                default => 'Elegiste: ' . ($i['title'] ?? ''),
            };
            return $reply(['type' => 'text', 'text' => $text]);
        default:
            return null;
    }
}

/** La respuesta en una línea: es lo que comparan las pruebas de los cinco lenguajes. */
function describe_reply(?array $r): string
{
    if ($r === null) {
        return 'none';
    }
    $m = $r['message'];
    $detail = $m['type'] === 'buttons' ? implode(',', array_column($m['buttons'], 'id')) : $m['text'];
    return "{$r['via']}:{$m['type']}:{$detail}";
}

/**
 * Recuerda los `delivery_id` ya vistos: la API reintenta una entrega si no le respondés 2xx. En PHP cada pedido es un
 * proceso nuevo, así que se anotan en un archivo con bloqueo; en producción usá tu base de datos o Redis.
 */
final class Deduper
{
    public function __construct(private string $file, private int $max = 5000)
    {
    }

    public function seen(string $id): bool
    {
        $h = fopen($this->file, 'c+');
        flock($h, LOCK_EX);
        $ids = array_values(array_filter(explode("\n", (string) stream_get_contents($h)), fn ($s) => $s !== ''));
        $seen = in_array($id, $ids, true);
        if (!$seen) {
            $ids[] = $id;
            $ids = array_slice($ids, -$this->max);
            ftruncate($h, 0);
            rewind($h);
            fwrite($h, implode("\n", $ids));
        }
        flock($h, LOCK_UN);
        fclose($h);
        return $seen;
    }
}
