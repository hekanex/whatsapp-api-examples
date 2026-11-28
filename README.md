# Ejemplos de la API de WhatsApp de PulseChat (Hekanex)

Cinco ejemplos mínimos y completos para **enviar** mensajes y **recibir** lo que te escriben con la API de developers de PulseChat, en **Node.js**, **Python**, **Java**, **Go** y **PHP**. Sin frameworks: cada ejemplo se lee de arriba abajo en unos minutos y se copia a tu proyecto.

Cada uno hace lo mismo:

1. **Enviar** texto, botones y lista.
2. **Recibir el webhook** y **verificar la firma** HMAC-SHA256 sobre el cuerpo crudo.
3. **Descartar los reintentos** (la API reenvía una entrega si no le respondés 2xx).
4. **Entender cada tipo de mensaje**: texto, toque de botón o lista (con su `id`), foto con leyenda, documento, ubicación, contacto, reacción y desconocidos.
5. **Manejar `message.failed`** con el código de Meta (por ejemplo `131047`: pasaron más de 24 h y hace falta una plantilla).

> Documentación de la API: https://api-pulsechat.hekanex.com/api/docs

## Probar en 5 minutos, sin número propio (sandbox)

#### Tu cuenta de developer, gratis y con enlace mágico

Para usar el número de pruebas (sandbox) de WhatsApp no hace falta una línea propia ni una tarjeta: te registrás como
developer con tu correo.

1. Entrá a https://pulsechat.hekanex.com/auth/login y tocá **Enviar enlace mágico**.
2. Escribí tu correo. Te llega un enlace que vale 15 minutos y sirve una sola vez; al abrirlo se crea tu cuenta de
   developer, sin contraseña.
3. En **Desarrolladores** creás tu clave de test (`nx_test_…`), ves tu código de unión y el número del sandbox, y
   configurás tu webhook.

