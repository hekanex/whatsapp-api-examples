package com.hekanex.examples;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;

/**
 * Receptor de webhooks de PulseChat.
 * <pre>
 * WEBHOOK_SECRET=whsec_...   el secreto que te mostró el panel al crear el webhook
 * PORT=3000                  (opcional)
 * API_KEY / INSTANCE_ID      (opcionales) si los ponés, el ejemplo responde a lo que le escriben
 * </pre>
 */
public final class Receiver {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Webhook.Deduper DEDUPER = new Webhook.Deduper(5000);

    private Receiver() {}

    public static void main(String[] args) throws Exception {
        String secret = System.getenv().getOrDefault("WEBHOOK_SECRET", "");
        int port = Integer.parseInt(System.getenv().getOrDefault("PORT", "3000"));
        HttpServer server = HttpServer.create(new InetSocketAddress(port), 0);
        server.setExecutor(Executors.newFixedThreadPool(4));
        server.createContext("/webhook", ex -> {
            try (ex) {
                if (!"POST".equals(ex.getRequestMethod())) { ex.sendResponseHeaders(404, -1); return; }
                byte[] raw = ex.getRequestBody().readAllBytes(); // el cuerpo CRUDO: la firma es sobre estos bytes exactos
                if (!Webhook.verifySignature(raw, ex.getRequestHeaders().getFirst("X-PulseChat-Signature"), secret)) {
                    ex.sendResponseHeaders(401, -1); // nunca proceses un cuerpo que no verificó
                    return;
                }
                // Respondé 2xx enseguida: si tardás o fallás, la API reintenta (5 veces) y a los 20 fallos seguidos pausa el webhook.
                byte[] ok = "ok".getBytes(StandardCharsets.UTF_8);
                ex.sendResponseHeaders(200, ok.length);
                ex.getResponseBody().write(ok);

                JsonNode envelope = JSON.readTree(raw);
                if (DEDUPER.seen(envelope.path("delivery_id").asText())) return; // un reintento de algo ya procesado
                System.out.println(Webhook.summarize(envelope));
                react(envelope);
            } catch (Exception e) {
                System.err.println("error procesando el webhook: " + e.getMessage());
            }
        });
        server.start();
        System.out.println("Esperando webhooks en http://localhost:" + port + "/webhook");
    }

    /** Lo que hace tu negocio con cada evento. Acá, un ejemplo mínimo. */
    private static void react(JsonNode envelope) {
        String instanceId = System.getenv("INSTANCE_ID");
        if (instanceId == null || System.getenv("API_KEY") == null) return;
        String event = envelope.path("event").asText();
        JsonNode d = envelope.path("data");
        if (d.path("sample").asBoolean(false)) return; // una muestra de «Probar»: nunca se responde
        try {
            if (event.equals("message.received") && d.path("type").asText().equals("text")) {
                Send.sendButtons(instanceId, d.path("from").asText(), "Recibí: \"" + d.path("text").asText() + "\". ¿Querés avisos?",
                        List.of(Map.of("id", "sub_ok", "text", "Sí"), Map.of("id", "sub_no", "text", "No")));
            } else if (event.equals("message.received") && d.path("type").asText().equals("interactive")) {
                // El id es el que vos pusiste en el botón: no hace falta comparar por el texto.
                boolean yes = d.path("interactive").path("id").asText().equals("sub_ok");
                Send.sendText(instanceId, d.path("from").asText(), yes ? "¡Listo, te avisamos!" : "Está bien, no te molestamos.");
            } else if (event.equals("message.failed") && d.path("whatsapp_error").path("code").asInt() == 131047) {
                System.out.println("Pasaron más de 24 h desde que te escribió: para hablarle hace falta una plantilla aprobada.");
            }
        } catch (Exception e) {
            System.err.println("no pude responder: " + e.getMessage());
        }
    }
}
