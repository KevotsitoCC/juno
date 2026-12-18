# Arquitectura de JUNO

## Principios
- **Un solo mundo 3D.** Las vistas (Mercado, Cajero, Manage) no crean escenas: cambian
  el encuadre de cámara, qué paredes se bajan (cutaway) y qué ayudas se muestran.
- **Sistemas desacoplados.** Se comunican por `EventBus` (`game.events`). Ej.: `view:changed`.
- **Modelos sustituibles.** Todo mueble se crea con `ModelLibrary.create(tipo)`.
  Los muebles siguen siendo provisionales; productos y clientes ya usan los GLB del equipo (ver "Etapa 3").
- **Datos separados de la lógica.** Productos y distribución en `src/data/`.

## Carpetas (`src/`)
| Carpeta | Contenido | Estado |
|---|---|---|
| core/ | Game (bucle), Renderer, EventBus | Etapa 1 |
| world/ | Escena, luces, entorno exterior, materiales, ModelLibrary + placeholders | Etapa 1 |
| building/ | Estructura fija (Store), letrero en canvas, Grid, capa de muebles | Etapa 1 |
| camera/ | CameraRig (transiciones) y presets por vista | Etapa 1 |
| views/ | BaseView, Market/Cashier/Restock/ManageView, ViewManager (conexiones) | Etapas 1 y 9 |
| ui/ | HUD (navegación) y estilos | Etapa 1 |
| data/ | products.js, customerTypes.js, money.js, storeLayout.js, gameConfig.js | Etapas 1–3 |
| npcs/ | Clientes, fila, rutas | Etapa 2–3 |
| cashier/ | Cobro: Checkout, CashierInput, cashierProps, PrepStation (animaciones) | Etapas 3 y 9 |
| inventory/ | Inventory (secciones y bodega), Supplier (pedidos y cajas), StockInput (clics) | Etapa 4 |
| economy/ | Wallet (dinero), Pricing (precios), Reputation | Etapas 4–6 |
| cleaning/ | Trash (basura en el piso) | Etapa 6 |
| customization/ | BuildMode (mover/girar muebles) | Etapa 8 |
| restock/ | Vista Reponer: paradas frente a cada mueble, cajas flotantes y animación | Etapa 9 |
| player/ products/ audio/ | README con su propósito | Futuras |

Fuera de `src/`: `tools/blender/store_kit.py` genera el kit de muebles (Etapa 10).

## Convenciones para modelos de Blender (GLB)
- 1 unidad = 1 metro, base en y = 0, centrado en su huella, **frente hacia +Z**.
- Huella en celdas de 1 m (ver `footprint` en `world/models/ModelLibrary.js`).
- Exportar a `public/models/`, fuentes `.blend` en `assets/blender/`.

## Coordenadas de la tienda
Origen en el centro del piso; +Z hacia la calle; exterior 16 × 12 m; Grid interior 15 × 11 celdas.
Rotación en el Grid: 0 = +Z, 1 = +X, 2 = −Z, 3 = −X.

## Ajustes rápidos
- Encuadres de cámara: `src/camera/cameraPresets.js`
- Medidas, puerta y ventanas: `src/building/storeConfig.js`
- Muebles iniciales: `src/data/storeLayout.js`

## Cámaras y vistas
- **Mercado:** desde la banqueta de enfrente, elevada; techo visible.
- **Cajero:** primera persona en la caja. Gira (estilo FNAF) entre `CASHIER_LOOKS`:
  Mostrador ↔ Cafetera y microondas. Voltea con hover en los bordes, clic/tacto o teclas ← → / A D.
  Para agregar un punto de vista, añadir una entrada en `src/camera/cameraPresets.js`.
- **Manage:** panorámica alta, sin techo, pared trasera bajada y Grid visible.
- `CameraRig` interpola posición (línea recta o ruta) y orientación (slerp).
- Transiciones en `src/camera/cameraTransitions.js`:
  - Mercado ↔ Cajero: **shader** de puntos (`ScreenTransition.js`); la cámara cambia con la pantalla cubierta.
  - Cajero ↔ Manage: **alejamiento** en curva mirando la caja (`lookPath`), donde irá el personaje.
  - Mercado ↔ Manage: movimiento directo.
- `CASHIER_SPOT` (cameraPresets.js) marca dónde se colocará el personaje del jugador (aún sin modelo).

## Etapa 2 — Día y clientes
- `world/DayCycle.js`: hora del juego (8:00–22:00), abrir/cerrar, velocidad x1/x2/x3 e iluminación por hora.
  El tiempo solo corre con el mercado abierto; a las 22:00 cierra solo y se ofrece empezar el día siguiente.
- `npcs/`:
  - `CustomerManager.js`: llegadas según la hora, rutas, puerta automática, fila y salida.
    Las celdas de la puerta, la fila y la zona de personal están en su constante `LAYOUT`.
  - `Customer.js`: una visita (llega → busca productos → fila → caja → sale). Si espera demasiado en la caja, se va.
  - `NavGrid.js` + `pathfinding.js`: celdas caminables a partir del Grid de muebles y rutas A* suavizadas.
  - `CheckoutQueue.js`: fila de la caja. `shoppingTargets.js`: desde dónde se toma producto de cada mueble.
- Balance (horarios, frecuencia de llegadas, paciencia, fila): `src/data/gameConfig.js`.
- UI: `ui/ClockWidget.js` (reloj), `ui/ViewActions.js` (abrir/cerrar, resumen del día), `ui/Notices.js` (avisos).
- Pendiente: los clientes no chocan entre sí (pueden atravesarse al salir de la fila).
- Eventos: `customers:left` (motivo: served, impatient, queue_full…), `market:status`, `day:start`.

## Etapa 3 — Modelos, tipos de cliente y caja (2026-12-14)
### Modelos del equipo
- `tools/import-models.mjs` (Node, sin dependencias): copia los GLB de productos a `public/models/products/<id>.glb`,
  saca la textura compartida a `palette.png` (18.9 MB → 0.9 MB) y copia `Personaje.glb` a `public/models/characters/customer.glb`.
- `world/models/Assets.js`: carga todo una vez al iniciar (pantalla de carga en `main.js`). Si un modelo falla, se usa el provisional.
- `world/models/productFill.js`: llena repisas con `InstancedMesh` (un dibujo por pieza de producto, no por unidad).
  Qué productos lleva cada mueble: campo `products` en `data/storeLayout.js`. Los clientes buscan ahí.
- Cliente: `Personaje.glb` clonado con `SkeletonUtils`, animaciones Idle/Walk mezcladas, escala 1.5 m,
  girado 90° (el modelo mira a −X) y teñido con el color de su tipo.
- No integrados aún: `PROTA.fbx`/`oVETH.fbx` (falta la textura KATITOTEXT.png) y `Cuchitril.fbx` (uso por definir).

### Catálogo y tipos de cliente
- `data/products.js`: precios del mercado del documento; precio de venta inicial = precio del mercado;
  costo provisional = 70 %. Calentables (pizza, maruchan, hot dog) con `storage: 'prep'`: aún no se venden en estantes.
- `data/customerTypes.js`: Agresivo (rojo), Desconfiado (morado), Fiel (azul), Impulsivo (naranja),
  Indeciso (amarillo), Silencioso (blanco). Ajustan paciencia, tiempo frente al estante, productos extra,
  honestidad (devolver cambio de más) y frases.

### Caja: Atender y Cambio
- `cashier/Checkout.js`: fases `idle → bagging → paying → settling`. Productos 3D sobre el mostrador,
  bolsa de papel, charola y cajón del dinero (todo hijo del mostrador: si el mostrador se mueve, lo siguen).
- `cashier/CashierInput.js`: raycast solo contra lo interactivo; arrastre sobre el plano de la cubierta.
- `camera/cameraPresets.js` → `CASHIER_DRAWER_LOOK`: mirar abajo al cajón (`CashierView.tilt`). Al abrir el cajón,
  el pago del cliente pasa de la charola a la caja.
- `data/money.js`: denominaciones (1, 2, 5, 10, 20, 50, 100, 200, 500), con cuánto paga el cliente
  (redondea a 10/50/100…) y umbral de "falta poco" (≤ $5 o 10 % del cambio).
- Reacciones: exacto → agradece · falta poco → "Pensé que era más" · falta mucho → "Ratero" (se va enojado) ·
  de más → según su honestidad lo devuelve o se va sin decir nada y más rápido (pérdida del día).
- Mientras lo atiendes, la paciencia baja al 25 %.
- UI: `ui/CheckoutPanel.js` (ticket, pago, cambio en la mano; no muestra el cambio a dar),
  `ui/SpeechBubbles.js` (globos), `Caja hoy` en la barra superior y resumen al terminar el día.
- La caja del cambio es infinita y no cuenta. `checkout.stats.cash` = cobrado − cambio entregado.
- Eventos: `checkout:changed`, `checkout:stats`, `checkout:sale`, `checkout:drawer`, `customer:say`.

## Etapa 4 — Inventario y estantes (2026-12-14)
- `world/models/productFill.js`: cada repisa se divide en **secciones** (2 por repisa) con un producto.
  La capacidad = cuántos modelos caben; cada unidad es un modelo. `setSectionQty` cambia cuántos se ven
  (`InstancedMesh.count`, ordenados del frente hacia atrás); `setSectionProduct` reconstruye la sección.
- `inventory/Inventory.js`: existencias por sección (`<mueble>:<n>`) y bodega. `take`, `restock`, `restockFurniture`,
  `setProduct` (valida el tipo de mueble con `STORAGE_TYPES`). El día 1 empieza con todo lleno y la bodega vacía.
- Clientes: eligen productos que la tienda maneja; van a una sección con existencias (si está agotado en toda la tienda,
  van a su lugar y no lo encuentran: `inventory.missed`, motivo de salida `no_stock`).
- `economy/Wallet.js`: dinero inicial y paquete en `ECONOMY_CONFIG` (`data/gameConfig.js`). Entra lo cobrado menos el cambio;
  salen los pedidos.
- `inventory/Supplier.js`: pedido pagado al costo; por ahora llega al instante en cajas con etiqueta, en la banqueta.
- `inventory/StockInput.js`: clic en cajas (Mercado) y en muebles (Manage, con marco de selección). Para el paso
  del mouse usa `Box3` por mueble, no la geometría.
- UI: `ui/OrderPanel.js` (pedido), `ui/ShelfPanel.js` (ficha del mueble), `Dinero` en la barra superior,
  `Reponer toda la tienda` en Manage y el resumen del día con pedidos y productos no encontrados.
- Eventos: `inventory:changed`, `inventory:missed`, `wallet:changed`, `supplier:delivered|received|changed`, `manage:select`.
- Pendiente: cambiar precios de venta, tiempos de entrega y varios proveedores, guardar la partida.

## Etapas 5 a 8 (2026-12-14)
Orden de trabajo: F (economía y partida) → C (reputación y limpieza) → E (preparación y caja) → D (personalización).

**Etapa 5 — Economía y partida**
- `data/suppliers.js`: proveedores con `costFactor` y `delivery` ('now' | 'next_day'). `Supplier.order(lines, supplierId)`;
  los pedidos del día siguiente se guardan en `pendingOrders` y se entregan en 'day:start'.
- `economy/Pricing.js`: precio por producto (de $1 a `maxPrice` = 2 × mercado). 'prices:changed'.
  `CustomerManager.takeProduct` devuelve 'ok' | 'missing' | 'expensive' (arriba del 5 % del mercado puede dejarlo).
- `core/SaveGame.js`: localStorage 'juno-save-v1'. Guardado automático (agrupado 0.8 s) en eventos clave y al cerrar la pestaña.
  Al cargar, el mercado queda cerrado y sin clientes. `reset()` borra y recarga.

**Etapa 6 — Reputación y limpieza**
- `economy/Reputation.js`: 0–100, `REPUTATION_CONFIG` en gameConfig. `spawnFactor` multiplica el tiempo entre llegadas.
- `cleaning/Trash.js`: piezas sueltas (geometrías compartidas), `TRASH_CONFIG`. Se limpian en Manage (StockInput, clic o arrastre).
- Molestias por tipo (`CustomerManager.checkDislikes`, `DISLIKE_CONFIG`): sucio/desorden, mucha gente, mucha variedad, sin ofertas.
- Mystery Shopper: uno al día como máximo (`MYSTERY_CONFIG`); `Checkout._mysteryReport` → 'mystery:report'.

**Etapa 7 — Preparación y preguntas**
- Productos con `prep: { device, seconds }` (microwave · water · coffee). El café tiene `noStock`.
- `Customer.orders`: se piden en la caja; `Checkout.prepare(device)` con zonas de clic en el mueble de atrás (`PREP_DEVICES`).
  No se cobra hasta que todo esté embolsado y nada se esté preparando.