Al registrarte aceptás los [términos para developers](https://hekanex.com/legal/terminos-developers).

1. Con tu cuenta de developer, pedí una clave de **test** (`nx_test_…`) y tu **código de unión** en el panel de PulseChat.
2. Desde tu teléfono, enviá `join <código>` al número del sandbox. La sesión dura 72 horas.
3. Creá un webhook en el panel apuntando a tu receptor (con [ngrok](https://ngrok.com): `ngrok http 3000`) y guardá el **secreto** que te muestra una sola vez.
4. Levantá el receptor de tu lenguaje (abajo) con `API_KEY=nx_test_…`: así también **contesta**, por el sandbox.
5. Escribile algo al número del sandbox: el receptor te responde con dos botones y, cuando tocás uno, te contesta según su `id`. Para probar todos los tipos de una vez: `API_KEY=nx_test_… node node/try-all.js 5917XXXXXXX`.

Con el sandbox podés enviar texto, botones, listas, enlaces y pedido de ubicación, y todo lo que escribas llega a tu webhook `v2` mientras tu sesión esté activa. Para medios, plantillas y Flows hace falta una instancia real (Cloud API).

## Node.js (18 o más)

```bash
cd node
WEBHOOK_SECRET=whsec_... API_KEY=nx_test_... LOG_FILE=prueba.jsonl node receiver.js  # el receptor, en :3000/webhook
API_KEY=nx_test_... node send.js 5917XXXXXXX "Hola"   # un texto por el sandbox
API_KEY=nx_test_... node try-all.js 5917XXXXXXX        # un mensaje de cada tipo (texto, botones, lista, enlace, ubicación)
node report.js prueba.jsonl                           # qué llegó y si cada toque quedó unido a su envío
npm test                                              # las pruebas (también levanta el receptor por HTTP)
```

## Python (3.10 o más)

```bash
cd python
WEBHOOK_SECRET=whsec_... python receiver.py
API_KEY=nx_test_... python send.py 5917XXXXXXX "Hola"
python test_webhook.py
```

## Java (17 o más, con Maven)

```bash
cd java
mvn test
mvn -q package -DskipTests
WEBHOOK_SECRET=whsec_... java -cp "target/classes:$(mvn -q dependency:build-classpath -Dmdep.outputFile=/dev/stdout)" com.hekanex.examples.Receiver
```

(En Windows el separador del classpath es `;`.)

## Go (1.22 o más)

```bash
cd go
go test ./...                                        # las pruebas
WEBHOOK_SECRET=whsec_... go run ./cmd/receiver       # el receptor, en :3000/webhook
API_KEY=nx_test_... go run ./cmd/send 5917XXXXXXX "Hola"
```

Solo la biblioteca estándar. La lógica está en el paquete `pulsechat` (`webhook.go` y `send.go`): importalo desde tu servicio o copiá los dos archivos.

## PHP (8.1 o más)

```bash
cd php
php test.php                                                   # las pruebas
WEBHOOK_SECRET=whsec_... php -S 0.0.0.0:3000 receiver.php      # el receptor, con el servidor de PHP
API_KEY=nx_test_... php send.php 5917XXXXXXX "Hola"
```

Sin PHP instalado, con Docker desde la raíz del repo: `docker run --rm -v "$PWD:/app" -w /app/php php:8.3-cli php test.php`. Sin Composer ni extensiones extra. En PHP cada pedido es un proceso nuevo: los `delivery_id` vistos se anotan en un archivo (en producción, tu base o Redis), y detrás de PHP-FPM el receptor corta la respuesta con `fastcgi_finish_request()` antes de procesar.

Para que el ejemplo **responda solo**, agregá `API_KEY` al receptor: contesta por la misma vía por la que llegó el mensaje (la línea del evento, `instance_id`, o el sandbox). A un texto le responde con dos botones; a un toque, según el `id` del botón o de la fila de la lista. La decisión está en una función pura (`replyFor`, `reply_for` o `ReplyFor`) que las pruebas comparan en los cinco lenguajes.

`LOG_FILE` (solo en Node) guarda cada entrega verificada, una por línea, y `report.js` la resume sin mostrar teléfonos. El archivo sí los trae: no lo subas a ningún repositorio (`*.jsonl` está en `.gitignore`).

## Lo que tenés que saber de los webhooks

- **Verificá la firma siempre.** `X-PulseChat-Signature: sha256=<hmac>`, calculada sobre los **bytes crudos** del cuerpo (no sobre el JSON vuelto a serializar). Comparala en tiempo constante.
- **Respondé 2xx enseguida** y procesá después. Si fallás, la API reintenta 5 veces con espera creciente, y tras 20 fallos seguidos **pausa tu webhook** (lo reactivás desde el panel).
- **Los reintentos repiten el `delivery_id`.** Guardalo para no procesar dos veces.
- **Las muestras de «Probar» traen `data.sample: true`** y vienen de `000000000000`, un número que no existe: los ejemplos las reconocen (`sample:<tipo>`) y nunca las responden. Hacé lo mismo en tu receptor.
- **Un webhook tiene una versión de contenido** (`payload_version`). Estos ejemplos usan **`v2`**: cada mensaje llega con su `type` real y su objeto (`interactive`, `media`, `location`, `contacts`, `reaction`). `v1`, el formato original, está congelado.

| `type` | Qué trae | Resumen que imprimen los ejemplos |
|---|---|---|
| `text` | `text` | `text:Hola` |
| `interactive` | `interactive: { kind, id, title }` y `context.message_id` | `tap:button_reply:sub_ok:ctx=wamid.…` |
| `image` `video` `audio` `document` `sticker` | `media: { mime_type, caption?, file_name? }` | `media:image:Mi pedido` |
| `location` | `location: { latitude, longitude, name? }` | `location:-17.78,-63.18` |
| `contacts` | `contacts: [{ name, vcard }]` | `contacts:1` |
| `reaction` | `reaction: { emoji, message_id }` | `reaction:👍` |
| `unsupported` | `unsupported: { evolution_type }` | `unsupported:pollCreationMessage` |

### Unir un toque con el mensaje que lo originó

El envío devuelve un `delivery_id`; `message.sent` trae ese `delivery_id` junto al `message_id` de WhatsApp; y el toque trae `context.message_id` con ese mismo `message_id`. No hace falta comparar por el texto del botón.

## Cómo se prueba que los cinco hacen lo mismo

`fixtures/` tiene 18 eventos de ejemplo **firmados** (cuerpos crudos, con datos inventados y el teléfono imposible `000000000000`), la firma de cada uno, el resumen esperado y la respuesta esperada (`replies.json`). Los cinco lenguajes los leen y deben coincidir, y el CI los corre en cada push. Para regenerarlos: `node fixtures/make-fixtures.js`.

## ¿Te trabaste o querés una mano?

Si algo no sale, tenés una duda sobre cómo conectar tu sistema, o querés contarnos qué estás armando, escribinos por [WhatsApp](https://wa.me/59161511930?text=Hola%20Hekanex%2C%20encontr%C3%A9%20los%20ejemplos%20en%20GitHub.%20Me%20interesa%3A%20) o abrí un *issue*. Con gusto lo pensamos juntos.

## Licencia

MIT. Usalo, copialo, cambialo.
