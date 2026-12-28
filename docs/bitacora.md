# Bitácora de trabajo

Cada sesión agrega una entrada arriba: fecha, sistema, qué se hizo, qué quedó pendiente y qué se propone.

---

## 2026-11-26 (5) · Punto fijo y a pie, cierre de turno y pruebas automáticas

**Hecho**

- Inicio de turno con tres modalidades:
  - En móvil: igual que antes.
  - Punto fijo: en un recinto (GAMA ya ubicado) o en una unidad vecinal.
  - A pie: en un sector.
- El personal sin móvil aparece en la Central (Móviles y patrulleros), en el tablero, en el mapa en vivo (marca «PF» o «A pie») y en el indicador de móviles libres.
- Cierre de turno desde el celular:
  - Kilometraje final validado contra el inicial, con el recorrido calculado.
  - Combustible, novedades del checklist y observaciones para el turno siguiente.
  - No deja cerrar con un procedimiento activo.
- El supervisor puede cerrar turnos desde la Central.
- Bitácora de la Central: tabla de turnos cerrados con kilómetros recorridos y novedades.
- Pruebas automáticas (24) en `packages/datos/pruebas`: catálogo y semáforo, territorio, indicadores, motor de patrones, datos de demostración, planilla de puntos y reglas de turnos y despacho. Corren con `npm test` (Vitest) o `bun test`.
- Una prueba encontró un error real, ya corregido: el centro calculado de la UV 45 caía fuera de su polígono (afectaba a etiquetas y a los turnos «a pie»).

**Pendiente**

- Despachar a personal a pie (hoy solo se despacha a móviles).
- Las sesiones automáticas del 26-11 terminaron en menos de un minuto sin cambios: revisar su acceso al repositorio.

## 2026-11-26 (4) · Recintos municipales (GAMA) y asistenciales de noche

**Hecho**

- Catálogo entregado por el municipio en `packages/datos/src/puntos-interes.ts`:
  - GAMA 1, 2, 3, 4, 5, 6, 8, 13 y 14.
  - Recinto asistencial 24 horas.
  - SAPU Lucas Sierra.
- Las direcciones son cruces de calles y no hay servicio de geocodificación, así que no se inventaron coordenadas. En Georreferenciado, un administrador o supervisor usa «Ubicar» y hace clic en la esquina correcta del mapa; se puede «Mover» después.
- Exportar e importar los puntos en CSV, para respaldo o para otro equipo.
- En Halcones, al crear un procedimiento se puede elegir un recinto (GAMA o asistencial): pone el punto y la dirección. Si el recinto no está ubicado, avisa.
- Los marcadores del mapa muestran el código (G1, G2… 24H, SAPU).

**Pendiente**

- Confirmar si existen GAMA 7, 9, 10, 11 y 12.
- En la demo las ubicaciones quedan en el navegador de quien las fija; con la base de datos se compartirán con todo el equipo.

## 2026-11-26 (3) · Mapa con calles, lugares y etiquetas según el acercamiento

**Hecho**

- Mapa base con calles: OpenFreeMap (estilo claro «positron», datos de OpenStreetMap, sin clave). Las unidades vecinales quedan semitransparentes y debajo de los nombres de calles. Si el mapa base no carga, el sistema sigue funcionando sin calles. Se cambia con `VITE_MAPA_ESTILO_URL` (o `ninguno`).
- Etiquetas según el acercamiento: lejos se ven los nombres de los barrios; al acercar (zoom 14,3) desaparecen y aparecen los números de las UV.
- Capas de lugares desde OpenStreetMap: avenidas principales, centros de salud (SAPU, CESFAM, hospitales), bomberos, Carabineros y PDI, edificios municipales.
- Puntos propios del municipio: carga de planilla CSV (nombre; tipo; dirección; latitud; longitud) con plantilla descargable y aviso de filas sin coordenadas. En la demo quedan en el navegador.
- Al marcar el punto de un procedimiento se muestra la calle más cercana y, si la dirección está vacía, se propone.

**Pendiente o no verificado**

- En el entorno de trabajo el servidor de mapas está bloqueado: se probó el modo sin calles. Revisar en un navegador normal que carguen calles, avenidas y lugares.
- OpenFreeMap es gratuito y «tal cual», sin garantía de servicio. Para vender, conviene un proveedor con contrato o servidor de mapas propio.
- Búsqueda de direcciones escribiendo la calle: requiere un servicio de geocodificación en el servidor.
- Los lugares de OpenStreetMap pueden estar incompletos; por eso existe la carga de puntos propios.

## 2026-11-26 (2) · Motor de patrones, más gráficos y capas de territorio

**Hecho**

- `packages/datos/src/patrones.ts`, motor de patrones heurístico: reglas estadísticas explicables que se recalculan con cada procedimiento.
  - Índice de conflicto por UV y por barrio, ponderado por gravedad (crítica 5, alta 3, media 2, baja 1; 1,0 = promedio comunal).
  - Tendencia de 14 días frente a las 4 semanas previas (prueba de Poisson).
  - Focos en celdas de unos 250 m.
  - Recomendaciones con evidencia y confianza:
    - Punto fijo: foco persistente y concentrado en una franja.
    - Patrullaje preventivo o refuerzo.
    - Alerta de alza.
    - Móvil de espera donde la meta de respuesta se cumple menos.
- Datos de demostración con 4 focos ficticios y un alza reciente (UV 36), para que el motor tenga patrones reales que descubrir.
- **Análisis**
  - Nueva página «Patrones e inteligencia»: recomendaciones con su evidencia, mapa coroplético por UV (índice o alza) con nombres de barrios y marcas de puntos fijos y patrullajes, índice por barrio contra el promedio, franja y turno críticos por barrio con tendencia, y las 15 UV con más conflicto con su tendencia de 12 semanas.
  - En el panel: recomendaciones destacadas y gráficos nuevos (por turno y semáforo, por día de la semana, histograma del tiempo de respuesta con las metas marcadas).
- **Georreferenciado**: capas de nombres de barrios, números de UV, índice de conflicto y sugerencias del motor.
- **Halcones**
  - Al crear un procedimiento se muestra cuántos hubo a menos de 200 m en 30 días y qué claves.
  - El tablero muestra sugerencias para el turno.

**Pendiente**

- El índice usa conteos, no densidad por superficie ni población. Al tener la población por UV conviene una tasa por cada 1.000 habitantes.
- Las metas de la vista SQL y del motor deben quedar configurables por organización.

## 2026-11-26 · Base de la plataforma y primera versión de los tres sistemas

**Hecho**

- Monorepo con npm workspaces: `apps/halcones`, `apps/georreferenciado`, `apps/analisis`, `packages/datos`, `packages/ui`, `packages/mapa`, `supabase/migrations`.
- `packages/datos`: modelo común, catálogo de las 81 claves con la prioridad heredada y su semáforo (rojo = crítica y alta, amarillo = media, verde = baja), 7 estados del procedimiento, cliente de datos con modo demostración sincronizado entre pestañas, roles y permisos, indicadores (despacho, llegada, respuesta, cumplimiento de meta) y las 48 unidades vecinales de Conchalí convertidas desde el KML del municipio.
- `packages/ui`: sistema de diseño «Claro institucional» (paleta blanca), botones de 44 px (56 px en el celular), semáforo con color + texto, pantalla de ingreso común marcada como demo, marco de aplicación con navegación entre sistemas según el rol.
- `packages/mapa`: MapLibre GL con capas de procedimientos (color del semáforo), móviles, recorridos, unidades vecinales y mapa de calor; marcador arrastrable para la ubicación exacta.
- **Halcones**
  - Central: tablero con indicadores en vivo, cola ordenada por semáforo, mapa y detalle con línea de tiempo; crear procedimiento (tecla N) con clave, punto exacto y dirección; despacho; reasignación; cancelación con motivo; listas de procedimientos, móviles y bitácora.
  - Patrullero: abre su turno eligiendo el móvil en que sale, su nombre y el del acompañante, y hace el checklist. Desde ahí el móvil queda «Libre» en la Central.
  - Despacho: la Central ve solo los móviles con patrullero en turno, primero los libres por cercanía y después los ocupados con su procedimiento.
  - En el celular: procedimiento asignado en grande, «Cómo llegar», botones de estado, solicitar apoyo y cerrar turno.