- `data/questions.js`: preguntas y respuestas; `Checkout.answer(i)` → 'checkout:answer' { good }.

**Etapa 8 — Personalización**
- `FurnitureLayer.move()` / `syncObject()`; `customization/BuildMode.js` valida que quepa y que desde la puerta se llegue
  a la fila y al frente de cada mueble con productos. Luego `CustomerManager.refreshLayout()` y `StockInput.invalidate()`.
- `building/StoreSign.js`: diseño base (`options`) + capa de dibujo (`paint`); `ui/SignEditor.js` edita una copia y la aplica.

Corrección: un cliente con ruta vacía (dos productos del mismo mueble) se quedaba parado; ahora sigue (`Customer.update`).

## Etapa 9 — Orientación, vista Reponer y preparación (2026-12-14)
- **Vistas:** Mercado (1) · Cajero (2) · Reponer (3) · Manage (4). `views/ViewManager.js` define `LINKS`: qué vista conecta con cuál.
  Manage solo desde Mercado; Cajero ↔ Reponer por dentro. Las pestañas que no conectan se ven apagadas y avisan al hacer clic.
- **Transiciones:** `BaseView.customTransition(previous)` permite rutas calculadas al momento. Cajero ↔ Reponer usa un arco
  por encima de los muebles (`restock/restockStops.js → arcPath`); Mercado → Manage sube por encima del techo (`cameraTransitions.js`).
- **Reponer:** `restock/restockStops.js` calcula una parada por cara de mueble con productos (las góndolas tienen dos),
  solo si hay piso libre enfrente, ordenadas en círculo. `restock/RestockMode.js` pone las cajas flotantes y etiquetas,
  detecta clics (cajas o la repisa, con Box3) y anima: la caja vuela a la repisa y las unidades aparecen una por una.
- **Preparación:** `cashier/PrepStation.js` anima el mueble de atrás con las piezas que deja `createBackCounter()` en `userData.prep`
  (puerta y plato del microondas, pantalla con canvas, chorros, luces, vapor con sprites). Los pedidos pasan por
  `waiting → cooking → ready → done`; en `ready` el cajero hace clic para sacarlo y vuela al mostrador.
- **Orientación:** caja registradora girada 180° (teclado y pantalla hacia el cajero), banca con el respaldo hacia la tienda,
  postes con el brazo hacia la calle. Nombres de muebles compartidos en `data/furnitureLabels.js`.

## Etapa 10 — Muebles y local low poly con texturas gastadas (2026-12-14)
El equipo eligió el estilo **B · low poly con texturas gastadas**. Ya está aplicado a todos los muebles, al local y a la calle.
- **Cómo se hacen:** `tools/blender/store_kit.py` (Blender 5.1 sin ventana, solo numpy). No se descarga nada: las texturas se pintan con código.
  - **Kit de muebles** → `public/models/furniture/store_kit.glb` (~0.65 MB): góndola, refrigerador, mostrador con caja, mueble de
    preparación, estante de papitas, bote de basura, banca, maceta, tarima con cajas y caja de cartón suelta.
    Todos comparten una textura (atlas de 2048×3072, cuadros de 512 px). Las caras largas se cortan por metro para que la
    textura se repita sin estirarse. Vista previa del atlas: `tools/blender/store_kit_atlas.jpg`.
  - **Superficies** → `public/textures/*.jpg` (~230 KB): piso de azulejo de 1 m, yeso, pintura, concreto, asfalto, pasto,
    plástico de aparato y papel kraft. Las neutras (yeso, pintura, concreto, plástico) se tiñen con los colores de `PALETTE`.
- **Para regenerar:** `"C:\Program Files\Blender Foundation\Blender 5.1\blender.exe" -b --factory-startup --python tools/blender/store_kit.py -- public/models/furniture`
- **En el juego:**
  - `Assets` carga el kit y las superficies una vez, antes de armar el mundo.
  - `placeholders.js` usa `Assets.kitPiece(nombre)` y, si no existe, el modelo provisional. Repisas, vidrios, productos y
    los aparatos animados (microondas, cafetera, garrafón) siguen en código con las mismas medidas.
  - `world/surfaces.js`: `surface(nombre, tinte)` y `meterBox()` (caja con UV en metros, la textura sigue continua entre piezas).
    Los usan `Store.js` (piso, paredes, fachada, marcos, techo), `Environment.js` (pasto, banquetas, calle, postes),
    los aparatos de preparación (`surfaceBox('plastic', …)`, mismas piezas animadas) y la bolsa del cajero (papel kraft).
  - Árboles y arbustos: `meshUtils.facetColors()` da un tono distinto a cada cara (colores por vértice, sin textura).
- **Falta:** clientes y productos (son modelos del equipo).

## Etapa 11 — Lista del equipo y capa educativa (2026-12-14)
### Cambios pedidos por el equipo
- **Clientes al revés:** el GLB camina hacia su +X; `GLB_FACING = -π/2` en `npcs/Customer.js` lo deja mirando a +Z.
- **Letrero:** `StoreSign` con textura de desgaste (`makeWear`, solo en 3D), marco y 3 lámparas. Texto centrado.
  El editor (`.hud-sign`) quedó centrado en la pantalla.
- **Abierto / Cerrado:** `building/OpenSign.js`, placa colgada en la puerta.
  - Clic en la vista Mercado = abrir o cerrar (o empezar el día siguiente).
  - Se voltea con un vaivén al cambiar `'market:status'`.
- **Reloj:** corre aunque el mercado esté cerrado (`DayCycle`). Solo se detiene con `pause(motivo)` (tutorial) o al terminar el día.
- **Reponer toda la tienda:** cuesta de 2 a 3 h de reloj sin ventas (`ECONOMY_CONFIG.restockAllHours`, `DayCycle.skip()`).
- **Límite por reputación:** el mayorista vende máximo `dailyUnits.base + perRep × reputación` unidades al día.
  Están en `Supplier.dailyLimit` y `remainingToday`, se guardan en `boughtToday` y se ven en `OrderPanel`.
- **Frutas y verduras:** mueble nuevo `produce_stand` (kit de Blender, mimbre = cuadro 21, pizarrón = 22).
  - 2 escalones × 3 canastas. Cada canasta es una sección y se repone a mano en Reponer.
  - Los productos con `storage: 'produce'` solo van ahí.
  - En partidas viejas, la fruta que estaba en estantes regresa a la bodega (`Inventory.loadSection`).
- **Acomodo en estantes:**
  - `productFill` gira y corre cada pieza un poquito, de forma estable.
  - Las canastas (`def.heap`) apilan la fruta en montón.
  - `building/PriceTags.js` pone etiquetas de precio en el filo de cada sección (amarillas = oferta).
    Hay un lienzo y un Mesh por mueble, y se actualizan con `'prices:changed'`.
- **Pantalla de la caja:** `cashier/RegisterScreen.js`, LCD con TOTAL / PAGÓ / CAMBIO.
  En "modo reto" (`Settings.showChange = false`) dice "¿?" y el jugador calcula el cambio.
- **Café en mano:** el café se queda del lado del cliente y `Customer.holdItem()` lo pega al hueso de la mano derecha al irse.
- **Preparación más dinámica:**
  - `'prep:started' / 'prep:capping' / 'prep:ready'` mueven la cámara: `CashierView._focusDevice` se acerca al aparato.
  - `CameraRig.shake()` da un temblor con el "¡Ding!".
  - El vaso de café se llena poco a poco y al final le cae la tapa (`PrepStation.cap`).
- **Cursor de manita:** `ui/cursors.js` (SVG en línea): señalar, abierta para agarrar, cerrada al arrastrar.
- **Filtro pixel art:** `core/PixelArt.js`.
  - El mundo se dibuja a 1/4 de resolución (más ligero) y se amplía sin suavizar, con paleta reducida y tramado leve.
  - La interfaz HTML no se pixela.
  - Se prende o apaga en Mercado → "Filtro pixel art" (`Settings.pixelArt`).
- **Interfaces ilustradas:** `ui/illustrations.js`, dibujos SVG hechos en código (sin archivos externos). Están en:
  - el panel de cada vista;
  - los botones de vista;
  - Dinero y Reputación;
  - los encabezados de las ventanas.

### Capa educativa (convocatoria LUDOUTT, ver `docs/CONVOCATORIA_LUDOUTT.md`)
- `edu/Ledger.js`:
  - números del día: ventas, costo de lo vendido (`checkout.stats.cost`), ganancia, margen y flujo de caja;
  - 3 metas por día, fijas para cada número de día;
  - historial de días, que se guarda en la partida (`history`);
  - un consejo según el resultado.
- `edu/concepts.js`: 12 conceptos que se desbloquean con eventos del juego. Se guardan en `Settings.concepts`.
- `ui/Notebook.js`: **Libreta del emprendedor** (botón "Libreta" o tecla **L**), con Metas de hoy, Tus números (gráfica) y Conceptos.
- `ui/DaySummary.js`: cierre del día con estado de resultados, metas y consejo. Desde ahí se empieza el día siguiente.
- `ui/Tutorial.js`: 6 pasos la primera vez. Los de lectura pausan el reloj. Se puede saltar y repetir desde la libreta.
- `core/Settings.js`: preferencias del jugador aparte de la partida (`juno-settings-v1`): showChange, pixelArt, tutorialDone, concepts.

## Etapa 12 — Café del documento JUNO 2D, escáner, noche y colonia (2026-12-14)
- **Café a mano** (`cashier/CoffeeStation.js`, documento "JUNO 2D", 2. Café). Reemplaza el café de un clic (autorizado por el equipo).
  - Desde el mueble de atrás, clic en la cafetera (o **S**) acerca la cámara: `CashierView.coffeeMode`, look `'coffee'`. **W** o los bordes salen.
  - Pasos: vaso de la pila → rejilla (encaja solo) · mantener presionado NEGRO o LECHE · accesorios (tapa, palito, protector) ·
    arrastrar el vaso al borde de la pantalla → `carryToCounter()` voltea al mostrador con el vaso en la mano → soltarlo en el mostrador.
  - Llenado: `COFFEE_POUR` (2.6 s de chorro para llegar al borde; al soltar sigue 1.3 s frenando).
  - `gradeCoffee()` revisa: muy poco (< 30 %: no lo paga, se tira y va a `stats.waste` → "Café tirado" en la libreta), poco,
    hasta el borde o derramado, tipo equivocado o mezclado, y accesorios que pidió y faltan. `'coffee:served'` mueve la reputación.
  - Productos: `cafe` (negro) y `cafe_leche`. Lo que pide cada cliente: `COFFEE_CONFIG.wants`.
- **Escáner:** `cashier/counterProps.js` (`createScanner`) entre los productos y la bolsa.
  Cada producto se pasa por encima (bip y luz verde) antes de embolsarlo; sin escanear rebota. La caja muestra SUBTOTAL mientras tanto.
  Sonidos sintetizados en `audio/sfx.js` (Web Audio, sin archivos).
- **Noche:** `Lighting.setNight()` enciende 4 luces puntuales del techo (siempre existen; de día valen 0, sin recompilar shaders).
  `DayCycle` emite `'day:light' { night }` de 18:30 a 21:00; también brillan las lámparas (`Store.setNight`) y los vecinos.
- **Cierre:** a la hora de cierre todos los clientes salen (`CustomerManager._closeTime`). Cada uno que seguía dentro del local
  resta `REPUTATION_CONFIG.deltas.closingPerCustomer` (−1.5) y sale un aviso.
- **Mirada libre en la caja:** `CameraRig.setLookOffset()` gira la cámara hasta ±24° / ±9° siguiendo al mouse.
  Las zonas de los bordes son más angostas y voltean tras 0.28 s con el mouse encima (`TURN_DWELL_MS` en `ui/HUD.js`).
- **Monedas legibles con pixel art:** monedas más grandes y letreros `$valor` en cada compartimento del cajón (`createDenominationLabel`).
- **Colonia de fondo:** `world/Neighborhood.js`, siguiendo el plan de progresión por zonas.
  - Locales vecinos enfrente y a los lados (panadería, farmacia, tortillería, papelería, ferretería, estética, fonda, lavandería).
  - Un local **EN VENTA**: guiño a las tiendas que se podrán comprar después.
  - Edificios del centro al fondo. Las ventanas se encienden de noche.

