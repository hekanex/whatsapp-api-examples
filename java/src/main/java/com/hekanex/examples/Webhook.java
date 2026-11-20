package com.hekanex.examples;

import com.fasterxml.jackson.databind.JsonNode;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.Set;

/** La lógica pura del receptor: verificar la firma y entender cada evento. Sin servidor, para poder probarla. */
public final class Webhook {
    private Webhook() {}

    /** ¿La firma corresponde al cuerpo CRUDO? Encabezado {@code X-PulseChat-Signature: sha256=<hex>}. Comparación en tiempo constante. */
    public static boolean verifySignature(byte[] rawBody, String header, String secret) {
        if (header == null || header.isEmpty() || secret == null || secret.isEmpty()) return false;
        String received = header.startsWith("sha256=") ? header.substring(7) : header;
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String expected = HexFormat.of().formatHex(mac.doFinal(rawBody));
            return MessageDigest.isEqual(received.getBytes(StandardCharsets.UTF_8), expected.getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            return false;
        }
    }

    private static String text(JsonNode n, String field, String fallback) {
        JsonNode v = n.path(field);
        return v.isMissingNode() || v.isNull() ? fallback : v.asText();
    }

    /** Un resumen de una línea de lo que pasó: es lo que comparan las pruebas de los tres lenguajes. */
    public static String summarize(JsonNode envelope) {
        String event = envelope.path("event").asText();
        JsonNode d = envelope.path("data");
        // Las entregas de ejemplo de «Probar» traen sample: true (y vienen de 000000000000): se reconocen y no se procesan.
        if (d.path("sample").asBoolean(false)) return "sample:" + d.path("type").asText();
        switch (event) {
            case "message.received": {
                String type = d.path("type").asText();
                switch (type) {
                    case "text": return "text:" + d.path("text").asText();
                    case "interactive": {
                        JsonNode i = d.path("interactive");
                        String ctx = d.path("context").isNull() || d.path("context").isMissingNode() ? "none" : d.path("context").path("message_id").asText();
                        return "tap:" + i.path("kind").asText() + ":" + i.path("id").asText() + ":ctx=" + ctx;
                    }
                    case "image": case "video": case "audio": case "document": case "sticker":
                        return "media:" + type + ":" + text(d.path("media"), "caption", "-");
                    case "location": {
                        JsonNode l = d.path("location");
                        return "location:" + l.path("latitude").asText() + "," + l.path("longitude").asText();
                    }
                    case "contacts": return "contacts:" + d.path("contacts").size();
                    case "reaction": {
                        String emoji = d.path("reaction").path("emoji").asText();
                        return "reaction:" + (emoji.isEmpty() ? "removed" : emoji);
                    }
                    case "unsupported": return "unsupported:" + d.path("unsupported").path("evolution_type").asText();
                    default: return "unknown-type:" + type;
                }
            }
            case "message.sent": return "sent:to=" + d.path("to").asText() + ":delivery=" + d.path("delivery_id").asText();
            case "message.delivered": case "message.read": return "status:" + event + ":" + d.path("delivery_id").asText();
            case "message.failed": {
                JsonNode err = d.path("whatsapp_error");
                return "failed:" + (err.isMissingNode() || err.isNull() ? "sin-codigo" : err.path("code").asText()) + ":" + d.path("delivery_id").asText();
            }
            case "instance.connected": case "instance.disconnected": return "instance:" + event.split("\\.")[1];
            default: return "ignored:" + event;
        }
    }

    /** Recuerda los {@code delivery_id} ya vistos: la API reintenta una entrega si no le respondés 2xx. */
    public static final class Deduper {
        private final Set<String> seen = Collections.synchronizedSet(new LinkedHashSet<>());
        private final int max;

        public Deduper(int max) { this.max = max; }

        public boolean seen(String id) {
            if (!seen.add(id)) return true;
            synchronized (seen) {
                if (seen.size() > max) seen.remove(seen.iterator().next());
            }
            return false;
        }
    }
}