- **Georreferenciado**: mapa en vivo con buscador, capas y leyenda; detalle con despacho desde el mapa; histórico con mapa de calor y ranking de unidades vecinales; pantalla de muro.
- **Análisis**: filtros comunes (periodo, semáforo, turno, unidad vecinal), 6 indicadores con comparación contra el periodo anterior, cumplimiento de meta por semáforo, evolución diaria, matriz hora × día, claves y unidades vecinales más frecuentes, planilla CSV para Excel (sin direcciones para roles sin acceso a datos personales) e impresión.
- `supabase/migrations/0001_esquema_inicial.sql`: tablas, PostGIS, unidad vecinal calculada desde el punto, RLS por organización y rol, auditoría, vista `v_tiempos_procedimiento` y carga de las 81 claves.
- Verificado: tipos sin errores en todo el monorepo y flujo completo probado en Chrome (patrullero abre turno → Central crea y despacha → patrullero recibe y avanza → se ve en el mapa y en Análisis).

**Pendiente o no verificado**

- En este entorno no se pudo instalar paquetes, así que `npm install` y `vite build` no se ejecutaron. La verificación se hizo con TypeScript y un empaquetado equivalente. Hay que correr `npm install && npm run build` una vez y anotar cualquier error.
- El worker de MapLibre se carga con `?worker&url` de Vite. Revisar en el primer `vite build` que el mapa dibuje en producción.
- La migración SQL no se ejecutó contra una base real.
- No hay pruebas automáticas todavía.
- Modalidades de punto fijo y patrullaje a pie en el inicio de turno.
- Checklist y kilometraje de cierre de turno.
- Fotos de evidencia.
- Mensajes Central ↔ móvil.
- Informe PDF desde el servidor.
- Mapa base: falta elegir proveedor (variable `VITE_MAPA_ESTILO_URL`).

**Propuesto para la próxima sesión**

1. Ejecutar `npm install && npm run build` y corregir lo que aparezca.
2. Halcones: punto fijo y a pie en el inicio de turno; cierre de turno con checklist y kilometraje final.
3. Georreferenciado: búsqueda de direcciones a través de un servicio en el servidor (cuando se contrate el proveedor).
4. Análisis: pestaña de tiempos por etapa (distribución) y comparación entre turnos.
5. Pruebas automáticas de `packages/datos` (semáforo, indicadores, transiciones de estado y turnos).

## 6 · 26-11-2026 (tarde) — Halcones: un solo software Central + Patrulla, reportes con fotos y videos

- La demo parte **vacía**: 23 móviles sin turno, sin procedimientos ni reportes. «Ajustes de la demo» (admin/supervisor) permite vaciar o cargar 90 días de ejemplo.
- Catálogo completo de las **81 claves** (página «Claves» y lista desplegable en el buscador).
- **Nuevo procedimiento**: clave → dirección → descripción. Al marcar el punto, el sistema **asigna solo el móvil libre más cercano con patrullero en turno** («Cambiar móvil» para elegir otro). Unidad vecinal y recinto pasan a «ayudas» opcionales.
- **App del patrullero** con pestañas Inicio · Reportes · Bitácora · Mi turno.
  - Reportes: hora, n.º de halcón, unidad, barrio y UV (automáticos), dirección, tipo (patrullaje preventivo, procedimiento, punto estático), procedimiento despachado, observaciones con fotos y videos; «Añadir a este reporte» suma información después.
  - Bitácora: línea de tiempo del turno y procedimientos en los que ha estado.
  - Mi turno: «Cambiar de móvil o modalidad» cierra la bitácora actual (km final) y abre otra en otro móvil, punto fijo o a pie.
- Inicio de turno: n.º de halcón; cada ítem del checklist con «Observación» pide descripción y foto/video; fotos generales del móvil.
- Central: bandeja «Reportes de terreno» con no leídos.
- Adjuntos de la demo se guardan en IndexedDB del navegador; en producción irán a Supabase Storage con acceso por rol.
- 26 pruebas pasan; flujo completo verificado en Chrome sin errores.

## 7 · 26-11-2026 (tarde) — Mejoras por iniciativa propia: direcciones, terreno, celular y base de datos

- **Dirección → punto automático.** Escribir «Independencia 3499» o «Independencia con La Palma» muestra sugerencias solo dentro de Conchalí; al elegir, se marca el punto, se calcula la UV y se asigna el móvil más cercano. Al hacer clic en el mapa se propone la dirección (calle y número). Mismo buscador en el reporte del patrullero; con GPS se propone la dirección donde está. Sin internet o sin servicio, el campo sigue siendo texto y el punto se marca a mano.
- **Recintos GAMA:** botón «Ubicar N automáticamente» en Georreferenciado (calcula el cruce de las dos calles); en Nuevo procedimiento, elegir un recinto sin ubicar intenta ubicarlo por su esquina y lo guarda.
- **Análisis › Trabajo en terreno (nuevo):** reportes por día y tipo, mapa de calor por hora, reportes por halcón, novedades de los móviles, km y horas de servicio, y el gráfico «¿Patrullamos donde está el conflicto?» (UV bajo la diagonal = menos presencia preventiva que conflicto), con tabla «Dónde sumar rondas».
- **Motor de patrones:** usa los reportes; si una UV concentra procedimientos y casi no tiene patrullaje preventivo, lo agrega como evidencia o recomienda sumar rondas (solo con ≥ 20 reportes preventivos en 28 días, para no inventar brechas).
- **Mapa en vivo:** capa de reportes de terreno de las últimas 12 h (PP, PE, PR).
- **Celular:** fotos comprimidas a 1920 px JPEG antes de guardar (de 4–8 MB a ~0,5 MB); botones «Tomar foto», «Grabar video» y «Galería»; la app del patrullero ya no descarga el mapa (de 1,3 MB a ~0,37 MB de JavaScript); avisos arriba y máximo dos.
- **Central › Reportes:** búsqueda, filtro por tipo, fecha en reportes de otros días y paginación.
- **Datos de ejemplo:** 45 días de reportes y turnos cerrados ficticios.
- **Base de datos:** `0002_reportes_y_adjuntos.sql` con reportes, complementos, evidencias, checklist, cambio de móvil, un turno abierto por persona y por móvil, RLS, bucket privado «evidencias» y vista para Power BI sin nombres.
- 34 pruebas pasan; flujo completo verificado en Chrome (buscador simulado, porque el entorno de prueba no tiene internet).

## 8 · 26-11-2026 (tarde) — Acceso total en la demo, turno de Central, varias unidades por procedimiento y pruebas de navegador

