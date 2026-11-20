package com.hekanex.examples;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Iterator;

import static org.junit.jupiter.api.Assertions.*;

/** Prueba contra los eventos comunes de fixtures/ (los mismos que usan los otros cuatro lenguajes). */
class WebhookTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Path FX = Path.of("..", "fixtures");

    @Test
    void todosLosEventos() throws Exception {
        JsonNode sig = JSON.readTree(Files.readAllBytes(FX.resolve("signatures.json")));
        JsonNode expected = JSON.readTree(Files.readAllBytes(FX.resolve("expected.json")));
        JsonNode replies = JSON.readTree(Files.readAllBytes(FX.resolve("replies.json")));
        String secret = sig.path("secret").asText();
        int n = 0;
        for (Iterator<String> it = expected.fieldNames(); it.hasNext(); ) {
            String name = it.next();
            byte[] raw = Files.readAllBytes(FX.resolve("events").resolve(name + ".json")); // bytes crudos, como llegan
            assertTrue(Webhook.verifySignature(raw, sig.path("signatures").path(name).asText(), secret), name + ": la firma debe verificar");
            JsonNode envelope = JSON.readTree(raw);
            assertEquals(expected.path(name).asText(), Webhook.summarize(envelope), name);
            assertEquals(replies.path(name).asText(), Webhook.describeReply(Webhook.replyFor(envelope)), name + ": respuesta");
            n++;
        }
        assertEquals(18, n);
        assertEquals(n, replies.size());
    }

    @Test
    void respondePorLaLineaDelEvento() throws Exception {
        Webhook.Reply r = Webhook.replyFor(JSON.readTree(Files.readAllBytes(FX.resolve("events").resolve("01-text.json"))));
        assertEquals("inst-uuid-1", r.instanceId());
        assertEquals("000000000000", r.to());
    }

    @Test
    void rechazos() throws Exception {
        JsonNode sig = JSON.readTree(Files.readAllBytes(FX.resolve("signatures.json")));
        String secret = sig.path("secret").asText();
        String header = sig.path("signatures").path("02-button").asText();
        byte[] raw = Files.readAllBytes(FX.resolve("events").resolve("02-button.json"));
        byte[] alterado = (new String(raw) + " ").getBytes();
        assertFalse(Webhook.verifySignature(alterado, header, secret));
        assertFalse(Webhook.verifySignature(raw, header, "otro-secreto"));
        assertFalse(Webhook.verifySignature(raw, "sha256=00", secret));
        assertFalse(Webhook.verifySignature(raw, null, secret));
    }

    @Test
    void reintentos() {
        Webhook.Deduper d = new Webhook.Deduper(2);
        assertFalse(d.seen("a"));
        assertTrue(d.seen("a"));
        assertFalse(d.seen("b"));
    }
}
