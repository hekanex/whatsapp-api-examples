package com.hekanex.examples;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;

/**
 * Receptor de webhooks de PulseChat.
 * <pre>
 * WEBHOOK_SECRET=whsec_...   el secreto que te mostró el panel al crear el webhook
 * PORT=3000                  (opcional)
 * API_KEY=nx_live_/nx_test_  (opcional) si la ponés, el ejemplo contesta por la misma vía por la que llegó el mensaje:
 *                            la línea del evento o el sandbox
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
            JsonNode envelope;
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

                envelope = JSON.readTree(raw);
                if (DEDUPER.seen(envelope.path("delivery_id").asText())) { // un reintento de algo ya procesado
                    System.out.println("reintento descartado: " + envelope.path("delivery_id").asText());
                    return;
                }
                System.out.println(Webhook.summarize(envelope));
            } catch (Exception e) {
                System.err.println("error procesando el webhook: " + e.getMessage());
                return;
            }
            react(envelope); // la respuesta HTTP ya salió: lo que tarda va después
        });
        server.start();
        System.out.println("Esperando webhooks en http://localhost:" + port + "/webhook");
    }

    /** Lo que hace tu negocio con cada evento. Acá, un ejemplo mínimo: la decisión está en {@code Webhook.replyFor}. */
    private static void react(JsonNode envelope) {
        JsonNode d = envelope.path("data");
        if (envelope.path("event").asText().equals("message.failed") && d.path("whatsapp_error").path("code").asInt() == 131047) {
            System.out.println("Pasaron más de 24 h desde que te escribió: para hablarle hace falta una plantilla aprobada.");
            return;
        }
        Webhook.Reply r = Webhook.replyFor(envelope);
        if (r == null || System.getenv("API_KEY") == null) return;
        try {
            String sent = r.via().equals("sandbox")
                    ? Send.sandbox(r.to(), r.message())
                    : Send.sendMessage(r.instanceId(), r.to(), r.message());
            System.out.println("  → respondí " + r.message().get("type") + " " + sent);
        } catch (Exception e) {
            System.err.println("no pude responder: " + e.getMessage());
        }
    }
}