## Etapa 13 — Tijuana y ambiente (2026-12-14)
- **Calentables sin existencia:** los clientes piden pizza, hot dog o maruchan aunque no haya en la bodega
  (`CustomerManager._pickOrders`). En `Checkout._begin` se quitan del pedido, cuentan como producto que faltó
  (`inventory.missed`), restan `deltas.prep_missing` de reputación y sale un aviso. Si solo venía por eso, se va.
- **Cajas de ejemplo de la banqueta:** se quitó la decoración `crates-1` de `storeLayout`. Las cajas reales del proveedor siguen llegando.
- **Modelos del equipo optimizados:** `tools/blender/optimize_glb.py` reduce las texturas (máx. 512 px) y las guarda en WebP.
  El arco bajó de 9 MB a 51 KB y la burrocebra de 9.5 MB a 1.2 MB. Quedan en `public/models/world/`.
- **Arco de Tijuana:** `world/Landmarks.js`, al fondo detrás del centro. Se carga aparte; si falla, no pasa nada.
- **Burrocebra:** `npcs/Burrocebra.js`. Pasa caminando por la banqueta (z = 9.6) con su animación "Caminar".
  Probabilidad `BURRO.chancePerMinute` = 1/1500 por minuto de juego, de 9:00 a 19:00 (≈ una vez cada 2 días).
  El modelo se descarga la primera vez que pasa. Para probar: `window.__JUNO__.burrocebra.spawn()`.
- **Cielo:** `world/Sky.js`: domo con degradado (horizonte = color de `DayCycle`), sol y luna (sprites), estrellas de noche,
  10 nubes que avanzan y parvadas de pájaros cada 14–40 s de día (`sky.spawnFlock()` para probar).

## Etapa 14 — Dirección de arte: Tijuana con personalidad (2026-12-15)
Referencia del equipo: el pixel art 3D de *Lia's Rolling Club* (contornos, sombras de color, texturas marcadas),
pero de día y con paleta de colonia tijuanense: no tan oscuro.
- **Pase de estilo** (`core/PixelArt.js`, siempre activo): contorno lila oscuro en las siluetas (segunda diferencia de la
  profundidad, así los pisos inclinados no se rayan; se desvanece de 45 a 120 m), sombras que tiran a lila y +12 % de color.
  El filtro pixel art sigue siendo opcional encima. Ajustes en `STYLE`.
- **Kit de la ciudad** (`tools/blender/city_kit.py` → `public/models/world/city_kit.glb`, 0.9 MB, cargado por `world/CityKit.js`
  sin detener la pantalla de carga): 6 edificios por pisos (cornisas, ventanas con marco, repisa y cortina, herrería,
  minisplits, balcones, tinacos, castillos con varilla, antenas, letreros DENTISTA / CAMBIO $ / TACOS / LLANTERA),
  3 nubes de base plana con 3 tonos pintados, la gaviota y las piezas para vestir la tienda. Atlas pixel art de 60 px ×4.
- **Tienda**: `Store._dress()` agrega frontón escalonado, pilastras, zoclo en zigzag, toldos de rayas con orilla de ondas,
  carteles HAY HIELO / RECARGAS, medidor de luz, minisplit, cilindro de gas, barda ABARROTES y en la azotea tinaco, varillas y antena.
- **Vecinos**: los edificios del centro se cambian por los del kit (hueco para el Arco) y las azoteas de los locales se visten.
- **Gaviotas** (`world/Gulls.js`): aleteo asimétrico con overshoot, puntas con retraso, planeo con anticipación, balanceo.
- **Diálogos** (`ui/DialogBox.js`): caja retro abajo, letra por letra, bip con tono por tipo de cliente (`SFX.blip`).
  `ui/SpeechBubbles.js` ahora solo muestra un globito … sobre quien habla.
- **Celular**: `ui/RotateHint.js` pide girar a horizontal (en Android intenta fijar la orientación; iPhone no lo permite
  desde la web y se explica el bloqueo de rotación). En pantallas bajas la interfaz se encoge (provisional).

### Etapa 14 — segunda vuelta (revisión del equipo)
- **Pixel art más fino**: el tamaño del pixel ya no es fijo (4); se buscan ~380 filas de arte (2–4 px CSS), así los textos y lo lejano se leen.
- **Mundo curvo** (`world/CurvedWorld.js`): el horizonte se cae como en un planeta chiquito. Parche global de `project_vertex`,
  plano en 18 m alrededor de la tienda (clics exactos). Menos niebla (70–175 m), piso de 320 m y calle subdivididos,
  y un anillo de 19 edificios más mirando a la tienda. `JU_FLAT` deja planos estrellas y nubes.
- **Mercado**: la cámara mira un poco más arriba (se ven nubes y gaviotas bajo la barra) y sigue al mouse; hacia arriba gira más.
- **Z-fighting**: near de la cámara 0.05 → 0.1; en el kit, vidrios, cortinas, cortinas metálicas y zoclos separados ≥ 2 cm de la pared;
  se quitó el frontón escalonado (asomaba por la azotea) y el cilindro de gas quedó sobre la banqueta.
- **Taller de rótulos** (`ui/SignEditor.js`): editor del letrero a pantalla completa con fachada en miniatura, herramientas
  (pincel, borrador, sellos ★ ♥ ✦ ● ☀ ➜), latas de pintura, estilos rápidos (Clásico, Neón, Tradicional, Pastel, Fonda, Nocturno).
- En el cajón, la etiqueta "Caja del cambio" ya no se encima con "⌃ Mostrador".

### Etapa 14 — tercera vuelta
- **Textos nítidos con pixel art** (`core/crisp.js`): letrero, precios, pantalla de la caja, billetes, monedas, etiquetas y
  cartelitos marcan su material con `crisp()` (escribe alfa 0). En pixel art la escena se dibuja a 1 px CSS y PixelArt.js
  arma los bloques leyendo el centro de cada bloque; donde el alfa es 0 usa el píxel completo y no aplica tramado.
- **Anti z-fighting automático** (`tools/blender/zfight.py`): al construir cada pieza (store_kit y city_kit) se buscan caras
  en el mismo plano que se enciman y se separa 3 mm la caja más chica. El log de Blender dice cuántas se separaron por pieza.
- **Caja registradora**: más cerca del centro (0.68, 1.01, -0.2), girada hacia el cajero y con la pantalla en un brazo elevado:
  se lee desde la vista del mostrador sin tapar la charola.
- **Bolsa**: `Checkout._fitInBag` gira cada producto (lado largo a lo ancho) y lo encoge si no cabe; ya no atraviesa el papel.
- **Dinero con vida**: hover en el cajón (las piezas se levantan, ondean y suenan: tintineo en monedas, papel en billetes);
  al tomar una pieza, sale con anticipación, sube con rebote hacia el cajero (las monedas giran) y suena. Sonidos sintetizados en `audio/sfx.js`.

## Etapa 15 — Lista del equipo, primera parte (2026-12-15)
- **Manage con cámara orbital** (`views/ManageView.js`): giro (arrastre en piso vacío, clic derecho, Q/E, botones ⟲ ⟳),
  zoom (rueda, pellizco, +/−, botones; 11–30 m). La pared del lado de la cámara se baja sola (`_updateCutaway`).
- **Arrastrar muebles** (`BuildMode._down/_up`): presionar sobre un mueble movible y arrastrar entra al modo mover;
  al soltar se confirma si es válido o regresa con el motivo. El botón "Mover" sigue funcionando igual.
- **Reputación explicada** (`ui/RepCard.js`): tocar la reputación abre la tarjeta (sube / baja / para qué sirve / cambios de hoy);
  cada cambio flota junto a la estrella con su motivo; la primera vez sale un aviso. Motivos en `REP_REASONS`.
- **Recibo de luz** (`Ledger.closeDay`, `ECONOMY_CONFIG.electricity`): gasto fijo diario según refris y cafetera; se cobra
  una vez por día (`wallet.today.bills`, se guarda con la partida) aunque quede saldo negativo. Aparece en el estado de
  resultados ("− Luz", "= Pérdida del día"), en el flujo de caja, en el consejo del día y como concepto "Gastos fijos".
- **Arreglos**: letrero 5 cm delante del borde del techo (z-fighting abajo); la burrocebra va por la orilla de la calle
  (por la banqueta atravesaba el poste); los postes alumbran de noche (foco, cono y charco de luz aditivos, sin luces reales).

## Etapa 16 — La computadora y una interfaz más limpia (2026-12-15)
- **Computadora** (`computer/Computer.js`): escritorio `computer_desk` (kit de Blender) en la celda (13, 4), a la derecha
  del cajero. Nuevo punto de vista `computer` en `CASHIER_LOOKS` (entre mostrador y mueble de atrás). Al abrirla la cámara
  se acerca a la pantalla y se prende **JUNO OS** (`ui/computer/JunoOS.js`): escritorio con iconos pixelados (`osIcons.js`),
  ventanas que se arrastran, barra con dinero, reputación y hora. Apps: `OrderApp` (reemplaza a OrderPanel), `BankApp`,
  `ShelvesApp`, `SettingsApp` (`apps.js`); Plano abre Manage y Libreta abre la libreta. `computer.launch(vista)` abre
  Reponer o Manage; `computer.resume()` regresa a la caja mirando la compu y la vuelve a prender. Eventos `computer:open/close`.
- **Vistas** (`ViewManager` LINKS): desde Mercado solo se entra a la caja; Reponer y Manage se abren desde la compu.
  La barra de arriba solo muestra Mercado y Cajero (`inNav`). Ruta de cámara `cashier>manage` sube por el techo.
- **Sin panel de abajo a la izquierda**: `ViewActions` pone botones grandes abajo al centro (`.hud-dock`) y, en Manage,
  una barra lateral tipo herramienta de la compu (`.hud-rail`).
- **Minimapa** (`ui/StoreMap.js`, SVG): muebles pintados según qué tan llenos están y punto blanco si hay en bodega.
  Lo usan la app Estantes y la vista Reponer (clic = ir a ese mueble).
- **Reponer**: `RestockView._occlude` esconde los muebles entre la cámara y el mueble actual (por eso las paradas ya
  prefieren 2.1 m aunque haya otro mueble enfrente). Refris con puertas con bisagra (`fridge_door_l/_r` del kit) que abren
  con resorte; cada unidad cae con "pop" (`productFill.popUnit`) y sonidito (`SFX.pop`).
- **Cajas del proveedor**: flecha amarilla que rebota encima (`Supplier.update`); al hacer clic la caja se aplasta,
  brinca hacia la puerta y se encoge; las de arriba caen a su lugar.
- **Libreta**: estilo de libreta de verdad (renglones, margen, espiral, separadores, papelitos con cinta) y fuente
  Gochi Hand guardada en `public/fonts` (OFL, sin depender de internet).
- **Burrocebra**: va por el carril de la tienda (z 12) en los dos sentidos.
- **Mayorista en lista** (`OrderApp`): lista + ficha. La ficha usa `ProductViewer` (`ui/computer/ProductViewer.js`): un
  renderer propio de 150 px (pixelado) con las mismas piezas de `Assets.product`, que solo dibuja mientras se ve.
- **Reloj** (`ClockWidget`): reloj de pared en SVG (manecillas), "Día N" y sol o luna según `day:light`.
  Dinero y reputación salen de la barra de arriba (`.hud-money/.hud-rep` ocultos); la tarjeta de reputación se abre
  desde Banco y los "+1 …" salen bajo el reloj. Pantallita del monitor: "★ 50" y "$1,280".
- **Cinemáticas** (`camera/Cinematics.js`): al empezar el día la cámara mira al este y `DayCycle.sunrise(k)` pasa la luz
  de noche a mañana; al abrir por primera vez en el día, acercamiento al letrero de la puerta. Mientras corren: reloj en
  pausa, sin mirada libre y botones escondidos (evento `cinematic:change`).
- **Cierre del día como ticket** (`DaySummary`): impresora arriba, renglones con `SFX.print`; clic = imprime todo.
- Mercado: botón "Entrar a la tienda" (va a la caja).

## Etapa 17 — Comentarios del equipo (2026-12-15)
- **Cobrar con Espacio** (`CheckoutPanel`): hace clic en "Entregar / Despedir" si está disponible.
- **Ticket que se cierra** (`DaySummary`): botón ✕ y `Esc`; el día siguiente se empieza con el botón de Mercado.
- **Manage** (`ManageView`): zoom hacia el punto del piso bajo el mouse (el centro de la vista se mueve dentro de
  `BOUNDS`; al alejarse regresa al centro) e inclinación según el zoom (`PITCH_NEAR` → `PITCH_FAR`).
  `BuildMode`: `Ctrl` y la rueda giran el mueble que arrastras (la rueda no hace zoom en ese momento).
