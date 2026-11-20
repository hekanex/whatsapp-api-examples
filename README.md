# Ejemplos de la API de WhatsApp de PulseChat (Hekanex)

Tres ejemplos mínimos y completos para **enviar** mensajes y **recibir** lo que te escriben con la API de developers de PulseChat, en **Node.js**, **Python** y **Java**. Sin frameworks: cada ejemplo se lee de arriba abajo en unos minutos y se copia a tu proyecto.

Cada uno hace lo mismo:

1. **Enviar** texto, botones y lista.
2. **Recibir el webhook** y **verificar la firma** HMAC-SHA256 sobre el cuerpo crudo.
3. **Descartar los reintentos** (la API reenvía una entrega si no le respondés 2xx).
4. **Entender cada tipo de mensaje**: texto, toque de botón o lista (con su `id`), foto con leyenda, documento, ubicación, contacto, reacción y desconocidos.
5. **Manejar `message.failed`** con el código de Meta (por ejemplo `131047`: pasaron más de 24 h y hace falta una plantilla).

> Documentación de la API: https://api-pulsechat.hekanex.com/api/docs

## Probar en 5 minutos, sin número propio (sandbox)

1. Pedí una clave de **test** (`nx_test_…`) y tu **código de unión** en el panel de developers de PulseChat.
2. Desde tu teléfono, enviá `join <código>` al número del sandbox. La sesión dura 72 horas.
3. Creá un webhook en el panel apuntando a tu receptor (con [ngrok](https://ngrok.com): `ngrok http 3000`) y guardá el **secreto** que te muestra una sola vez.
4. Levantá el receptor de tu lenguaje (abajo).
5. Mandate un mensaje: `API_KEY=nx_test_… node node/send.js 5917XXXXXXX "Hola"`. Contestá o tocá un botón desde el teléfono y mirá cómo llega a tu receptor.

Con el sandbox podés enviar texto, botones, listas, enlaces y pedido de ubicación, y todo lo que escribas llega a tu webhook `v2` mientras tu sesión esté activa. Para medios, plantillas y Flows hace falta una instancia real (Cloud API).

## Node.js (18 o más)

```bash
cd node
WEBHOOK_SECRET=whsec_... node receiver.js          # el receptor, en :3000/webhook
API_KEY=nx_test_... node send.js 5917XXXXXXX "Hola" # enviar por el sandbox
node test.js                                        # las pruebas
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

Para que el ejemplo **responda solo**, agregá `API_KEY` e `INSTANCE_ID` al receptor: contesta con botones a un texto, y a un toque con un mensaje según el `id` del botón.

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

## Cómo se prueba que los tres hacen lo mismo

`fixtures/` tiene 17 eventos de ejemplo **firmados** (cuerpos crudos, con datos inventados y el teléfono imposible `000000000000`), la firma de cada uno y el resumen esperado. Los tres lenguajes los leen y deben coincidir byte a byte. Para regenerarlos: `node fixtures/make-fixtures.js`.

## Licencia

MIT. Usalo, copialo, cambialo.