- **Error corregido:** el patrullero (y otros roles) veía «Tu rol no tiene permiso». En la demo ahora toda cuenta entra a todo; los permisos por rol quedan para producción (`configurarAccesoTotal`). La Central tiene enlace a la app del patrullero y viceversa.
- **Turnos A-1 (07–14), B-2 (14–22) y C-3 (22–07).**
- **Turno de la Central:** para operar hay que abrir turno con nombre, n.º de halcón y turno; se ve lo que entrega el turno anterior (novedades, procedimientos activos que siguen, móviles en turno). «Cerrar turno» muestra el resumen (creados, despachos, finalizados, cancelados, modificados, activos que siguen, reportes, quiénes estuvieron y cada acción con hora y autor), pide novedades para el siguiente turno, lo guarda y permite imprimirlo. Historial en «Turnos de la Central».
- **Registro de acciones:** crear, despachar, cambiar estado, corregir (con antes/después y motivo), cancelar, turnos, reportes y datos de la demo.
- **Corregir datos** de un procedimiento (clave, dirección, punto, descripción) con motivo obligatorio. En «Procedimientos» cada fila abre el detalle.
- **Varias unidades por procedimiento:** al crear o después se eligen móviles y personal en punto fijo o a pie («Solo la más cercana», «Todos los móviles libres», «Todas las unidades libres»). La primera va a cargo; las demás de apoyo. Se pueden agregar, liberar o dejar a cargo a otra. Las ocupadas se muestran con su procedimiento.
- **Avisos al patrullero:** pantalla roja con sonido y vibración («Te despacharon · vas a cargo» o «Te enviaron de apoyo») hasta tocar «Entendido»; con permiso, notificación del sistema si la app está en segundo plano. La Central ve si cada unidad confirmó. Los apoyos informan «En camino», «En el lugar» y «Terminé mi apoyo».
- **Pruebas:** 45 pruebas de datos y 9 pruebas de navegador en `pruebas/e2e` (pytest + Playwright). Errores y su prueba en `docs/errores-y-lecciones.md`.
- **Base de datos:** migraciones 0003 (turnos de Central, auditoría por turno) y 0004 (unidades por procedimiento, un solo a cargo, una unidad en un solo procedimiento, Realtime para avisos).

## 9 · 26-11-2026 (noche) — Halcones: revisión de accesibilidad e interacción con UI/UX Pro Max

Revisión de Halcones con las reglas del plugin UI/UX Pro Max (accesibilidad, tamaño táctil, foco, mapas) y medición automática con axe-core en Chrome (computador 1440 px y celular 390 px). La paleta «Claro institucional» del plan no cambia: el sistema de diseño que propone el plugin (fondo rosado, rojo como primario) no sirve para una central de despacho.

- **Celular del patrullero a 56 px**, como pide el plan: botones, campos, selectores y los segmentos (En móvil / Punto fijo / A pie, OK / Observación). «Ir a la Central» pasa de enlace de 18 px a botón de 44 px. El checklist se apila en pantallas de menos de 380 px.
- **«Iniciar turno» dice qué falta** (nombre, móvil, kilometraje o lugar) en vez de quedar desactivado sin explicación; el texto se anuncia a lectores de pantalla.
- **Íconos correctos:** cámara para «Tomar foto» y cámara de video para «Grabar video» (antes ojo y monitor). Botón para quitar un adjunto de 24 a 32 px.
- **Central a 44 px:** menú lateral, pestañas de la cola, turnos A-1/B-2/C-3, novedades, atajos de unidades, sugerencias de claves y zoom del mapa (antes 29–40 px).
- **Cola de procedimientos:** lista con botones `aria-pressed` (antes `listbox` con `<li>` intermedios, inválido). Foco visible en cada tarjeta. La tarjeta roja sin despachar deja de parpadear si el equipo tiene «reducir movimiento».
- **Mapa:** los nombres de barrio y números de UV ya no son «botones» invisibles para el teclado. Los procedimientos tienen tamaño según semáforo (rojo grande, amarillo mediano, verde chico) como segunda señal además del color; la leyenda usa los mismos tamaños.
- **Foco en alto contraste de Windows:** contorno transparente que el sistema vuelve visible (la sombra azul desaparece en ese modo).
- **Resultado:** axe-core sin fallas en ingreso, Central, nuevo procedimiento y app del patrullero (antes: 1 crítica, 2 serias, 1 moderada). Ningún control bajo 44 px en la Central ni bajo 56 px en el celular. 45 pruebas de datos y 12 de navegador pasan.
- **Común:** cambios en `packages/ui` (foco, nav, segmentos, íconos `camara` y `video`) y `packages/mapa` (etiquetas, zoom, tamaño por semáforo): afectan también a Georreferenciado y Análisis, para bien.
- **Próximo:** misma revisión en Georreferenciado y Análisis; marcadores de procedimientos con forma (no solo tamaño) cuando el mapa tenga íconos propios.
- **Ver la demo en Claude sin descargar:** `npm run build:artefacto` compila los tres sistemas con rutas relativas y enrutador por `#` en `dist-artefacto/` (sin servidor). Publicada como página privada del usuario: https://claude.ai/artifact/9mdcWwzXCRY8K8YAoY7LmB. Ahí no carga el mapa con calles ni el buscador de direcciones (la página no puede llamar a otros sitios); se ven las unidades vecinales y el punto se marca a mano.
- **Error corregido:** los enlaces entre sistemas fallaban si la demo arrancaba en un puerto distinto de 4173 (4174, 4175…); ahora el modo desarrollo se detecta con `import.meta.env.DEV`.

## 10 · 26-11-2026 (noche) — Halcones: mapa con calles propias, Google Maps para crear procedimientos, filtros, puntos fijos y tema «Marino vivo»

