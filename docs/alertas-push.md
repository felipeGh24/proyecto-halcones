# Alertas de despacho en el celular del patrullero

## Cómo funciona hoy (sin servidor)

- **App instalable (PWA):** el patrullero abre la dirección de Halcones en el celular y la instala.
  - **Android (Chrome):** botón «Instalar Halcones», o menú ⋮ › Instalar app.
  - **iPhone (Safari):** Compartir › Agregar a inicio. En iPhone las notificaciones solo funcionan con la app instalada (iOS 16.4 o superior).
  - Queda con el ícono del halcón, a pantalla completa y abre en «Mi turno».
- **Alerta a pantalla completa:**
  - Cuando la Central despacha, la app suena con un tono tipo sirena y vibra cada 4 segundos hasta que el patrullero responde (máximo 2 minutos).
  - Muestra la clave, la dirección, la distancia, un mapa pequeño y botones para Waze y Google Maps.
  - Respuestas: «Entendido · voy en camino» (confirma y pasa a «en camino») o «Solo entendido».
- **Notificación del sistema:** si la app está abierta pero en segundo plano (otra app en pantalla, pantalla bloqueada), el despacho llega además como notificación fija, con los botones «Entendido» y «Cómo llegar».
- **Probar:** en «Mi turno» › «Probar alerta» se manda una alerta de prueba a los 5 segundos.

## Lo que falta para que llegue con la app CERRADA

Hace falta el servidor (Supabase). Todo está preparado en el repositorio, pero **no se crea ni se despliega nada sin autorización**.

1. Crear el proyecto de Supabase y aplicar las migraciones `supabase/migrations/0001…0005`.
2. Generar las claves VAPID (una vez):
   `npx web-push generate-vapid-keys`
3. Guardar los secretos de la función. **Nunca** van en el repositorio ni en `.env`:
   `supabase secrets set VAPID_PUBLICA=… VAPID_PRIVADA=… VAPID_CONTACTO=mailto:seguridad@conchali.cl ALERTA_SECRETO=<texto largo al azar>`
4. Desplegar la función: `supabase functions deploy enviar-alerta --no-verify-jwt`.
   La función valida su propia cabecera secreta.
5. En el panel de Supabase, en Database › Webhooks, crear el webhook:
   - tabla `procedimiento_unidades`;
   - evento INSERT;
   - función `enviar-alerta`;
   - cabecera `x-alerta-secreto` con el valor de `ALERTA_SECRETO`.
6. En la app, poner **solo la clave pública** en `VITE_VAPID_PUBLIC_KEY`.

Desde ese momento, cada celular con permiso queda suscrito al iniciar turno. Cada despacho llega como notificación con prioridad alta aunque la app esté cerrada, y las suscripciones vencidas se borran solas.

## Límites del camino web (por qué existe la etapa «app nativa»)

- La notificación suena con el tono del sistema y **respeta el modo silencio y «No molestar»**. No puede sonar como alarma con el celular en silencio.
- En iPhone el sonido personalizado y la «alerta crítica» (que suena en silencio) solo existen en apps nativas, y Apple debe aprobar el permiso.
- Si en la marcha blanca esto resulta insuficiente, el paso siguiente es empaquetar esta misma app como app nativa (Capacitor) para Play Store y App Store:
  - un canal de alarma en Android;
  - la alerta crítica en iPhone, si Apple la aprueba.
  - Costos: Google cobra US$25 una sola vez; Apple, US$99 al año.
