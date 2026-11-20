package com.hekanex.examples;

import com.fasterxml.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Enviar mensajes con la API de PulseChat (java.net.http, sin SDK).
 * <pre>API_KEY=nx_live_...  (o nx_test_... para el sandbox)   API_BASE (opcional)</pre>
 */
public final class Send {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private static final String BASE = System.getenv().getOrDefault("API_BASE", "https://api-pulsechat.hekanex.com/v1");

    private Send() {}

    /** {@code {"status":"queued","delivery_id":...}}: con el delivery_id unís este envío con message.sent y con el toque que responda. */
    static String post(String path, Map<String, Object> body) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(URI.create(BASE + path))
                .header("x-api-key", System.getenv().getOrDefault("API_KEY", ""))
                .header("content-type", "application/json")
                .timeout(Duration.ofSeconds(15))
                .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body)))
                .build();
        HttpResponse<String> res = HTTP.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() >= 300) throw new IllegalStateException(res.statusCode() + " " + res.body());
        return res.body();
    }

    public static String sendText(String instanceId, String to, String text) throws Exception {
        return post("/instances/" + instanceId + "/messages", Map.of("type", "text", "to", to, "text", text));
    }

    /** De 1 a 3 botones. El {@code id} de cada uno vuelve en {@code interactive.id} cuando la persona toca (solo Cloud API). */
    public static String sendButtons(String instanceId, String to, String text, List<Map<String, String>> buttons) throws Exception {
        return post("/instances/" + instanceId + "/messages", Map.of("type", "buttons", "to", to, "text", text, "buttons", buttons));
    }

    /** Cualquier tipo: {@code message} es el cuerpo sin {@code to} ({@code type}, {@code text}, {@code buttons}…). */
    public static String sendMessage(String instanceId, String to, Map<String, Object> message) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>(message);
        body.put("to", to);
        return post("/instances/" + instanceId + "/messages", body);
    }

    /** Lo mismo por el sandbox (clave nx_test_): tu teléfono tiene que haber enviado {@code join <código>}. */
    public static String sandbox(String to, Map<String, Object> message) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>(message);
        body.put("to", to);
        return post("/sandbox/messages", body);
    }

    public static String sandboxText(String to, String text) throws Exception {
        return sandbox(to, Map.of("type", "text", "text", text));
    }

    /** {@code java -cp ... com.hekanex.examples.Send 59170000000 "Hola" [instanceId]}: sin instanceId usa el sandbox. */
    public static void main(String[] args) throws Exception {
        if (args.length < 2) { System.err.println("uso: Send <teléfono> \"<texto>\" [instanceId]"); System.exit(1); }
        System.out.println(args.length > 2 ? sendText(args[2], args[0], args[1]) : sandboxText(args[0], args[1]));
    }
}