- **Calles de Conchalí embebidas** (`packages/datos/src/geo/calles-osm.ts`, 1.781 tramos de OpenStreetMap, ODbL; se regeneran con `scripts/calles-osm.mjs`). El mapa dibuja calles y nombres sin servidor de mapas (sirve sin internet y en la página de Claude). Botón **Plano / Satélite** (fotos de Esri; requieren internet).
- **Buscador propio** (`geo/callejero.ts`, `geo/buscador-local.ts`): esquinas escritas de muchas formas («con», «esquina», «esq.», «y», «/», «&», «c/», «-», «esquina de … con …»), abreviaturas (Av., Avda., Pje., Gral., Tte., Pdte., Cdl., JM), alias (Panamericana, Vespucio, Cardenal Caro), errores de tipeo y número antes o después. Números estimados entre direcciones conocidas (Municipalidad = Independencia 3499, Metro Vivaceta = 4765, Metro Cardenal Caro = J. M. Caro 1857) y marcados «confirma el punto». Si el operador escribe una dirección y corrige el punto, el sistema la **aprende** (exacta la próxima vez y ancla de numeración). Nominatim queda solo de respaldo.
- **Crear y despachar con Google Maps** (pedido del usuario): mapa de Google (plano/satélite, Street View) y sugerencias de Places API (New) + Geocoding API, limitados a Conchalí, con token de sesión. Se activa con `VITE_GOOGLE_MAPS_KEY` (ver `.env.example`). Sin clave o si Google no carga, aviso visible y mapa propio para no detener la operación. «Abrir en Google Maps» en el formulario y en el detalle. El punto guardado es el que confirma o corrige el operador (condición de Google).
- **Módulo de filtros del mapa** (Central): GAMA, SAPU/SAR, Carabineros, bomberos, Metro L3 y puntos fijos, con lista por grupo; al tocar un lugar el mapa lo centra y lo destaca.
- **Lugares nuevos**: SAR Conchalí (Independencia 5663), SAPU Lucas Sierra (Pedro Fontova 4107), SAPU Alberto Bachelet (El Guanaco 3250), 5ª Comisaría (Gral. Gambino 3739), Subcomisaría Conchalí Norte (Independencia 6208), Retén Eneas Gonel (Armando Carrera 4041), Bomberos 1ª (Dorsal 1495), 4ª (J. M. Caro 1593), 5ª (El Guanaco 4488), 7ª y Comandancia (Quilicura 2275), Metro Conchalí/Vivaceta/Cardenal Caro. Los GAMA y los que tienen esquina se ubican solos («calculada»: confirmar); SAPU Bachelet, 5ª Comisaría y bomberos quedan «sin ubicar» hasta marcarlos.
- **Puntos fijos** (`puntos-fijos.ts`): Metro Conchalí, Metro Vivaceta, Metro Cardenal Caro (ubicados), Paso Bajo Nivel y Pasarela (falta marcarlos). Pantalla **Central › Lugares y puntos fijos** para agregar, editar, desactivar y eliminar (nombre, dirección, punto, UV automática, indicaciones) y para ubicar o confirmar lugares. El patrullero elige su punto fijo al iniciar turno.
- **Orden de la flota**: Móvil 01–17, Alpha y RAM (`compararMoviles`).
- **Tema «Marino vivo»** (paleta del plugin UI/UX Pro Max, perfil gobierno/servicio público): barra lateral marino, acento cian, fondo azulado, botones con degradé, indicadores con íconos de color. Ilustraciones SVG propias: emblema del halcón, ciudad con Central y móvil (ingreso), móvil de seguridad (app del patrullero), radar «todo en orden» (cola vacía). El semáforo sigue reservado para prioridades.
- **Pruebas**: 54 de datos (nuevas: callejero, puntos fijos, orden de flota) y 12 de navegador; axe-core sin fallas en ingreso, Central, nuevo procedimiento y patrullero. `test_varias_unidades` usa ahora el punto fijo Metro Cardenal Caro (el de Metro Conchalí queda más cerca que el móvil y pasa a estar a cargo, que es lo correcto).
- **Pendiente**: clave de Google Maps del municipio; ubicar Paso Bajo Nivel, Pasarela, SAPU Bachelet, 5ª Comisaría y bomberos; verificar en terreno las ubicaciones «calculadas»; actualizar el plan maestro con el cambio de paleta y el uso de Google Maps.

## 11 · 28-11-2026 — Formatos oficiales, procedimientos en terreno e ingreso por rol

- Formatos oficiales en la app del patrullero: Patrullaje preventivo, Servicio de punto estático y Procedimiento (FECHA, HORA, HALCÓN, UNIDAD VECINAL, BARRIO, DIRECCIÓN, TIPO DE REPORTE, OBSERVACIONES), con vista previa, copiar y compartir.
- Checklist del móvil de inicio y término según el formato municipal: PPU, combustible, estado del móvil, urea, equipamiento con contador, conos, aseo interior y novedades. La Central lo ve en la bitácora.
- Procedimiento de la Central: botón «Completar reporte» con folio, clave y dirección ya puestos; al finalizar se abre solo si falta el reporte. La pestaña Reportes lista los procedimientos sin reporte.
- Procedimiento iniciado en terreno: el patrullero lo crea (clave, dirección desde el GPS), queda a cargo y en procedimiento; la Central lo ve marcado «Iniciado en terreno».
- Ingreso único: después del login, «¿Cómo deseas iniciar?» Central o Patrullero según el rol (patrullero solo patrulla; operador y jefatura solo Central; supervisor y administrador ambos). Servicios: Móvil, Punto estático u Otro servicio, con cambio durante el turno.
- Pruebas: 60 unitarias y 14 de pantalla (nuevas: test_terreno, test_elegir).

## 12 · 28-11-2026 — Entrada animada, logo provisorio e ingreso con pantalla al lado

- Logo provisorio «halcón cazando» (peregrino en picada con las garras hacia adelante), en `packages/ui/src/Logo.tsx`; se reemplaza solo ese archivo cuando llegue el logo definitivo. Propuestas A–E presentadas al usuario.
- Entrada animada de Halcones (una vez por sesión, se puede saltar, no aparece con «reducir movimiento»): anillo que se dibuja, halcón en picada, nombre y aviso «Modo demostración».
- Ingreso de Halcones en pantalla dividida: marca «Sistema HALCONES», vista de ejemplo de la Central y del aviso al celular del patrullero, cinta amarilla «MODO DEMOSTRACIÓN»; en el celular, logo y nombre arriba del formulario.
- «¿Cómo deseas iniciar?» usa el logo nuevo. Pruebas: 60 unitarias y 14 de pantalla.

## 13 · 28-11-2026 — Logo oficial y paleta «Grafito y acero»

- Logo oficial aprobado por el usuario (halcón con ala y palabra HALCONES), vectorizado con potrace en `packages/ui/src/Logo.tsx` (capas ala, halcón y texto; variantes para fondo claro y oscuro). Original en `docs/logo-halcones-original.png`.
- Entrada animada en fondo blanco, solo el logo y grande: barrido del ala, barrido del halcón, brillo del ojo y aparición de la palabra.
- Ingreso: logo grande arriba y la vista de la Central más chica debajo; la cinta «MODO DEMOSTRACIÓN» sigue en el formulario.
- Paleta «Grafito y acero» tomada del logo: menú lateral y cabecera del patrullero en grafito, superficies grises neutras, azul para acciones y cian para acentos. Logo en el menú, en «¿Cómo deseas iniciar?» y en la app del patrullero.

## 14 · 28-11-2026 — Corrección del ingreso y cambio de modo; puntos estáticos completos

- Falla reportada: tras entrar como Central y cerrar sesión, al entrar como patrullero el sistema volvía a la Central. Ahora en Halcones el ingreso siempre lleva a «¿Cómo deseas iniciar?».
- Cambio de modo: «Cambiar a patrullero» en el menú de la Central y «Entrar como patrullero» en el inicio de turno de la Central; «Entrar como Central» en el inicio de turno del patrullero; «Cerrar turno y entrar como Central» en Mi turno. Solo se muestran si el rol lo permite.
- Puntos estáticos: Metro Conchalí, Metro Vivaceta, Metro Cardenal Caro, Paso Bajo Nivel y Pasarela Mall. Los dos últimos con ubicación aproximada (marcada como tal en Lugares y puntos fijos) hasta confirmarla.
- Pruebas: 60 unitarias y 16 de pantalla (nuevas: cerrar sesión y entrar con otro rol, supervisor cambia de modo).

## 15 · 06-12-2026 — Ubicación en vivo, evidencia en fotos, KML de My Maps y nueva consola de la Central