- **Libreta 3D** (`ui/NotebookProp.js`, pieza `notebook_prop`): en el mostrador, clic = `hud.notebook.open()`.
- **Cajones** (`computer/DeskDrawers.js`, pieza `desk_drawer`): el escritorio ya no trae frentes sueltos; dos cajones
  con resorte y 6 "easter eggs" (`EGGS`) que muestran una notita; los encontrados se guardan en `settings.eggs`.
- **Buscaminas** (`ui/computer/MinesApp.js`): 9×9, 10 minas, primer clic seguro, banderita con clic derecho,
  modo 🚩 o dejar presionado. Récord en `settings.minesBest`.
- **Basura y líquidos** (`cleaning/Trash.js`): piezas más grandes con sombra y globitos (sprites) que solo se ven en Manage.
  `spill()` crea un charco con textura de canvas; `scrub()` la borra y lleva la cuenta en una rejilla de 12×12.
  `cleaning/SpillScrub.js`: clic en un charco (Manage) → cámara al charco, cursor de trapo, tallar hasta < 6 %.
  Los charcos cuentan como suciedad y se guardan (`spills` en la partida). `TRASH_CONFIG.spillShare` = 30 %.
- **Arco** (`Landmarks`): 21 m y material dorado (el metal puro sin mapa de entorno se veía negro).
- **Marcas parodia** (`products.js`): solo cambian los nombres; los `id` y modelos siguen igual.
- **Reloj** (`ClockWidget`): aro metálico con degradado, 60 marcas, números 1–12 y manecillas afiladas.

## Etapa 18 — Interfaz limpia, libreta animada y Plano (2026-12-15)
- **HUD**: `.hud-brand`, `.hud-nav` y `.hud-hint` ocultos (las teclas 1/2 siguen). `#ui-root[data-view]` dice la vista actual.
  `.hud-exit` ("Salir", solo en la caja). `.hud-full`: pantalla completa (`requestFullscreen` + intento de
  `screen.orientation.lock('landscape')`), solo si `document.fullscreenEnabled` y en pantallas táctiles/angostas.
  `#ui-root.is-transit` (mientras `screenTransition.active` o `game.cinematic`) esconde toda la interfaz;
  `#ui-root.is-pc` esconde "Salir" y la libreta con la compu abierta.
- **Libreta** (`Notebook`): `usable` = solo en Cajero. Abre con `nb-slide-in`, cierra con `nb-slide-out` (`is-closing`).
  Cambiar de separador: hacia adelante se clona la hoja (`.nb-ghost.is-up`) y se va volando; hacia atrás la hoja nueva
  baja (`.nb-page.is-down`). Versión desde `package.json` (0.18.0). Botón = SVG de libreta (`NOTEBOOK_ART` en HUD).
  Pieza `notebook_prop` rehecha: capas de hojas, 12 aros que abrazan el lomo, liga, separador y lápiz con goma.
- **Secretos** (`DeskDrawers`): la notita se va a los 5 s (+ largo del texto) o al cerrar el cajón (`hideNote`).
- **Minimapa** (`StoreMap`): cada cara (`visual.def.flip`) es una mitad con su color; `data-face` = 'a'/'b'.
  `setCurrent(id, face)` y `RestockView.goToFurniture(id, face)`.
- **Plano** (`ManageView`): capa SVG `.manage-focus` con un hueco = envolvente convexa de las 8 esquinas de la tienda
  proyectadas. Entrada nueva: clic izquierdo en piso = mover (el punto agarrado sigue al mouse), derecho/rueda = girar,
  dos dedos = zoom + giro. `setPointerCapture` y `lostpointercapture`: el arrastre ya no se queda pegado.
- **Diálogos**: `DialogBox.say` manda a `SpeechBubbles.say` (globo de texto sobre la cabeza) todo lo que diga un
  cliente que no está en `atCounter`. Máximo 4 globos.
- **Ticket** (`DaySummary`): ya no se escribe renglón por renglón; el papel completo sale de la impresora en 3 jalones
  (`STEPS` = 66 % → 33 % → 0 % adentro, `translateY`), con sonidito en cada uno. Clic = sale de golpe.
- **Preguntas** (`Checkout.awaitingAnswer` / `needsAnswer()`): con una pregunta sin contestar se bloquean escanear/arrastrar
  (`CashierInput._down`), `prepare`, `takeFromDrawer` y `deliver`; emite `checkout:needAnswer` (la pregunta tiembla + aviso).
- **Cámara**: `deliver()` emite `checkout:delivered`; `CashierView` sube del cajón al mostrador (`tilt(-1)`).
- **Estilo dibujado**: `ui/doodles.js` (puerta, sol, play, alto, lápiz, compu, caja) en los botones; `ClockWidget` es un
  despertador con círculos chuecos (`wobble`), campanitas, números 12/3/6/9 en Gochi Hand; se sacude al pasar el mouse.
  Los íconos de la compu (JUNO OS) siguen en pixel art a propósito.

## Etapa 19 — Reglas de muebles y vista de servicio (2026-12-15)
- **Colocación** (`BuildMode.validate`): `DOOR_ZONE` (6 celdas frente a la puerta) siempre rechaza. Cada cara de un
  mueble con productos (`sidesOf`: dos si es `DOUBLE_SIDED`) debe tener una celda de acceso alcanzable
  (`computeAccessPoints` ahora da `side`). Solo se culpa al mueble que mueves de caras que *antes* estaban libres
  (`_blockedSides`), así una partida vieja con un estante pegado a la pared no bloquea todo. Devuelve `faces` →
  `_arrows`: flechas planas (`depthTest: false`) verdes/rojas por cara.
- **Kit**: `back_counter` con azulejo alto, repisa de sopas y contactos; piezas nuevas `prep_microwave`, `prep_coffee`,
  `prep_stand` y `prep_water`. `createBackCounter` las coloca y solo construye en código lo que se mueve
  (puerta, plato, pantalla, botones, chorros, switch rojo `prep.water.switch`, garrafón). Sin kit: cajas como antes.
- **`ServiceStation`** (`game.service`, `checkout.service`): reparte el mouse de la vista de servicio (look 'coffee')
  entre `CoffeeStation` y sus dos estaciones. Sopa: `soup = { fill, lidOpen, inSlot, spilled, order }`,
  `SOUP_FILL_SECONDS` = 2.4, se lleva al mostrador como el café → `checkout.serveSoup` → `gradeSoup`.
  Microondas: el pedido aparece en un platito; `prep.hoverDoor()` abre la puerta al pasar; al soltar,
  `CashierView.focusMicrowave()` (look 'microwave') + teclado HTML `.mw-pad` (también teclado físico).
  `product.prep.cook` = segundos del empaque; tecleado/cook < 0.7 crudo, > 1.35 quemado, > 2 carbonizado.
  `checkout.startCooking` corre a `MW_SPEED` = 10× y `_serveOrder` reacciona con `gradeCooked`
  (lo quemado se oscurece). Ambos emiten `prep:served` (reputación como el café).
- `checkout.prepare()` ya no cocina con un clic si hay `service`; solo saca lo que está listo.

## Estilo visual
- Render HD con filtro **pixel art** opcional (activo por defecto, pedido del equipo el 2026-12-14). Los estilos PS1 y CRT se quitaron antes.

## Etapa 20 — Progresión (2026-12-15)
- **Partida**: `SaveGame` v2 (`juno-save-v2`; la v1 se ignora). `furniture` guarda `[col, row, rot, type, products]`;
  `SaveGame.layout(BASE_LAYOUT)` arma los muebles ANTES de crear los sistemas (base + comprados). También guarda
  `progress` y `vendor`.
- **`data/catalog.js`**: `CATALOG` (furniture / equipment / decor, con precio), `EXTERIOR_SLOTS`, `STARTER_KIT` y
  `STARTER_PACKS`. `storeLayout.BASE_LAYOUT` = caja, mueble de atrás y escritorio.
- **`progression/Progress`** (`game.progress`): `equipment` comprado, `decor`, `buy(id)`, `canPrepare(product)`,
  `spawnFactor` / `maxInStore` según `PROGRESS_CONFIG.ramp`, `starterBudget()` (dinero inicial exacto) y
  `applyEquipment()` (esconde los grupos `Device_*` del mueble de atrás y lo de la cafetera).
- **Muebles en vivo**: `Game.addFurniture(def)` / `removeFurniture(id)` avisan a inventario
  (`Inventory.addFurniture`, secciones vacías), etiquetas de precio, clientes (`refreshLayout`), StockInput y
  `furniture:added`. `BuildMode.findValidSpot(id)` busca un lugar válido: de una cara contra la pared, dobles al
  centro, sin tapar el frente de otros. Solo con la tienda cerrada y sin clientes (`blockedReason`).
- **Clientes**: `CustomerManager` multiplica el intervalo por `progress.spawnFactor`, limita a `progress.maxInStore` y
  solo pide calentables de aparatos comprados. `OrderApp` esconde sopas, pizza y hot dog hasta tener su aparato.
  `Ledger.electricityBill` cobra la cafetera solo si la compraste.
- **`ui/computer/ShopApp`** ("MueblesYa", ícono `shop`): pestañas Muebles / Aparatos / Decoración.
- **`progression/StreetVendor`** (`game.vendor`): carrito `vendor_cart` (pieza nueva del kit) + vendedor;
  `VENDOR_CONFIG` (primer día, cada cuántos días, hora en que se va, descuentos). Ofertas con semilla del día
  (`seeded`), clic en el carrito en Mercado → `.vendor` (tarjeta dibujada). Lo comprado: bodega o `progress.placeDecor`.
- **Tutorial** v2 (`settings.tutorialDone === 2`): compra muebles → pide → mete cajas → surte → abre → cobra.

### Etapa 20.1 — Tutorial guiado, Día 1 y la noche (2026-12-15)
- `src/ui/Tutorial.js` (versión 3): pasos cortos de una sola acción. Cada paso tiene `target` (un botón por selector
  o un punto 3D, como las cajas) y un aro `.tu-spot` que oscurece lo demás, late y lleva una manita; la tarjeta se pone
  del lado contrario. El reloj se pausa (`dayCycle.pause('tutorial')`) y se esconde todo el tutorial.
  Al terminar sale "Día N" en grande con **Abrir tienda**; al cerrar el ticket del día 1 (`summary:closed`) sale
  "La noche" con qué hacer para el día siguiente (`settings.nightTipDone`).
- Eventos nuevos: `os:app` (JunoOS, qué app se abrió) y `summary:closed` (DaySummary).
  `OrderApp.prefill(packs, supplier)` llena el pedido inicial; `ShopApp.setTab(tab)`.
- Letrero: la cámara se acerca viendo el lado de antes, `OpenSign.hold` retrasa el volteo y `Store.holdDoorClosed`
  deja la puerta quieta durante la cinemática (el letrero cuelga de la hoja).
- Volumen general un 20 % más bajo (`SFX_VOLUME` en sfx.js y `MASTER_VOLUME` en Music.js).

### Etapa 20.2 — Quejas del equipo: repisa chica, productos limitados y agente (2026-12-15)
- **Escaneo:** una pregunta del cliente sin contestar ya no bloquea escanear ni preparar; solo bloquea el cambio.
- **Partida nueva** (`SaveGame.reset`) borra también `tutorialDone` y `nightTipDone`: vuelve a salir el tutorial.
- **Tutorial en celular:** el aro `.tu-spot` vive en `document.body` (fuera del `zoom: 0.62` de `#ui-root`).
  El primer paso ahora es el taller del letrero (`sign:changed`); la tarjeta se quita con `away()` mientras está abierto.
- **Repisa de pared** (`wall_shelf`, 2×1, un solo lado, 6 secciones): pieza `wall_shelf` del kit de Blender y
  `createWallShelf`. Es el mueble de arranque (`STARTER_KIT = ['wall_shelf', 'fridge']`, dinero inicial $2,410).
- **Productos limitados:** `BASE_PRODUCTS` (catalog.js) son los únicos del Mayorista y El Rápido.
- **Agente de productos** (`src/progression/ProductRep.js`, `REP_CONFIG`): Lic. Ramírez pasa los días 3, 6, 9…
  hasta las 5 pm con su diablito (pieza `rep_dolly`) y ofrece 3 productos que SOLO él vende. Reutiliza
  `StreetVendor` (ahora recibe `cfg` y `texts`). Se guarda en la partida (`rep`).
- **Reponer** (`ShelfPopup`): clic en una repisa → se repone si hay en bodega; si no (o ya está llena) eliges qué
  producto va ahí. Clic en la etiqueta de precio del estante → subes o bajas el precio ahí mismo.
- **Arrastrar en la caja** (CashierInput): la condición de "ir a la cafetera" estaba mal agrupada desde la Etapa 19
  y se comía cualquier clic en un producto. Ahora solo aplica a un aparato (`userData.prepDevice`).