- **Ubicación en tiempo real:** paso «Ubicación en tiempo real» al iniciar turno (permiso del celular; se puede iniciar sin él). Durante el turno el celular envía su posición cada 15 s o al moverse 30 m, con latido cada minuto si está quieto. Solo el dueño del turno puede mover su unidad. Al cerrar el turno se deja de enviar y se borra el recorrido (Ley 21.719). Indicador «GPS en vivo» en la cabecera del patrullero; opción de mantener la pantalla encendida. La Central y Georreferenciado muestran «GPS en vivo ± m», «Sin GPS» o «posición estimada», y el recorrido reciente en el mapa. La simulación no mueve a quien comparte GPS real.
- **Fotos y videos:** sello de evidencia impreso en cada foto (fecha y hora, halcón, móvil, dirección), con hora y ubicación guardadas; máximo 12 archivos por envío con barra de progreso; visor a pantalla completa con anterior/siguiente, teclado y descarga.
- **KML de Google My Maps:** «Importar de Google My Maps» en Lugares (Central) y en Puntos de interés (Georreferenciado). Cada carpeta del mapa se asigna a GAMA, SAPU/SAR, Carabineros, bomberos, metro, puntos fijos o capa propia; los lugares existentes quedan con la ubicación exacta (reemplaza las estimadas); las capas nuevas aparecen como filtros con color propio. Reimportar no duplica. Líneas y áreas (cuadrantes) se informan y quedan para una próxima versión.
- **Consola de la Central:** barra de estado en una línea (activos, sin despachar, rojos, móviles libres, personal, con GPS, tiempos), mapa como protagonista y una columna con pestañas «Cola» y «Flota en turno» (estado y GPS de cada unidad); el detalle se abre en la misma columna con «Volver». Sin ilustraciones de relleno.
- Pruebas: 68 unitarias y 20 de pantalla (nuevas: GPS en vivo, sin permiso, fotos selladas y visor, importar KML).

## 16 · 06-12-2026 — App instalable en el celular y alerta de despacho estilo bomberos

- **App instalable (PWA):** manifest con el logo (íconos normales, adaptables y monocromo), service worker (abre sin señal; no guarda datos de personas), botón «Instalar Halcones» en Android e instrucciones para iPhone. Abre directo en la app del patrullero.
- **Alerta de despacho:** pantalla completa con banda roja, tono tipo sirena y vibración cada 4 s hasta responder (máx. 2 min), «Silenciar», distancia al punto, mini mapa, botones Waze y Google Maps, «Entendido · voy en camino» y «Solo entendido». Con la app en segundo plano llega además como notificación fija del sistema con «Entendido» y «Cómo llegar» (vía service worker, que es lo que funciona en Android).
- **Mi turno › Deja tu celular listo:** estado de instalación, permiso de alertas y «Probar alerta» (llega a los 5 s).
- **Push con la app cerrada (preparado, sin activar):** migración `0005_alertas_push.sql`, función `supabase/functions/enviar-alerta`, suscripción del celular con `VITE_VAPID_PUBLIC_KEY`. Pasos en `docs/alertas-push.md`. Se activa cuando se autorice Supabase.
- Pruebas: 68 unitarias y 24 de pantalla (nuevas: manifest e íconos, service worker, alerta y «voy en camino», notificación del sistema con botones).

## 17 · 06-12-2026 — Herramientas del patrullero y rediseño de su app

- **Rediseño de la pantalla principal:** estado de la unidad sin ilustraciones, cabecera con nombre en una línea y chips (GPS, DEMO), acciones grandes en grilla (Iniciar procedimiento, Reporte rápido, Reporte con detalle, Pedir apoyo), resumen del turno (horas, atendidos, reportes, km por GPS) y avisos recientes de la Central.
- **Sin señal:** cola de envíos en el celular (reportes, estados, apoyos, mensajes). Si no hay conexión queda guardado con aviso visible y se envía solo y en orden al volver la señal.
- **Modo noche:** tema oscuro automático de 20:00 a 07:00, o siempre o nunca (Mi turno).
- **Reporte rápido:** «sin novedad a la hora» con la dirección del GPS en tres toques. **Dictado por voz** en las observaciones (es-CL, donde el navegador lo permite).
- **Batería:** el celular informa su nivel; bajo 15 % se avisa al patrullero y la Central lo ve en la flota.
- **Mensajes por procedimiento** entre la Central y las unidades, con frases rápidas. **Aviso a la flota** desde la Central (normal o urgente, que suena).
- **Pedir apoyo mejorado:** la solicitud aparece destacada arriba en la Central con tono cada 5 s y botones «2 más cercanas», «3 más cercanas» y «Todas las libres»; la unidad que pidió apoyo no se cuenta. También en el selector de despacho («Las 2 / 3 más cercanas»).
- **Botón de pánico: descartado** por decisión del usuario (riesgo de activarlo por error; se usa la radio). Se retiró del código.
- Escanear patente con la cámara queda pendiente (requiere lector de texto pesado que no funciona sin conexión).
- Pruebas: 71 unitarias y 27 de pantalla.

## 18 · 07-12-2026 — Lugares para el patrullero, íconos en el mapa y tema claro/oscuro

- **Puntos estáticos: 4** (Metro Conchalí, Metro Cardenal Caro, Paso Bajo Nivel, Pasarela Mall). Metro Vivaceta deja de ser punto estático; sigue en el mapa como estación. Se quita también de las listas guardadas en los equipos.
- **Pestaña «Lugares» en la app del patrullero:** buscar «13», «gama 13», «G13», Metro, SAPU, etc.; filtros por tipo; las GAMA aparecen siempre como «GAMA N · nombre». Cada lugar tiene «Google Maps» (ruta) y «Waze», con la distancia desde la unidad.
- **Mapa de la Central:** los letreros grandes se reemplazan por íconos chicos (cruz para SAPU/SAR, escudo para Carabineros, edificio con el número para GAMA, llama para bomberos, M para metro, banderín para puntos estáticos). Al tocar uno se abre la ficha con nombre, tipo, dirección y «Cómo llegar». Ubicación aproximada = anillo ámbar. Se usaron íconos dibujados en vez de emoji para que se vean iguales en todos los computadores.
- **Tema claro/oscuro:** paleta noche revisada (contraste AA), cambio suave de 300 ms solo al cambiar, sin destello al abrir de noche, mapas oscurecidos de noche, barra inferior con 5 pestañas en una fila y avisos flotantes legibles.
- Pruebas: 71 unitarias y 28 de pantalla.

## 19 · Íconos del mapa con emoji (07-12-2026)

- A pedido del usuario, los marcadores del mapa (Central y Georreferenciado) pasan a ser un círculo blanco pequeño con emoji: 🏛️ GAMA (con su número en un globito verde), 🏥 SAPU/SAR, 🚓 Carabineros, 🚒 Bomberos, 🚇 Metro, 📍 punto estático. Ya no se muestra el nombre sobre el mapa: al tocar el ícono aparece la ficha con nombre, dirección y «Cómo llegar».
- Los mismos emoji se usan en el panel de filtros y en las listas de Lugares y Puntos propios. Las capas importadas desde KML siguen con su letra de color.

## 20 · Análisis de eventos para jefatura (07-12-2026)

- **Acceso:** Análisis de eventos queda para analistas y jefatura (y administración). Supervisores y operadores ya no entran (rige al conectar la base; en la demo todas las cuentas ven todo).
- **Periodos de informe:** Diario, Semanal, Mensual, Trimestral, Semestral y Anual, comparados siempre con el periodo anterior. Aplican a Panel, Patrones, Terreno e Informes.
- **Buscar procedimiento:** por folio, número o nombre de clave, sector, unidad, y (jefatura) dirección o patrullero, con rango de fechas. La ficha muestra datos, tiempos, relato, unidades, bitácora y mensajes con la Central.
- **Descargar PDF:** la ficha se imprime sola con encabezado municipal, marca «documento de demostración» en la demo y pie con quién la descargó. Cada descarga queda en la auditoría. El analista la ve y descarga sin datos personales.

## 21 · Informe de gestión con zonas de calor (07-12-2026)

- Nuevo «Informe de gestión» en Análisis → Informes, para cualquier periodo (diario a anual) y respetando los filtros. Se ve en pantalla como documento y se descarga en PDF (ventana de impresión → «Guardar como PDF»), con marca de demostración en la demo.
- Contenido: portada, resumen con indicadores vs periodo anterior y frases automáticas; **zonas de calor** (calculadas por el sistema, áreas de ~750 m que no se solapan) con mapa propio en SVG de las UV, tabla con casos, cambio, franja horaria, tipos de hecho, llegada y presencia preventiva; claves más frecuentes con cambio; UV con más casos; día × hora; por turno; cumplimiento por prioridad; trabajo en terreno y brechas; recomendaciones del motor de patrones.
- El usuario eligió zonas calculadas por el sistema (opción B), no dibujadas a mano.
- Cálculo en `packages/datos/src/informe.ts` (`zonasDeCalor`, `clavesConCambio`, `porTurno`, `frasesResumen`) con pruebas unitarias.

## 22 · Plataforma unificada, Flota y filtros (07-12-2026)

- **Una sola plataforma: «Plataforma de Seguridad Pública».** Un único ingreso (pantalla de Halcones). Después se elige módulo: Central de Operaciones, Patrullero, Mapa en vivo (Georreferenciado) o Análisis de eventos, según el rol. Análisis y Mapa ya no tienen ingreso propio: redirigen al único. En el menú lateral, «Módulos» y «Cambiar de módulo» permiten pasar de uno a otro sin volver a ingresar.
- **Accesos:** Mapa en vivo para centralistas (operador y supervisor) y jefatura; Análisis para analistas y jefatura; administración en todo. En la demo todas las cuentas entran a todo.
- **Traspaso de datos Halcones → Análisis:** al cerrar turno ahora se guarda también el checklist de **inicio** (antes solo el de término), con sus observaciones y cuántas fotos llevaban.
- **Análisis → Flota y checklist:** por móvil, turnos, km, procedimientos atendidos, llegada, turnos con novedad, fallas más frecuentes, cierres con poco combustible; ítems del checklist con más observaciones; fallas que se repiten (mismo ítem y móvil en 3+ turnos y 15 %+ de sus turnos); historial de checklists por turno y planilla Excel.
- **Filtros nuevos en Análisis:** tipo de hecho (clave), móvil y origen (Central / terreno), con «Quitar filtros». Aplican a Panel, Patrones, Informes y al informe de gestión.

## 23 · Mejoras de pantallas e interconexión (07-12-2026)

- **Ilustraciones nuevas** de los cuatro módulos (Central, Patrullero, Mapa en vivo, Análisis) en la pantalla de elegir módulo y en el inicio de turno, con la paleta del logo.
- **Central:** el tablero se titula «Tablero» (antes el título largo se cortaba); claves **frecuentes** de los últimos 30 días para elegir con un clic al crear un procedimiento; aviso de Google Maps más discreto; atajos **N** (nuevo), **A** (aviso a flota) y **?** (ayuda de atajos).
- **App del patrullero:** recuerda el último turno de la persona en ese celular (modalidad, móvil, halcón, acompañante o lugar) y muestra el **último kilometraje** registrado del móvil, con aviso si el ingresado es menor o salta más de 2.000 km.
- **Interconexión:** cada procedimiento tiene enlaces «Abrir en la Central», «Ver en Mapa en vivo» y «Ficha en Análisis» (según el rol). Los enlaces abren directo ese procedimiento (`?proc=` / `?folio=`).
- **Documento de arquitectura** para TI y jefatura (Docs): módulos, flujo de un procedimiento, capas técnicas, seguridad y datos personales, paso a producción y decisiones pendientes.

## 24 · Roles separados, también en la demo (07-12-2026)

- Definido por la Dirección: **Patrullero** → solo app del patrullero · **Central** (operador y supervisor de turno) → Central y Mapa en vivo · **Jefatura** → los tres sistemas (Central, Mapa en vivo, Análisis) · **Analista** → solo Análisis · **Administrador** → todo.
- Se desactivó el «acceso total» de la demo: ahora la demo aplica los roles igual que producción (ACCESO, ROLES_MODO y PERMISOS). Para probar todo con una cuenta está admin@demo.cl.
- El supervisor ya no puede iniciar como patrullero. El operador ahora puede cancelar procedimientos (falsas alarmas o duplicados; queda en la auditoría). La jefatura ve la Central pero no despacha.
- Nueva cuenta de ejemplo `patrullero2@demo.cl` para probar dos patrulleros. En el ingreso, cada cuenta de ejemplo muestra a qué módulos entra.
- Pruebas: matriz de acceso por rol (módulos abiertos y bloqueados en la pantalla de elegir y en cada ruta).

## 25 · Unidades vecinales oficiales desde el KML del usuario (07-12-2026)

- El usuario envió «Unidades vecinales Conchalí.kml» (48 UV con su barrio). Se guardó en `packages/datos/src/geo/fuente/` como fuente oficial y se regeneraron los límites de `unidades-vecinales.json` desde él.
- Coincidía con lo que ya usaba la plataforma: 42 UV idénticas y 6 (UV 05, 20, 28, 30, 33 y 44) con diferencias de hasta ~3,5 m en algunos vértices, ahora corregidas.
- Este archivo trae solo las unidades vecinales; las demás capas de My Maps (si las hay) siguen pendientes.

## 26 · Colores de las UV del mapa municipal de Google My Maps (07-12-2026)

- El usuario envió la exportación de su mapa de Google My Maps «UNIDADES VECINALES CONCHALÍ» (polígonos con un color por UV y una capa con la posición del número de cada UV). Guardada en `packages/datos/src/geo/fuente/unidades-vecinales-mymaps.kml`.
- Cada UV toma su **color** de ese mapa (relleno y borde) y su **número** se ubica donde lo pone ese mapa. Los límites siguen siendo los del KML oficial (en 5 UV la copia de My Maps tiene vértices corridos unos metros).
- La leyenda dice «Unidades vecinales · colores del mapa municipal» en vez de los 7 colores por barrio.
- El usuario creó el mapa «HALCONES» en Google My Maps (cuenta municipal) con esas dos capas. Enlace en «Mapa en vivo» y en la pestaña Lugares del patrullero (`MAPA_GOOGLE_URL`, configurable con `VITE_MAPA_GOOGLE_URL`).

## 27 · Ronda de diseño «grafito y acero pulido» (09-12-2026)

- Tema común: grises acero, azul solo para la acción principal, íconos de indicadores en acero (sin arcoíris), barra lateral de grafito con filo de acento en la página activa, tablas y segmentos pulidos.
- Menús agrupados: Central en «Operación» y «Gestión»; Análisis en «Indicadores» y «Documentos».
- Central: 6 cifras en vez de 8 (los rojos van dentro de «Sin despachar»; el GPS junto a «A pie / punto fijo»), barra superior más liviana («Simular» como chip de demo, «Aviso»), tarjetas de la cola más compactas y **despacho en un clic** a la unidad libre más cercana (con «Elegir otra o varias unidades» para el caso especial). El detalle ya no se desplaza de lado.
- App del patrullero: inicio de turno en pasos numerados, checklist resumido «todo en orden» (se abre solo si hay algo distinto), fotos plegadas y la pantalla siempre parte arriba.
- Mapa en vivo: enlace al mapa HALCONES en la barra superior y lugares de OpenStreetMap plegados. Colores de las UV más suaves.
- Análisis: Periodo y Semáforo a la vista; el resto en «Más filtros».