- **Refri:** las etiquetas de precio van al frente del filo de cada repisa (`tag` en las filas de `createFridge`) y
  las puertas se quedan abiertas mientras Reponer está frente al refri.
- **Atender sin tarjeta:** la pregunta del cliente y sus respuestas salen dentro de la caja de diálogo (DialogBox,
  `.hud-answers`, teclas 1-2-3). La tarjeta de la venta (CheckoutPanel) solo aparece con calentables pendientes o al
  cobrar. Mientras preguntan se oculta la zona de "mirar abajo" (`#ui-root.is-asking`). "Modo reto" pasó a Ajustes.
- **Sin tarjeta de venta** (pedido del equipo): `CheckoutPanel` ya no se muestra; queda una pastilla `.hud-hand`
  con el dinero en la mano al dar el cambio (clic = regresarlo). Espacio entrega en cualquier momento del cobro.
  Las instrucciones las da `CashierCoach` (globito arriba) en las primeras 3 ventas (`settings.coachSales`).
- **Tickets de pedido** (`OrderTickets`): cada calentable sale en un papelito con dibujos SVG (platillo, aparato con
  sus segundos, extras del café con ✓ o tachados) y su estado (barrita al calentar, sello ¡LISTO!).
- **MueblesYa**: iconos pixelados 16×16 (`osIcons.js`, `shop_<id>`) como el resto de JUNO OS, en vez de emojis.
- **Vendedores con el modelo de los clientes** (`vendorModel.js`): mismo `customer.glb` animado, de su color, con
  ropa del kit de Blender pegada a los huesos `Head` / `Espalda`: Don Chuy (`chuy_head`: sombrero de palma y bigote;
  `chuy_body`: mandil de cuadritos y paliacate) y el agente (`rep_head`: copete y lentes; `rep_body`: saco de raya
  de gis, corbata y gafete; `rep_briefcase`). El atlas del kit creció a 7 filas (4 telas nuevas: cuadritos, lana,
  corbata, piel). Ayudante `ellipsoid_band()` en store_kit.py: prendas que abrazan el cuerpo.

#### Etapa 20.2 (b) — Segunda ronda de quejas (2026-12-16)
- **Meta del cambio exacto**: antes fallaba con un solo error en todo el día; ahora cuenta a cuántos clientes les diste el cambio exacto (`stats.exact` en `Checkout._settle`, meta `min(10, 2 + día)`). El ticket del cierre muestra el avance (`4/3`).
- **Ticket del cierre (`DaySummary`)**: sin la X; el papel sale de la ranura negra de la impresora; abajo solo "Volver" (el día siguiente se empieza desde el Mercado, así la primera noche siempre pasa por su explicación). Si no cabe, el papel hace scroll por dentro.
- **Reloj de pared** (`ClockWidget`): marco de madera, colgado de un clavito, marcas de las 12 horas; ya no es despertador.
- **Tickets de comida** a la izquierda del reloj (CSS de los tickets limitado a `.hud-tickets` para no chocar con el `.tk` del cierre).
- **Consejos de primera vez** (`src/ui/FirstTips.js`, flags `tipFirstCustomer` / `tipTrash` que "Partida nueva" reinicia):
  - Primer cliente (`customer:arrived`): afuera, zoom al cliente (`Cinematics.focusOn`) y "¡Tu primer cliente! Entra a la tienda"; en otra vista, "Ve a la caja"; en la caja no dice nada.
  - Primera basura: desde la caja la cámara voltea a la basura y explica que se limpia en Manage ("Limpiar ahora" / "Luego"). La lista de la primera noche también lo recuerda.

### Etapa 21.1 — Inventario de muebles y Plano como editor (2026-12-16)
- **Los muebles ya no se ponen solos.** `Progress.buy` cobra y el mueble llega **al día siguiente** (`progress.incoming`) en una **caja azul de MueblesYa** a la banqueta (`Supplier.deliverFurniture`, fila propia a la izquierda de las cajas de productos). Excepción: el kit de arranque (`STARTER_KIT`) el día 1 llega el mismo día ("envío de bienvenida", `progress.welcomeUsed`).
- Al tocar la caja, el mueble pasa al **inventario** (`progress.stash`, evento `furniture:received` → `stash:changed`).
- **Plano** (`ViewActions._buildManage`): barra de inventario abajo con pestañas **Muebles · Decoración** (estilo editor de Geometry Dash), herramientas (girar y zoom) a la izquierda con **Volver** arriba, y a la derecha "Reponer todo" y los conteos.
  - Arrastrar un mueble de la barra a la tienda: `BuildMode.startFromStash` (lo pone en un lugar válido, sigue al puntero; si se suelta en un lugar que no vale o sobre la barra, regresa a la barra). Un toque lo pone solo en el primer lugar libre.
  - Ficha del mueble: botón **Guardar** (`Progress.storeFurniture`): lo regresa a la barra y su mercancía a la bodega.
- Partida: `progress.stash / incoming / welcome` y `furnitureBoxes` (cajas azules sin meter). Partidas viejas: si ya tenían muebles, el envío de bienvenida cuenta como usado.
- Tutorial: explica el envío de bienvenida, que las cajas azules son muebles y agrega "Abre el Plano → Coloca tus muebles → Volver".
- Pestaña Decoración: por ahora vacía (la decoración nueva es la Etapa 21.2).

### Etapa 21.2 — Decoración adentro y afuera (2026-12-16)
- **Catálogo** (`data/catalog.js`): la decoración lleva `mount` (`floor` piso · `wall` pared · `outside` banqueta) y `seller` (`shop` MueblesYa · `chuy` solo Don Chuy). La reputación sube una vez, al comprarla.
  - MueblesYa: Planta grande, Cuadro del Arco, Letrero "Hoy no fío", Maceta y Banca. Llegan mañana en caja azul.
  - Don Chuy (una pieza única por visita, a precio normal, te la da en mano → inventario): Nopal en maceta, Catrina de barro, Papel picado y Maceta de talavera.
- **Todo va al inventario** (barra del Plano, pestaña Decoración):
  - Piso: se arrastra como un mueble de 1×1 (bloquea la celda, cuenta para las reglas de paso).
  - Pared (`ModelLibrary.isWall`): no ocupa piso. Al arrastrarla se pega a la pared más cercana (fondo, izquierda o derecha; la de enfrente es de vidrio) y mira hacia adentro (`BuildMode._nearestWall / validateWall / wallSpots`). No se cuelga arriba de un mueble alto. Si esa pared está bajada en el Plano, la pieza se esconde (`FurnitureLayer.updateWalls`).
  - Banqueta: un toque la pone en el siguiente lugar libre de `EXTERIOR_SLOTS`; lo que ya está afuera aparece al final de la barra con "↩ guardar" (`Progress.storeOutside`).
  - La ficha de un adorno de adentro trae Mover / Girar / Guardar como los muebles.
- **Modelos** (`tools/blender/store_kit.py`, 7 piezas `deco_*`): texturas nuevas en el atlas (barro, talavera, hoja, cuadro del Arco al atardecer, letrero pintado a mano). El atlas ahora mide 2048×4096 (8 filas: el máximo seguro en celulares). Las piezas de pared tienen su espalda en `WALL_Z = -0.74` (orilla de la celda + grosor del muro).
- Iconos de píxeles de MueblesYa para las 7 piezas (`osIcons.js`, colores de barro y azul talavera).

### El prota (2026-12-16)
- Modelo del equipo (`PROTA.fbx`, el gatito azul) → `public/models/characters/prota.glb` con `tools/blender/prota.py`: sin el casco de vidrio, material opaco (el FBX traía alfa y un normal map vacío que lo manchaban), textura a 1024 px JPEG (~137 KB). Piezas `body` y `head` (origen en el cuello).
- `world/Prota.js`: parado en `CASHIER_SPOT` (detrás del mostrador, mirando a la tienda), 1.65 m. Solo se dibuja en Mercado y Manage; en Cajero/Reponer la cámara es sus ojos, y se esconde si la cámara pasa a menos de 1.6 m.
- Animación por código (el FBX no trae huesos): agacharse → despegar estirado → arco → aterrizar aplastado → rebote; la cabeza va en un resorte que se atrasa y se hunde. Cada 4.º salto da una vuelta.
- La cámara de tallar charcos (`SpillScrub.closeUpPose`) también lo esquiva.

### Sonidos y camión del proveedor (2026-12-16)
- **Grillos de noche**: tienen su propio volumen por lugar (`Music` MIXES.crickets); adentro se oyen "por el vidrio" (antes 0.015, casi nada). Los pájaros se callan en cuanto oscurece (a las 8 pm ya no suenan) y los grillos entran antes.
- **Efectos de Pixabay** (`public/audio/sfx/*.ogg`, recortados con `tools/blender/sfx_prep.py`, créditos en `CREDITS.md`), cargados por `Music.SAMPLES`. `Music.play(name, { gain, pan, rate, muffle })` y `Music.buffer(name)`.
- `audio/EventSounds.js` (solo escucha eventos y mira el estado):
  - venta → ka-ching (dos versiones al azar);
  - cliente que cruza la puerta → campanita;
  - colocar o guardar un mueble en el Plano → `SFX.softPop` (sintetizado);
  - charco nuevo → splash, y zumbido de moscas mientras haya basura, por distancia;
  - fin del día → campanada de reloj;
  - `supplier:landed` → caja de cartón.
- **Camión** (`world/DeliveryTruck.js`, modelo `tools/blender/delivery_truck.py` con su propia textura de 1024 px):
  - Las cajas nuevas se quedan "en el camión" (escondidas, ya cuentan como tuyas) hasta que se estaciona. Luego brincan a la banqueta (`Supplier._byTruck` / `unload`). Las del camión no se pueden tocar.
  - El camión entra por la derecha, frena (frenos de aire), baja las cajas, arranca y se va por la izquierda.
  - El motor es un loop de ralentí que sube de tono con la velocidad. Suena apagado si estás adentro.
  - Si llegan más cajas mientras se va, da otra vuelta. Una partida guardada carga las cajas sin camión.
- `store_kit.py` ahora corre `main()` solo si se ejecuta directo (así otros scripts importan sus herramientas).
- **Segunda tanda de sonidos** (también de Pixabay):
  - libreta: hoja de papel al cambiar de separador (dos versiones) y "swoosh" al abrirla y cerrarla;
  - cajones del escritorio: cajón de madera al abrir y "toc" al cerrar (antes usaban el sonido del refri);
  - girar la vista del Plano: swoosh ligero;
  - amanecer: gallo (`day:start`, no al cargar la partida);
  - Don Chuy: campanita de carrito al llegar (`VENDOR_CONFIG.arriveSound`);
  - computadora: melodía de arranque (`computer:open`);
  - avisos (toast): "tin" suave, máximo uno cada 1.5 s;
  - prota: "boing" muy bajito en cada salto, según la distancia de la cámara.
- **Sonidos sintetizados nuevos** (`SFX.step` / `SFX.grumble`, en `EventSounds`):
  - pasos de los clientes adentro, solo cerca de la cámara (en la calle no se oyen);
  - "mm-mm" del cliente molesto (`customer:dislike`, `customer:tooExpensive`).

### Etapa 22.1 — arreglos de la partida de prueba (2026-12-16)
- **Repisas**:
  - Una sección vacía ya no lleva etiqueta de precio (`PriceTags`: lienzo transparente con `alphaTest`).
  - Tampoco lleva letrero de reponer (`RestockMode`) si no hay en bodega, salvo que ya haya tenido ese producto (`section.stockedId`): así avisa en rojo que se agotó.
- **La basura no se tapa** (`cleaning/ClearView.js`): mientras la cámara mira una basura (aviso "¡Cayó basura!" o tallar), cada cuadro esconde a los clientes y al gatito que se atraviesen, y al terminar los vuelve a mostrar.
- **Avisos**:
  - Los cambios de reputación salen uno debajo del otro bajo el reloj, sin encimarse.
  - Los toasts no se repiten mientras siguen en pantalla y hay máximo 3 a la vez.
- **Clientes**: cada uno aparta su lugar frente al mueble (`CustomerManager.claimSpot / releaseSpot`). Si el suyo está ocupado, toma el libre más cercano.
- **Cierre**: después de las 9:30 pm (`CUSTOMER_CONFIG.lastArrivalHour`) ya no llegan clientes nuevos.
- **Reputación**:
  - Empieza en 0 y lo que sube cuenta a la mitad (`gainFactor`); no aplica al Mystery Shopper ni a la decoración.
  - Con reputación 0 los clientes llegan un poco menos seguido (`spawnAt0` 1.5).
  - El mayorista vende `120 + 1.4 × reputación` unidades al día.