## 28 · Antecedentes de la llamada, como en un CAD (09-12-2026)

- **Teléfono del que llama** (opcional) en «Nuevo procedimiento»: avisa si ese número ya llamó en los últimos 90 días. Se guarda en 9 dígitos y en el detalle se puede llamar con un toque.
- **Enlace para central telefónica IP**: `…/halcones/central?tel=NÚMERO` abre un procedimiento nuevo con el número puesto. Una central IP (3CX, Asterisk u otra) puede abrir esa dirección al entrar una llamada.
- **Historial de la dirección**: procedimientos de los últimos 90 días en el mismo punto (40 m) o con la misma calle y número (hasta 300 m).
- **Notas de alerta del domicilio** («perros sueltos», «acceso por pasaje»): se agregan desde el detalle, aparecen en cada llamada a menos de 60 m y marcan el detalle con «Nota del domicilio». Quedan en la auditoría.
- **Posible duplicado**: al crear, si hay un procedimiento abierto o reciente a menos de 250 m, se puede «sumar la llamada» sin crear otro. Desde el detalle, un procedimiento recibido se puede **unir** a otro: se cierra como duplicado y su llamada queda en el original. Los duplicados no cuentan en el historial.
- Arreglado: el panel de detalle saltaba hacia los mensajes al abrirse.

## 29 · Derivar a otras instituciones (09-12-2026)

- En el detalle de cada procedimiento: botones para derivar a **Carabineros (133), SAMU (131), Bomberos (132), PDI (134) u otra institución**. Las que suelen corresponder a la clave aparecen destacadas (por ejemplo, asalto → Carabineros; accidente → Carabineros y SAMU; incendio → Bomberos y SAMU).
- La ventana arma la **ficha para derivar** (folio, clave y prioridad, dirección con UV, enlace de ubicación, relato y unidades municipales en el lugar) para leerla por teléfono o radio, copiarla o abrirla en WhatsApp. El teléfono del que llamó solo se incluye si la Central lo marca.
- Al registrar queda: institución, medio (teléfono, radio, WhatsApp, correo), hora, referencia (n.º de parte o quién recibió) y nota. Aparece en el detalle, en la bitácora del turno, en la auditoría y en la ficha PDF de Análisis; las unidades en el procedimiento reciben «Central avisó a Carabineros» en su chat.
- Análisis: nueva tarjeta «Derivaciones a otras instituciones» en el panel de jefatura, con la mediana de tiempo desde la llamada hasta el aviso.

## 30 · Inicio con más color e ilustraciones nuevas (17-12-2026)

- Cada módulo tiene su color: Central azul, Patrullero ámbar, Mapa en vivo esmeralda y Análisis violeta.
- Ilustraciones nuevas, con degradados y luces: sala de la Central de noche con el muro de pantallas, móvil municipal al atardecer con balizas encendidas, plano de la comuna con UV de colores y móviles, e informes con barras, tendencia, mapa de calor y lupa.
- Entrada animada e ingreso sobre fondo azul noche con el halcón blanco y el ala cian. «¿A qué módulo quieres entrar?» con tarjetas de color y botón «Entrar →».
- Portada azul en el inicio de turno de la Central; encabezado azul y bienvenida ámbar en la app del patrullero.
- Las pantallas de trabajo (tablero, mapa, análisis) mantienen el estilo grafito y acero para no distraer.

## 31 · Imagen corporativa: ingreso, fondos y modo claro / oscuro (17-12-2026)

- **Ingreso** según el diseño «Halcones en ciudad inteligente»: ciudad de noche a los lados, logo con halo, tarjeta de vidrio con correo y contraseña, botón con flecha y los tres módulos al pie. Mantiene la cinta «Modo demostración» y las cuentas de ejemplo bajo «Usar una cuenta de demostración».
- **Entrada animada** cada vez que se abre el ingreso (estelas, destello sobre el logo, subtítulo y «Demo»).
- **Elegir módulo** con las cuatro imágenes corporativas: sala de monitoreo → Central, halcón con cámara y móvil → Patrullero, plano con pines → Mapa en vivo, panel de gráficos → Análisis.
- **Fondos de tablero** por sistema, en versión clara y oscura (Central, Patrullero, Mapa en vivo, Análisis y Configuración para Ajustes, Claves y Turnos). Barra superior con la franja corporativa de cada sistema.
- **Modo claro / oscuro**: botón sol / luna en la barra superior y en la app del patrullero; se recuerda en el navegador y vale para los tres sistemas. El mapa sigue claro para leer bien las calles. En el patrullero, el modo noche automático sigue funcionando y usa los mismos colores oscuros.
- Menú lateral en azul corporativo.

## 32 · Mapa y direcciones más precisos, colores por barrio (17-12-2026)

- **Sin Google Maps ni tarjeta:** se decidió seguir con mapas gratuitos (OpenStreetMap). El botón «Google Maps / Waze» del patrullero abre la ruta con las coordenadas exactas y no necesita clave.
- **4.227 direcciones reales de Conchalí** (calle, número y punto de la casa) descargadas de OpenStreetMap y embebidas (`scripts/direcciones-osm.mjs` → `geo/direcciones-osm.ts`). El buscador: número exacto si existe; si no, interpola entre casas del mismo lado (par/impar) o usa el número vecino, e informa la **precisión en metros** («Entre el 4998 y el 5022 · precisión ±5 m»). Antes solo había 3 números conocidos en toda la comuna.
- **Lugares con nombre** (colegios, SAPU, bancos, farmacias) se encuentran escribiendo su nombre. Un clic sobre una casa conocida da «calle número».
- **Mapa base «liberty»** de OpenFreeMap: calles con jerarquía de colores, edificios y números de casa al acercarse. El color de las UV queda debajo de las calles y se aclara al acercarse.
- **Mapa en vivo:** el buscador ahora también encuentra direcciones, esquinas y lugares; al elegir una, marca el punto y acerca a nivel de casa.
- **Colores por barrio:** las 48 UV llevan el color de su barrio (7 colores: Central azul, Vivaceta-Barón verde, Balneario celeste, El Cortijo ámbar, Vespucio Oriente violeta, Sur rosado, Juanita Aguirre verde azulado). La leyenda muestra los 7 barrios.
- **Arreglo:** el modo noche del patrullero se perdía al abrir «Mi turno» (el botón de tema lo pisaba). Ahora `fijarModoNoche` manda mientras está activo.
- Pruebas: 89 de datos y 34 de navegador, todas pasan.

## 33 · Gráficos nuevos y reportes con tipificación automática (17-12-2026)

- **Gráficos nuevos** (`apps/analisis/src/graficos.tsx`): torta con hueco (dona) con total al centro y porcentaje al pasar el mouse; multibarras lado a lado o apiladas; líneas por serie. Las leyendas son botones: muestran u ocultan series y resaltan al pasar el mouse. Rejilla y rótulos legibles en modo oscuro.
- **Panel de jefatura:** «Por barrio» (dona con los colores del mapa) y «Gravedad por barrio» (rojo, amarillo y verde por barrio).
- **Nueva pantalla «Reportes y tipificación»** (`/analisis/reportes`): filtros por tipo de reporte, tipificación, barrio, unidad vecinal, halcón y texto de la observación; indicadores (con novedad, novedad más frecuente, barrio con más novedades, sin clasificar); dona por tipificación y por tipo; multibarras de novedades por barrio y tipo por barrio; tendencia (por semana si el periodo pasa de 3 semanas); reportes por halcón; tabla con las etiquetas (al tocarlas filtra) y **Exportar a Excel** (CSV con «;» y tildes).
- **Tipificación automática sin IA** (`packages/datos/src/tipificacion.ts`): 19 categorías con palabras clave (sin tildes, plurales y raíces con «*»). En reportes de procedimiento también usa el nombre de la clave. Jefatura, administración y analistas pueden agregar palabras propias desde «Palabras clave» (por ahora se guardan en el navegador; con la base de datos quedarán para todos).
- Observaciones ficticias más variadas en los datos de ejemplo.
- Pendiente: integrar el formato de planilla que entrega el municipio para exportar con esas columnas.