- **Camión**: llantas a x ±0.91 y 0.26 de ancho (antes su cara coincidía con el costado de la cabina y parpadeaba). El escalón ya no queda dentro de la llanta.
- **Mayorista**: el modelo 3D queda recortado en su cuadro y ya no tapa el nombre del producto.

### Etapa 22.2 — estantes libres, tutorial completo, escoba (2026-12-16)
- **Clientes sin encimarse**: `CustomerManager._separate` separa cada cuadro a los que caminan a menos de 0.55 m. Nunca empuja a alguien hacia una celda no caminable. No toca a los que están en la fila ni en la caja.
- **Don Chuy y el agente** comparten lugar en la banqueta (`VENDOR_CONFIG.position` = `REP_CONFIG.position`).
  - Nunca vienen el mismo día: `ProductRep.visitsOn` cede si viene Don Chuy.
  - Don Chuy viene los días 2, 5 y 8; el agente, los días 3, 6 y 9.
- **Secciones libres** (`section.free`, `Inventory.productOf / clearProduct / hasBackstockFor`):
  - Un mueble nuevo llega vacío. El jugador toca un "+ Lugar libre" en Reponer y elige qué va ahí (`ShelfPopup` muestra solo lo que hay en bodega).
  - "Dejar libre" lo vacía de nuevo.
  - Las secciones libres se guardan (`[id, qty, free]`). En partidas viejas, las secciones vacías pasan a libres.
- **Tutorial**:
  - Enseña a elegir qué pedir (`order:changed`) y avisa que el resto se completa con lo que se vende.
  - Enseña a acomodar los muebles, poner productos en un lugar libre, cambiar un precio (`prices:changed`) y la escoba.
  - El pedido de arranque ahora se arma con los muebles que tienes (`OrderApp.prefill`).
- **Escoba** (`cleaning/CleanRun.js`):
  - El botón aparece cuando hay basura. Lleva la cámara del Plano a cada basura, y el gatito va brincando (salta los muebles) a barrer.
  - Las manchas se tallan como antes. Al terminar, todo regresa a donde estaba.
- **Plano**: el panel del mueble solo tiene Mover, Girar y Guardar, arriba al centro (`ShelfPanel`, `.is-compact`).

### Etapa 22.3 — íconos pixel y MueblesYa en 3D (2026-12-16)
- `osIcons.js` tiene unos 40 íconos 16×16 nuevos: caja, moneda, foco, basura, carrito, caritas del buscaminas, categorías del Mayorista, etc.
  - Los mapas más chicos se rellenan y centran solos (`rowsOf`).
  - `px(name)` devuelve el ícono en línea (`<i class="px-ico">`).
- Los emojis de la interfaz cambiaron por esos íconos: guía de caja, tarjeta de reputación, Mayorista, Ajustes, Buscaminas, barra de Reponer, avisos, tutorial, marcadores de basura (`drawOsIcon` en el lienzo), etc. Los textos de los avisos ya no llevan emoji.
- **MueblesYa**:
  - El artículo elegido gira en 3D a la derecha (`ProductViewer.showModel`), con el mismo modelo que en la tienda.
  - La cámara se aleja lo justo para que quepa entero. Los aparatos sin modelo muestran su ícono.

### Etapa 22.4 — minijuegos (2026-12-16)
- **Snake** (`SnakeApp.js`):
  - Tablero de 15×15 en un canvas pixelado. Se juega con flechas o WASD (solo con la ventana al frente), con botones o deslizando el dedo.
  - Guarda el récord en `settings.snakeBest`. Se pausa si cierras la ventana.
- **Solitario** (`SolitaireApp.js`):
  - Klondike de a una carta. Se juega tocando: eliges la carta y luego a dónde va; tocarla de nuevo la manda a la base.
  - Tiene "Deshacer" y cuenta las partidas ganadas en `settings.solitaireWins`.

### Comentarios del equipo (2026-12-17): carrito de limpieza, precios y cambio

**Carrito de limpieza** (`cleaning_cart` en `store_kit.py`, `placeholders.js`, `storeLayout.js` como `clean-cart`)
- Va a la derecha de la computadora (col 14, fila 4); el escritorio se recorre un poco a la izquierda (`DESK_SHIFT`).
- Las partidas viejas lo acomodan solas en un lugar libre cercano (`SaveGame`).
- Arriba lleva un globito con una escoba y cuántas basuras hay. Ya no hay botón de escoba en la barra.

**Limpieza** (`CleanRun.js`, `TrashPick.js`, `SpillScrub.js`, `Prota.js`)
- Clic en el carrito (o en "Limpiar · n") abre la vista aérea, pero el gatito no sale solo: tú tocas una basura o mancha.
- Al tocarla, el gatito va saltando rápido (`goTo(..., { fast, onArrive })`). Al llegar se esconde, la cámara se acerca y empieza un minijuego:
  - **basura:** "¡Recoge!", hay que tocar 3–5 pedacitos;
  - **mancha:** el tallado de siempre.
- Al terminar el minijuego (`clean:minigameEnd`), el gatito regresa a su lugar. Si ya no queda nada, sale "¡Quedó limpio!" y vuelves al mostrador.
- La basura es 1.6× más grande y lleva una esfera invisible más grande para atinarle mejor.

**Precios** (`ShelfPopup.js`, `RestockMode.js`, `PriceTags.js`)
- En Reponer, las etiquetas de la repisa muestran un lápiz y "cambiar". Tienen una zona de toque invisible más grande (`PriceTags` crea un `hit` de 0.30×0.12 m).
- Los letreros rojos de Reponer son más chicos, van más abajo para no tapar la etiqueta de la repisa de arriba y se dibujan sólidos encima de los productos: `depthFunc` Always con `depthWrite`. Si se apaga `depthTest`, WebGL no escribe profundidad y el contorno del pixel art pinta las orillas de los productos encima del letrero.
- Al tocarlo se abre una tarjeta grande con:
  - botones −5 / − / + / +5;
  - un medidor Oferta – Mercado – Caro;
  - una frase de cómo lo verán los clientes;
  - cuánto te cuesta, en cuánto lo vendes y cuánto ganas.

**Letrero:** el dibujo tiene "Deshacer" y Ctrl+Z (hasta 20 pasos; `SignEditor.history`).

**Cambio** (`CheckoutPanel.js`, `Checkout.undoHand()`): son tres botones separados:
- **Regresar una:** devuelve la última moneda o billete;
- **Borrar todo;**
- **Entregar** (o Espacio).

**Price tags hidden (fix):** in some kit models (for example the snack rack) the shelf lip sticks out farther than `d.depth/2`, so the tag ended up inside the lip and couldn't be seen. `PriceTags._build` now measures the real lip with a ray (`frontOf`) and puts the tag just in front of it. A section with a fixed `d.tag` position (the fridge) stays the same.

### Comentarios del equipo (2026-12-17, segunda ronda): radio, teclas y choques

**Radio de la compu** (`audio/Radio.js`, `ui/RadioPanel.js`, pieza `desk_radio` en `store_kit.py`)
- La radio va sobre el escritorio, a la derecha del monitor; el vaso de lápices se pasó a la izquierda.
- Al darle clic se abre un panel: prender/apagar, ◀ ▶ para cambiar de canción, volumen y "Tu música de YouTube".
- `Music.js` tiene un `musicBus` (tienda + compu) que obedece a `settings.radio`, `radioVolume` y `radioLink`. Los pájaros y los grillos no pasan por ahí.
- Apagada, la pista se pausa. Prendida, la radio rebota al ritmo, se prende su lucecita y le salen notitas.
- YouTube es un recurso externo, aprobado por el equipo:
  - solo cuando pegas un link se carga `www.youtube.com/iframe_api`;
  - el reproductor se ve en una ventanita abajo a la izquierda, de 240 × 200: las reglas de YouTube piden mínimo 200 × 200 y no esconderlo;
  - mientras suena, la música del juego se calla;
  - el link se guarda y, al volver a abrir el juego, arranca con el primer clic.

**Teclas:** si un cliente te pregunta algo, 1/2/3 eligen la respuesta y ya no cambian de vista (`HUD._onKey`).

**Choques entre clientes** (`CustomerManager._separate`)
- Antes, al cruzarse de frente, cada uno empujaba al otro hacia atrás y se quedaban trabados.
- Ahora el empujón es 70 % de lado y 30 % hacia atrás.
- Si un cliente lleva 0.8 s caminando sin avanzar, pasa como "fantasma" durante 1.2 s.

### Etapa 23 (2026-12-17): música, zoom, libreta, adornos, botes y ventanas

**Tu música: YouTube o Spotify** (`audio/Radio.js`, `ui/RadioPanel.js`)
- `parseMusicLink` reconoce links de YouTube (video, playlist, `youtu.be`, shorts, music) y de Spotify (`open.spotify.com/…` o `spotify:tipo:id`).
- Spotify se carga solo si pegas un link (`open.spotify.com/embed/iframe-api/v1`). Se usa play, pausa y "siguiente" (adelanta la canción).
  - Su volumen no se controla desde la radio: el slider se apaga.
  - Sin sesión de Spotify en ese navegador, solo suenan 30 s por canción.
- **Arreglo de playlists de YouTube:** con un link de solo playlist se mandaba `videoId` vacío y YouTube marcaba "Invalid video id". Ahora `videoId` solo va si hay video, y la lista va en `playerVars` (`listType`, `list`, `index`).
- Las "Mix" (`list=RD…`) no se pueden incrustar: suena solo el video o sale un aviso.
- **Ventanita plegable:** las reglas de YouTube y Spotify piden que el reproductor se vea, así que no se esconde.
  - A los 3 s de sonar se pliega a una pestañita "♪ YouTube / Spotify" abajo a la izquierda y sigue sonando.
  - Un clic la despliega.

**Zoom al preparar** (`CashierView.focusStation`)
- Con el vaso en la cafetera, o la sopa en la charola del dispensador, la cámara se acerca a ese aparato.
- Al quitarlo, llevarlo al mostrador o terminar, regresa a la vista de servicio.
- El microondas ya tenía su acercamiento al teclado.

**Libreta:** ahora está en la repisa izquierda bajo la cubierta del escritorio de la compu, como guardada (`NotebookProp.SPOT`). Tocarla abre la libreta, no la compu: `Computer._click` revisa primero `notebookProp.hits`.

**Adornos** (`Progress.decorCount`, `canAddDecor`, `_decorRep`, `_fadeDecor`; `PROGRESS_CONFIG.decorMax/decorFadeDays/decorKeep`)
- Máximo 5 en total: puestos, guardados, en caja o por llegar. Esto aplica tanto en MueblesYa como con Don Chuy.
- La reputación de cada adorno sube al comprarlo. Luego la novedad se pasa en 3 días y solo se queda el 25 %. La RepCard lo muestra como "Ya no es novedad".

**Bote de basura que sí sirve** (`cleaning/TrashBins.js`, `TRASH_CONFIG.binCatch/binUpgrade`)
- Solo hay uno. Ya comprado, MueblesYa muestra "Mejorar" en su lugar: nivel 2 por $150 y nivel 3 por $320.
- Con el bote puesto, esta parte de la basura va al bote en vez de al piso:

  | Nivel | Basura al bote |
  |---|---|
  | 1 | 45 % |
  | 2 | 65 % |
  | 3 | 80 % |

  Con los líquidos ayuda la mitad.
- Cuando cae algo al bote, este da un brinquito. Cada nivel se ve un poco más grande.
- El nivel se guarda en `progress.binLevel`.

**Ventanas sucias** (`cleaning/Windows.js`; `Store.windowPanes`)
- Cada vidrio de las ventanas (no la puerta) tiene una capa de mugre: un canvas pixeleado con polvo, escurridos y manitas.
- Desde el día 2, cada día amanecen más sucias. Si están muy sucias, la reputación baja 1 al empezar el día y sale un aviso.
- Para limpiarlas hay dos caminos:
  - con el carrito de limpieza, cuando ya no hay basura (su globito cuenta basura + ventanas sucias);
  - tocando una ventana sucia desde la calle.
- La cámara se acerca a la ventana y tallas con el trapo. Al terminar una ventana pasa sola a la siguiente; Esc o "Listo" salen.
- Se guarda el nivel de cada vidrio (`save.windows`).

### Feedback 2026-12-17: clientes más rápidos y revisión de textos encimados
- `DialogBox`: escriben a 75 letras/s (antes 42) y cada línea se queda 1.0 s (antes 1.3).
- `Checkout`: `SETTLE_SECONDS` 0.6 (antes 1.4); el cliente pasa de la bolsa a pagar en 0.2 s.
- `tools/overlap-check.js` (solo desarrollo): `findOverlaps(root, minArea)` lista textos cuyos rectángulos visibles se enciman
  (respeta el recorte de los contenedores con scroll). Uso en la consola: `(await import('/tools/overlap-check.js')).findOverlaps(document.getElementById('ui-root'), 20)`.
  Se revisaron mercado, caja, Manage, toasts, diálogo, venta completa, apps de la compu, Plano y radio. Único choque real: la pista del
  tutorial sobre la etiqueta "Mostrador" → se oculta la etiqueta mientras hay pista (`:has(.hud-coach…)`).

### Etapa 24 (2026-12-17): ratero, billetes falsos, Don Beto y clientes mañosos — `src/story/Specials.js`
- Ajustes en `SPECIALS_CONFIG` (gameConfig). Tipos nuevos de cliente con `weight: 0` (solo salen por evento): `ratero`, `beto`.
- `CustomerManager.spawnSpecial({ typeId, items, special })` crea un cliente con `customer.special`.
- Ratero (desde el día 3): agarra cosas y en vez de formarse se va corriendo (`thief:stole`). Lo tocas para atraparlo (regresa la
  mercancía a bodega, +rep). Con el guardia contratado (E26) lo atrapa solo.
- Billetes falsos (desde el día 4): con el detector (equipo `detector`, $320) la luz se pone roja y el cliente cambia el billete;
  sin detector, al día siguiente el banco te lo descuenta (`wallet.lose`).
- Don Beto (fiado): aparece el día 2 y cada 3 días. Si le fías, regresa a pagar con un extra que crece por capítulo; al tercer
  capítulo, +3 de reputación. Si le niegas, no vuelve.
- Clientes mañosos: piden descuento o dicen que pagaron con un billete más grande. Si te dejas, pierdes.
- `Checkout`: emite `checkout:begin` y `checkout:pay`; las preguntas pueden traer `onAnswer`, `reply` y `mood` por respuesta.
- Guarda `save.specials` (Beto, billetes falsos pendientes).

### Etapa 25 (2026-12-17): clima, apagón y visitantes — `src/world/Weather.js`, `src/story/Visitors.js`
- `WEATHER_CONFIG` / `VISITORS_CONFIG` en gameConfig.
- Clima del día (soleado / nublado / lluvia): icono junto al día en el reloj, cielo gris (`Sky.weatherGrey`), menos sol.
  `DayCycle` llama `weather.apply(this)` después de su curva de luz. Con lluvia: gotas que siguen a la cámara (solo en la calle),
  llegan menos clientes, piden más café/sopa, tiran más basura y se ensucian las ventanas.
- Apagón (desde el día 4, en la tarde): se apagan las luces interiores y las lámparas, la pantalla de la compu queda negra y no se
  puede usar la compu, la cafetera ni el microondas (`weather.requirePower(qué)`). La planta de luz (equipo `generator`, $900) lo evita.
- Perrito callejero (más probable con lluvia): se pasea por la tienda; si lo tocas se va contento (+rep); si no, tira algo al irse.
- Ovni: una noche desde el día 5 pasa un platillo con su rayo. Dos días después llega el cliente `alien` a comprar: habla raro,
  deja propina y +2 de reputación (una sola vez).
- Guarda `save.weather` y `save.visitors`.

### Etapa 26 (2026-12-17): empleados y charla — `src/story/Staff.js`, `src/ui/computer/StaffApps.js`
- App "Personal" en JunoOS: contratar/despedir. Sueldos en `STAFF_CONFIG`; se cobran solos cada mañana (`wallet.payBill`).
  - Limpieza: camina a la basura más cercana y la barre.
  - Seguridad: guardia afuera junto a la puerta; atrapa al ratero solo.
  - Domicilio: cada rato saca 2–4 productos de los estantes, sale en moto por la calle y regresa con el dinero + envío.
  - Segunda caja: la tienda es chica, así que no hay otra caja: una ayudante junto a la registradora cobra sola al segundo
    de la fila cuando hay 3 o más (solo compras sin café ni sopas; cuenta en las ventas del día).
- App "Charla": qué dices al saludar y al despedir (frases listas o la tuya, máx. 40 letras; "Nada" = no decir nada) y la velocidad
  a la que hablan los clientes (lenta / normal / rápida). Tus líneas salen en el mismo diálogo con el nombre "Tú" en verde
  (`DialogBox.sayMine`). Se guardan en las preferencias (`greet`, `bye`, `talkSpeed`).
- Guarda `save.staff`.

### Etapa 27 (2026-12-18): ajustes del equipo
- Minijuegos de tallar (manchas y ventanas): basta con pasar el mouse encima; ya no hay que dar clic y arrastrar.
  El juego ya no selecciona texto (`user-select: none` global; los campos de texto sí).
- Radio: el panel se cierra al entrar a la compu o al mirar a otro lado (`cashier:look`).
- JunoOS: el fondo muestra el nombre del letrero de la tienda (`store.sign.options`), también en la pantalla 3D.
- Se quitaron la app Charla y la planta de luz. El apagón dura ~5 minutos del reloj (`WEATHER_CONFIG.outage.minutes`).
- Lluvia: 14 nubes extra (`Sky.setStorm`), sin parvadas de pájaros, sonido de lluvia sintetizado con ruido filtrado
  (`Music.setRain`: fuerte afuera, apagado adentro; calla los pájaros) y charcos en la banqueta y la calle que se forman
  poco a poco (`Weather._makePuddles`, se crean en `update` para no correr antes de que el mundo esté armado).
- Relojes (`src/ui/clockStyles.js`): De pared y Digital gratis; Despertador, Neón, De la abuelita y Gato se compran en
  MueblesYa → Relojes. `Progress.clocks` / `Progress.clock`, evento `clock:changed`, `ClockWidget.setStyle`.
- Mascotas (`src/story/Pets.js`, MueblesYa → Mascotas): perrito que se pasea y mueve la cola, perico en su percha junto a la
  puerta. Cada una suma `PETS_CONFIG.dailyRep` de reputación cada mañana. Se quitó el perrito callejero que había que tocar.
- Bolsa de la caja (`createPaperBag`): bolsa kraft con borde en zigzag, costados con fuelle y sello "¡GRACIAS!".
- `docs/DIALOGOS.md` (generado con `node tools/dialog-list.mjs`): todas las frases de los clientes para reescribirlas.

### Etapa 27.1 (2026-12-18): animalitos en Blender, niveles de empleados y cobro a mano en el apagón
- `tools/blender/staff_kit.py` → `public/models/characters/staff_kit.glb`  y renders de revisión en `docs/renders/`.
  Versión 2 (con las referencias del equipo): cabeza grande de caja redondeada como la del prota, cara PINTADA en la
  textura (ojos con brillo, boquita ω, chapitas), degradados suaves, brazos de fideo con mitones. Textura única de 1024 px:
  tiras de color arriba y recuadros pintados abajo (caras y frentes de ropa) que se proyectan de frente
  (copia en docs/renders/staff_kit_texture.png). Unas 14 mil caras en total, ~620 KB.
  Personajes:
  mapache (limpieza, con escoba), bulldog (seguridad, gorra y placa), ajolote (domicilio, casco y chaleco),
  conejita (segunda caja, mandil y moño), perrito, perico en su percha y la moto. Cada pieza móvil tiene su pivote.
  Regenerar: `"C:\Program Files\Blender Foundation\Blender 5.1\blender.exe" -b --factory-startup --python tools/blender/staff_kit.py -- <ruta absoluta>/public/models/characters <ruta absoluta>/docs/renders`
  (las rutas de salida deben ser absolutas: con relativas Blender guarda los renders en C:\docs).
- `Assets.staffModel(nombre)` clona un personaje con `userData.parts`; `src/story/critterAnim.js` los anima
  (pasos con easing, brazos y cola con retraso, cabeza con resorte, respiración). Si el GLB no carga, quedan los provisionales.
- Empleados bloqueados por reputación (`Staff.lockReason`): 10 limpieza y seguridad · 40 domicilio · 60 segunda caja
  (además necesita la ampliación, que llega en otra etapa). Los que ya estaban contratados en partidas viejas se quedan.
- Apagón = cobro a mano (`ui/ManualPrice.js`, `Checkout.typePrice`): el escáner no prende y la pantalla de la caja dice
  "SIN LUZ"; al pasar cada producto sale una calculadora de pilas con la etiqueta y tecleas el precio (teclado o mouse,
  botón "Igual que el anterior"). De menos: pierdes la diferencia (`stats.manualLoss`). De más: el cliente reclama, baja la
  reputación y se cobra el precio real. Mientras el cliente pregunta algo, las teclas 1/2 contestan la pregunta.
- Bolsa de la caja: brillo propio leve para que de noche no se vea negra.

### Etapa 27.2 (2026-12-18): animalitos v3 según la imagen guía, gatito y pecera
- `tools/blender/staff_kit.py` v3: low poly facetado (sombreado plano), cabezas de trapecio redondeado, ojos de flojera como
  el prota (párpado recto e iris en media luna; el bulldog con ojos verdes), boquita ":3", manos grandes de mitón con deditos.
  Conejita con overol verde y moño de listón; ajolote sin casco; caja de la moto amarilla con tapa roja.
- Mascotas nuevas en MueblesYa → Mascotas: Gatito ($320, `pet_cat`, se pasea y se sienta seguido) y Pecera ($220,
  `pet_fishbowl`, afuera junto a la ventana; el pez nada en círculos). Vidrio y agua usan un material transparente aparte
  (en Assets: sin sombra y sin escribir profundidad).
- `Pets._updateDog(d, dt)` ahora sirve para el perrito y el gatito (velocidad y ganas de sentarse por mascota).

### Etapa 27.3 (2026-12-18) — personal animalito v4

- `tools/blender/staff_kit.py`: los 4 trabajadores se rehicieron pieza por pieza contra la imagen guía.
  - Sombreado suave con normales ponderadas (caras planas, orillas redondeadas) en lugar del facetado.
  - Ojos `guide_eye`: párpado grueso recto, iris en media luna y brillito.
  - Manos `mitten4`: guante gordito con tres dedos hacia abajo y pulgar.
  - Pies `paw` con deditos; cuerpo `biped4` con piernas de pilar y dobladillo.
- Revisión por personaje: `blender ... staff_kit.py -- <out> <renders> raccoon` renderiza solo ese personaje de frente, sin exportar.
- Ajuste contra la imagen guía (comparaciones lado a lado en `docs/renders/compare_*.png`): cabezas de domo (bisel grande, 4 segmentos), brazos y manos más gruesos, colas visibles a un lado, pancita del ajolote, gorra encajada con escudo al frente y gris del mapache más oscuro.
- Fundido estilo prota: `fuse()` junta las piezas de cada parte (cabeza, torso, brazo, pierna, cola) con remallado por vóxeles, suavizado y reducción de polígonos.
  - Las orillas entre colores se protegen al reducir, para que queden limpias.
  - Los UV se recalculan por la cara original más cercana: tiras con degradado por parte y recuadros pintados sin salirse.
  - Las piezas finas marcadas con `keep()` (escoba, orejas, gorra, moño, branquias, botones) no se funden.
- Manos y pies: un solo bulto con chichoncitos, sin dedos sueltos (como el prota).
- Detalles: botones del overol, cerdas en abanico, radio y cuello del guardia, hombreras, cierre del chaleco, botones y colitas del moño, colita esponjada.
- Cabezas esculpidas `head4()`: caja redondeada y subdividida que se deforma antes de pintarse (cachetes, hocico al frente, domo); la cara pintada sigue la forma.
- Orejas, mechones y colas se funden con la cabeza; solo el interior de la oreja queda nítido encima.
- Al pasar colores se ignoran las caras enterradas (la cabeza dentro de la oreja), así cada parte conserva su color.
- Pecho que se angosta a los hombros y short/overol con pancita redonda.
- Orillas de color limpias: filtro de mayoría por cara, la orilla se alisa a lo largo y se regresa a la superficie; la región viaja en material_index al reducir.
- Manos con chichones (menos suavizado en brazos y piernas), orejas de conejo de una pieza con `bent()` (doblez en la punta), gorra más baja que se abre arriba, estrella y botones más grandes.