## 34 · KPI, planilla de transcripción y estados propios del patrullero (18-12-2026)

- **KPI del Panel:** cada indicador compara con el periodo anterior (verde si mejora, rojo si empeora); tablas «Tiempos por turno, barrio y móvil» y «Carga de trabajo y patrullaje preventivo» (por móvil o patrullero; % del turno libre de procedimientos). Ambas también en el informe PDF. Cálculos en `packages/datos/src/kpis.ts`.
- **Planilla de transcripción** (archivo de la Central `TRANSCRIPCION_actualizada_2026.xlsx`): listas oficiales en `planilla-listas.ts` (4 tipos de ingreso con sus tipos de reporte, 8 categorías con 66 tipos de procedimiento, 19 lugares, estados, resolución). **No** se copiaron los nombres de funcionarios de la hoja «Datos» (datos reales).
- **Turnos renombrados a A-1, B-1 y N-1** (como la planilla). Horarios sin cambios hasta que la municipalidad los confirme. **Rango horario** supuesto: madrugada 00–06, mañana 06–12, tarde 12–20, noche 20–24.
- **Central:** «Datos de la planilla» en Nuevo procedimiento (el tipo de procedimiento se sugiere por la clave; vecino con nombre, RUN y teléfono como dato reservado) y bloque «Planilla» en el detalle con estado (solucionado / pendiente / transferido a…) y resolución. Cada cambio queda en la auditoría.
- **App del patrullero:** los reportes traen la planilla propuesta según el tipo (preventivo, punto estático, servicio especial o procedimiento).
- **Estados propios del patrullero:** colación, servicio especial (con el tipo de la planilla), combustible/taller y trámite en cuartel. La Central recibe el aviso, los ve en la flota y en Móviles, no los propone para despachar y puede asignarlos o dejarlos disponibles (también desde la lista de unidades al despachar).
- **Análisis › Planilla de transcripción:** una fila por atención (Central, terreno, reportes y planillas anteriores) con filtros por todas las columnas, indicadores, donas, barras y multibarras; **Exportar a Excel con el formato oficial** (una hoja por mes, 19 columnas; sin datos del vecino si el rol no puede verlos) e **Importar planilla** llena (no repite filas ya importadas).
- Migración `0006_planilla_y_estados.sql` para el servidor. Pruebas: 107 de datos y e2e nuevas en `test_planilla.py`.

## 35 · Cierre de turno, alarma de apoyo para toda la flota y sirena (21-12-2026)

- **Cierre de turno (app del patrullero):** el checklist viene en secciones desplegables cerradas (Estado del móvil, Equipamiento, Otros accesorios) con un resumen («Todo en orden», «Faltan: botiquín»). El motivo por el que no se puede cerrar aparece junto al botón (falta el km, km menor al inicial, procedimiento activo con botón «Ir a mi procedimiento») y los errores ya no quedan escondidos arriba del formulario. Si el km inicial estaba mal escrito, se puede cerrar igual marcándolo; queda anotado en la auditoría.
- **Pedir apoyo:** ahora suena la sirena en el celular de **todos los patrulleros en turno** (no solo en la Central), con pantalla roja, distancia, mapa, Waze y Google Maps. Cada uno responde «Voy en apoyo» (queda enviado y la Central lo ve; si estaba en colación u otra actividad, la deja) o «No puedo ir». Con la app en segundo plano llega como notificación del sistema. Vigencia: 20 minutos.
- **Ventanas en el celular:** usan la altura visible de la pantalla (dvh). Con 100vh la barra del navegador tapaba el pie de la ventana y no se alcanzaba «Cerrar turno y salir»; ahora el pie queda fijo abajo.
- **Sirena:** nuevo sonido de sirena de emergencia (barrido 600–1.450 Hz, Web Audio, sin archivos) para despachos, apoyo y la Central. El audio se habilita con el primer toque en la app (requisito de los celulares). En «Mi turno», botón **Escuchar sirena** además de la prueba con pantalla bloqueada.

## 36 · Módulo Administrador: conectados y agregar personas (28-12-2026)

- **«Personal y accesos» pasa a llamarse «Administrador»** en el menú de la Central (solo administrador).
- **Conectados:** cada sistema (Central, app del patrullero, Mapa en vivo, Análisis) avisa al servidor cada minuto mientras la sesión está abierta y visible. El administrador ve cuántos hay en línea por sistema, desde qué hora y, para quien no está, cuándo se conectó por última vez. Al cerrar sesión deja de aparecer de inmediato; si cierra la app sin salir, a los 3 minutos. Tabla `conexiones` aparte para no llenar la auditoría (migración `0030_conectados.sql`). La ven administración, supervisión y jefatura.
- **Agregar persona:** el administrador crea la cuenta con nombre, correo y/o nombre de usuario, rol y móvil habitual. Queda aprobada al tiro con una contraseña temporal que se muestra una sola vez, con botón para copiar los datos de ingreso. Sin correo, ingresa con el nombre de usuario. Función de Supabase `crear-persona` (verifica que quien llama sea administrador activo; queda en el registro como «Creó la cuenta»).
- Pruebas: `conectados.test.ts` (en línea, salida, hace cuánto).

## 37 · Dirección nueva: sistema-halcones.vercel.app (28-12-2026)

- La plataforma ahora responde en **https://sistema-halcones.vercel.app** (principal). Las direcciones anteriores siguen funcionando (`proyecto-halcones.vercel.app`, y también `halcones-cl` y `halcones-conchali`).
- Supabase: Site URL `https://sistema-halcones.vercel.app/halcones/` y direcciones de retorno permitidas para `sistema-halcones` y `proyecto-halcones` (antes estaba en `localhost:3000`, y los enlaces del correo de confirmación no funcionaban).
- Funciones `ingresar-usuario` y `crear-persona`: aceptan las direcciones nuevas. Los datos de ingreso que copia el administrador traen la dirección nueva.

## 39 · La Central no veía al patrullero · íconos del mapa encimados (28-12-2026)

- **Causa:** en la tabla de la operación (`entidades`) quedaron 73.362 reportes de la Planilla central de todo el año (subidos desde una copia local de un equipo de Administración). La carga inicial de cada app pedía todo por páginas con «offset»; las del final pasaban el tiempo máximo (errores 500/521), la app nunca terminaba de conectarse y el turno del patrullero no llegaba a la Central.
- **Arreglo:** la operación no carga ni sube reportes de la planilla (viven en el archivo de Análisis, donde están todos). La carga inicial pide solo lo vigente y sin planilla: ~100 registros en 0,25 s. La copia local de cada equipo también los quita. No se borró nada del servidor.
- **Mapa de la Central:** los íconos de lugares y puntos fijos que caen casi en el mismo punto se abren en abanico según el zoom, en vez de quedar uno encima del otro (`packages/mapa/src/separar.ts`).
- Pruebas: `separar.test.ts`; e2e de Central, patrulla, mapa punto a punto y rango horario.