### Etapa 27.4 (2026-12-18) — personal animalito v5 (caras y detalles)
- **Caras con personalidad**: `Canvas.lid_eye` (párpado grueso + media luna, con esclera/iris, sombra y pestañas) y `mouth_flat` (ω ancha). Proporciones medidas en recortes 5× de la imagen guía.
- **Proyección cuadrada de la cara** (`_uv(..., square=True)` en `head4`): la misma escala en u y v, así los ojos ya no salen aplastados en cabezas más anchas que altas.
- **Cabeza al 82 %** (`HEAD_S`, se escala desde el cuello en `assemble`): el cuerpo se ve más largo, como en la referencia.
- **Brazos rectos** de delgado (hombro) a ancho (muñeca) y manos a la altura de la cadera.
- **Detalles por personaje**:
  - Mapache: orejas de tabla cuadrada giradas con interior grande, dos pelitos en V.
  - Bulldog: gorra de copa redonda que se abre, visera y escudo dorado.
  - Ajolote: branquias de tablitas gruesas en abanico.
  - Conejita: cuerpo más delgado (`slim`), moño esponjado encima de la cabeza y oreja doblada solo en la punta.
- Revisión con `blender ... staff_kit.py -- <out> <dir> <nombre> [face]` (`face` = primer plano); comparaciones en `docs/renders/compare_*.png`.
- **v6 (misma fecha)**:
  - `LEG_EXT = 0.08`: todo lo de arriba de la rodilla sube y la pierna se estira; el pie y el dobladillo se quedan en el piso. La escoba (`floor()`) no se mueve.
  - `HEAD_S = 0.86`; el ajolote usa 0.95 (`head_s`) porque es el cabezón del grupo.
  - Short de caja, pulgar hacia adentro (ya no sube color de mano al antebrazo) y colita del perrito más visible.
- **v7 (misma fecha)**:
  - Regresan las caras v5 que se aprobaron, con la proyección original de la cara (sin `square`).
  - Torso alto (la mitad del cuerpo) y short como banda delgada (0.115).
  - Brazos más cortos y abiertos: la mano queda a la altura de la cintura.
  - **Bug corregido**: `bent()` creaba el cubo en el cursor 3D (que `part()` mueve al pivote) y las orejas de la conejita salían flotando en el GLB. Ahora se crea en el origen y `assemble` actualiza `matrix_world` antes de hornear.
  - Moto: el ajolote baja la cadera a 0.32 y los brazos van a (-1.2, 0, ±0.25) para alcanzar el manubrio.
  - Revisión dentro del juego en `docs/renders/ingame_*.jpg`.
- **v8 (misma fecha)**:
  - Ojos del bulldog (orilla oscura, media luna más alta) y del ajolote más grandes, para que se noten.
  - Manos al 82 %, gorra encima de la cabeza (ya no se mete), moño de lazos con nudo y cerdas de la escoba que se abren hacia el piso.
  - **Moto**: escudo alto, columna conectada y manubrio cerca del conductor. La pose del ajolote (`RIDE_POSE`/`RIDE_AT3`, igual que `Staff.js`) se calculó para que la mano caiga en el puño.
  - **Mascotas**: shiba de cabezota con ojitos cerrados, cejitas y cola enroscada de lado; gatito de cabezota con ojos grandes, bigotes y cola de punta blanca; perico al 140 % con percha gruesa; pecera grande sobre un banquito bajo (el pez nada en un círculo más amplio en `Pets.js`).
  - Revisión: `staff_kit.py -- <out> <dir> pets` (lado a lado con la guía) y `... ride` (ajolote en la moto).
- **v8.1**: cola del shiba que se asoma por un lado de la cabeza, perico con ojitos cerrados de gusto y cola que cuelga de la percha, pecera con agua más clara (pez naranja) y orilla de vidrio. La moto con el ajolote se probó andando por la calle.

### Rep 25 y rep 40 (2026-12-18) — maquinitas con niños y domicilio por teléfono
- **Maquinitas** (`story/Arcades.js`, modelos en `tools/blender/arcade_kit.py` → `public/models/world/arcade_kit.glb`, que se carga en el mismo mapa que el kit de muebles):
  - Hay dos: `arcade_lucha` ($650), roja, con palanca y botones, y `arcade_turbo` ($1000), azul, con volante.
  - Se compran en MueblesYa → Decoración. Se desbloquean con reputación 25 (`minRep`) y hay una de cada una.
  - No cuentan como adorno. Llegan mañana en caja y se ponen solas en sus lugares fijos de la banqueta (`EXTERIOR_SLOTS` con `arcade`, en la esquina derecha, lejos de las cajas del mayorista).
  - Con la tienda abierta, a cada maquinita libre llega un niño cada `ARCADE_CONFIG.machines[tipo].every` minutos de juego. El niño es el mismo frijolito de los clientes, más chico y con una gorra de beisbol `kid_cap` pegada al hueso Head (corona roja, frente blanco y visera curva).
  - Cada niño juega y echa de 1 a 3 fichas de $5. Lo juntado se guarda en `wallet.today.arcade` y se cobra **al cierre** (`Ledger.closeDay` → `Arcades.payout`, que cobra solo lo que falta para no cobrar doble). El ticket lo muestra como "+ Maquinitas" y suma a la ganancia del día.
- **Domicilio por teléfono** (`story/DeliveryPhone.js`):
  - Hay un teléfono rojo de disco en la esquina izquierda del escritorio de la compu (`desk_phone` + `desk_phone_handset`). Se ve solo con el repartidor contratado.
  - Cuando toca un domicilio, en vez de salir solo, suena: la bocina brinca, se oye `SFX.phoneRing` (dos campanas de metal que golpea un martillito, 1.6 s sonando y 2.4 s callado) y aparece el botón "Contestar". Si nadie contesta en `ringFor` s, se pierde el pedido (−1 de reputación).
  - Al contestar se abre la **mesa de empaque**: la nota del pedido (2–3 productos de tus estantes; a veces piden algo que no tienes), una mesa con lo pedido revuelto con otros productos que no pidieron, y la caja de cartón abierta. Los productos se **arrastran** a la caja (o se tocan): si no lo pidieron, rebota con un aviso; si sí, sale del estante. Sacarlo de la caja lo regresa al estante. Las fotos de los productos son sus modelos 3D, dibujados una sola vez (`ui/productThumbs.js`, renderer temporal que se suelta al terminar).
  - "Enviar" manda la moto (`Staff._sendMoto`). Al regresar se cobra lo empacado + envío, y + propina ($10 y +0.5 de reputación) si iba completo. También se puede mandar incompleto.
  - Si se acaba el día sin mandarlo, se cancela (−1 de reputación) y lo empacado regresa a su estante.

### Tutorial v4 y escala del HUD (2026-12-18)
- **Tutorial** (`ui/Tutorial.js`, `TUTORIAL_VERSION = 4`; quien ya lo terminó lo vuelve a ver una vez):
  - Se arregló un error: `hasStock` contaba las cajas **azules** de muebles como mercancía. Al comprar la repisa se saltaba todo el Mayorista y luego te mandaba a llenar estantes sin nada que poner. Ahora solo cuentan las cajas de mercancía (`productCrates`).
  - Pasos nuevos o más claros:
    - "Así funciona tu tiendita": muebles → mercancía → precio → cobrar.
    - "Los muebles vienen vacíos", antes del Mayorista.
    - Cartón = bodega, azul = muebles.
    - El total del pedido sale de tu dinero.
    - "Cuando algo se acabe": reponer, pedir más, Banco.
  - Mientras corre el tutorial se esconde **Abrir tienda** (`.is-day` del dock del Mercado). Antes se podía tocar y abría la tienda con su animación a mitad del tutorial. La tienda se abre al final, en la pantalla "Día 1".
- **Escala del HUD** (`ui/hudScale.js`, setting `hudScale`, en la compu → Ajustes → "Tamaño de la interfaz"):
  - Opciones: Auto, 80 %, 100 %, 125 %, 150 % y 175 %.
  - Auto crece con la pantalla: 1× hasta ~1700×950, 1.15× en 1920×1080 y 1.5× en 2560×1440.
  - Se aplica con `zoom: var(--hz)` en `#ui-root`. Todas las medidas vw/vh de `styles.css` se dividen entre `--hz` para que nada se salga de la pantalla.
  - En celular acostado se multiplica por 0.62, como antes.
  - Lo que se arrastra con el mouse (mesa de empaque) convierte el movimiento con `hudZoom()`.

### AppTienda, Mejoras, mascotas escondidas, Mayorista para mañana y tutorial bloqueado (2026-12-18)
- **AppTienda** (`ui/computer/StoreApps.js` → `AppStoreApp`):
  - Pestaña **Fondos**: 8 fondos de pantalla para la compu. Clásico, Atardecer y Cuadritos son gratis. Papel picado, Nopales, Noche estrellada, Lucha libre y El Arco cuestan de $80 a $200.
  - Pestaña **Juegos**: Buscaminas, Snake y Solitario siguen gratis. **Memorama** ($120, `MemoApp`: 8 pares de íconos de productos) aparece en el escritorio al comprarlo (`osAppOwned`).
  - Los fondos son degradados y SVG en línea: no se carga ningún archivo.
  - Se guarda en Progress: `osOwned` y `wallpaper`. El fondo cambia en vivo con el evento `wallpaper:changed`.
- **Mejoras** (`UpgradesApp`): la mejora del bote de basura se mudó aquí desde MueblesYa. En MueblesYa la tarjeta del bote ahora abre Mejoras. La app está lista para sumar más mejoras.
- **Mascotas**: `PETS_CONFIG.enabled = false`. No se venden (sin pestaña en MueblesYa) y no salen en el mundo. Las que ya tenías se guardan en la partida (`Pets._kept`) y regresan si se vuelve a prender.
- **Mayorista**:
  - Se quitó Abarrotes El Rápido (`hidden`). Queda solo como precio de referencia para el dinero inicial, el agente y el ambulante.
  - Todo se pide para el día siguiente, menos lo que pidas el **día 1** (bienvenida, `Supplier.welcomeOrder`), que llega al momento.
  - **Repetir pedido de ayer**: `Supplier.lastOrder` es lo que pediste el último día que pediste. Se guarda junto con `orderedToday`.
- **Tutorial v5**:
  - Mientras corre, solo responde lo que señala (`Tutorial._guard`: captura pointer, click y wheel en `window`), más la tarjeta y "Saltar tutorial". Lo demás no hace nada y el aro da un brinquito.
  - Pasos con `free: true` (colocar y acomodar muebles en el Plano, hasta tocar Volver, y "Llena los demás") dejan tocar todo. `allow: [...]` agrega zonas permitidas (la lista del Mayorista, la ventana de Estantes, el lienzo 3D para las cajas y los lugares de los muebles).

## Reponer: encuadre según la pantalla (feedback 2026-12-18)
"El refri tiene mucho zoom y la parte de abajo no se nota". Antes cada parada usaba un ángulo fijo pensado
para 16:9 y no sabía qué tapaba la interfaz.
- **`fitStop(stop, aspect, band)`** (`restock/restockStops.js`): encuadra las secciones del mueble (de la
  etiqueta de abajo al tope, de orilla a orilla; no las puertas ni el letrero) en la franja que deja libre la
  interfaz (`hudBand()` en `RestockView`: arriba el nombre, abajo los botones, con la escala del HUD). Si con 74°
  no cabe, la cámara se aleja, pero nunca más allá de la pared (`fit.room`). Ángulo máximo 80°.
  `RestockView._framed()` compensa que `CameraRig` vuelve a abrir el ángulo en pantallas angostas.
- **Partes**: si el mueble no se lee bien en esa pantalla, su cara se parte en paradas que se recorren con ‹ ›:
  - a lo alto (`splitTall`: "arriba / en medio / abajo"), si el mueble ve a una pared o la pantalla es bajita
    (celular acostado);
  - a lo ancho (`splitWide`: "(1/2)", "(2/2)"…), si la pantalla es angosta.
  Regla: cada etiqueta de precio debe medir ~36 px o más. En un monitor normal no se parte nada.
  Al cambiar el tamaño de la ventana se recalculan, quedándose en el mismo mueble y la misma cara.
- **Cajas flotantes**: la caja y su letrero ("Leche 1/18 · En bodega 24") van a media altura de la sección, juntos
  y al ras de la etiqueta, siempre por encima de ella; ya no tapan el precio.
- **Clientes**: los que se paran entre la cámara y el mueble se esconden mientras repones (siguen comprando)
  y reaparecen al moverse o al salir de Reponer (`RestockView.update`).
- Prueba: 1600×900, 2560×1440, ventana angosta 680×889, celular acostado 844×390; refri en esquina y viendo a una
  pared; estante doble. En todos los casos cada precio se ve completo en al menos una parada.
  Capturas: `docs/renders/ingame_reponer_refri.jpg`, `ingame_reponer_canastas.jpg`, `ingame_reponer_celular.jpg`.
