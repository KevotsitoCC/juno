# JUNO — Mini Súper

Simulador de administración de un pequeño mercado, 3D low poly, para navegador.
Three.js + Vite. Documento de diseño: `docs/` (ver ARCHITECTURE.md).

## Uso
```
npm install
npm run dev      # http://localhost:5173
npm run build    # genera dist/ (se puede abrir desde cualquier ruta)
```
Controles: botones superiores o teclas **1** Mercado · **2** Cajero · **3** Reponer · **4** Manage.
Cajero y Reponer están dentro de la tienda y conectan entre sí; **Manage solo se abre desde Mercado** (afuera).
En la vista Cajero: **← →** o **A D** para girar (mostrador ↔ cafetera y microondas); también llevando el mouse a un borde.
Vista Mercado: **Abrir mercado** para que lleguen clientes; el reloj (arriba a la derecha) cambia la velocidad x1/x2/x3.
Vista Cajero (cobrar):
1. Arrastra con el mouse cada producto del mostrador a la **bolsa de papel**.
2. El cliente paga con un billete redondo (queda en la charola).
3. Lleva el mouse al **borde inferior** (o **S** / **↓**) para mirar la caja del cambio y haz clic en billetes y monedas.
   Clic en una ficha de "En tu mano" la regresa.
4. Mira arriba (**borde superior**, **W** / **↑**) y haz clic en la **charola** para entregar el cambio.

Inventario:
- Vista Mercado → **Pedir mercancía** (se paga al costo, por paquete de 6). Las cajas llegan afuera: haz clic en cada una (o en "Meter las cajas a la bodega").
- Vista Manage → clic en un refrigerador o estante: existencias de cada sección, costo, precio y ganancia, **Reponer** desde la bodega
  y cambiar qué producto va en cada sección (solo lo que corresponde: la leche, en refrigerador). **Reponer toda la tienda** llena todo lo que se pueda.
- Si una sección se vacía, los clientes no encuentran el producto ("No hay…"); si no encuentran nada, se van sin comprar.

Etapas 5 a 8:
- **Proveedores:** en el pedido eliges "Abarrotes El Rápido" (llega al momento, +10 %) o "Mayorista del Centro" (−15 %, llega al día siguiente).
- **Precios:** en la ficha del mueble, − / + junto al precio (de $1 al doble del mercado). Caro = algunos clientes lo dejan.
- **Reputación** (barra de arriba, 0–100): sube al atender bien y baja con cambio de menos, clientes que se van, basura y precios caros. Con más reputación llegan más clientes.
- **Basura:** los clientes tiran cosas. En Manage se limpia con clic o arrastrando el cursor encima.
- **Caja:** algunos clientes preguntan algo (elige la respuesta) o piden pizza, hot dog, maruchan o café: voltea al mueble de atrás (A/D)
  y haz clic en el microondas, el garrafón o la cafetera. Uno al día puede ser **Mystery Shopper** y califica la tienda al pagar.
- **Mover muebles:** con el mercado cerrado y sin clientes, en la ficha del mueble → Mover (clic para dejarlo, R gira, Esc cancela) o Girar 90°.
- **Letrero:** Mercado → Editar letrero (texto, colores y pincel).
- **Partida guardada:** se guarda sola en el navegador. Mercado (cerrado) → Nueva partida para empezar de cero.

Etapa 9 (orientación, Reponer y preparación):
- **Reponer (tecla 3):** la cámara se para frente a cada estante o refrigerador (‹ › en los bordes, o A / D, para pasar al siguiente).
  Donde falta producto flota una caja con su etiqueta: clic en la caja o en la repisa y se acomoda lo que haya en la bodega.
  "Reponer todo este mueble" llena todas sus secciones. Etiqueta roja = no hay en la bodega.
- **Preparación:** el microondas abre la puerta, gira el plato y cuenta los segundos; la cafetera y el garrafón sirven con chorro y vapor.
  Cuando dice **LISTO** (luz verde), haz clic otra vez en el aparato para sacarlo: vuela al mostrador.
- Corregidos: caja registradora (teclado y pantalla hacia el cajero), banca de afuera (mira a la calle) y postes de luz.

Muebles y local con texturas (Etapa 10): se generan con Blender desde `tools/blender/store_kit.py` → `public/models/furniture/` y `public/textures/` (ver docs/ARCHITECTURE.md).

Etapa 11 (lista del equipo y capa educativa):
- **Abrir / cerrar:** clic en el letrerito ABIERTO / CERRADO de la puerta (vista Mercado). El reloj corre aunque esté cerrada.
- **Reponer toda la tienda** (Manage) cuesta 2–3 horas de reloj sin ventas. El mayorista te vende un máximo de unidades al día que sube con la reputación.
- **Frutas y verduras** van en canastas: se reponen a mano en la vista Reponer. Los estantes tienen etiquetas de precio.
- **Caja:**
  - la pantalla de la registradora muestra total, pago y cambio;
  - "Modo reto" en el panel de la venta oculta el cambio para calcularlo;
  - el café se entrega en la mano del cliente.
- **Libreta del emprendedor** (botón "Libreta" o **L**): metas del día, tus números y conceptos de emprendimiento. Al cerrar el día sale el resumen con tu ganancia.
- **Filtro pixel art:** Mercado → "Filtro pixel art" (sí / no). Solo afecta al mundo 3D, no a la interfaz.
- Propuesta para la convocatoria: `docs/CONVOCATORIA_LUDOUTT.md`.

Etapa 12 (café del documento JUNO 2D y pendientes del equipo):
- **Café:** voltea al mueble de atrás y haz clic en la cafetera para acercarte.
  1. Arrastra un vaso de la pila (arriba de la cafetera) a la rejilla.
  2. Mantén presionado **NEGRO** o **LECHE**. Al soltar sigue saliendo un poco: suelta antes del borde.
  3. Arrastra al vaso lo que pidió el cliente: **tapa**, **palito** o **protector**.
  4. Arrastra el vaso al borde de la pantalla: volteas al mostrador. Suéltalo ahí.
  - Si casi no tiene café, el cliente no lo paga y lo tiras (sale en la libreta como "Café tirado").
- **Escáner:** pasa cada producto por el cuadro rojo del mostrador antes de meterlo a la bolsa.
- **De noche** se prenden las lámparas de la tienda. **Al cerrar**, los clientes que siguen adentro se van y baja la reputación.
- **Cámara del cajero:** sigue un poco al mouse; para voltear, deja el mouse un momento en el borde.
- **Cajón:** monedas más grandes y letreros con el valor, para leerlas con el filtro pixel art.
- **Fondo:** otras tiendas de la colonia y el centro al fondo (un local está "EN VENTA").

Etapa 13 (Tijuana y ambiente):
- Los clientes también piden pizza, hot dog o maruchan aunque no tengas: si no hay, pierdes esa venta. Pídelos en Mercado → Pedir mercancía.
- El Arco de Tijuana se ve al fondo. El cielo tiene nubes, sol, luna, estrellas y de vez en cuando pasan pájaros.
- Muy de vez en cuando pasa la burrocebra por la calle.
- Modelos del equipo más ligeros: `blender -b --factory-startup --python tools/blender/optimize_glb.py -- entrada.glb salida.glb 512`.

Etapa 14 (dirección de arte):
- Contornos y sombras de color al estilo pixel art 3D; edificios de Tijuana, nubes y gaviotas nuevas hechas en Blender.
- La tienda tiene toldos de rayas, pilastras, zoclo pintado, carteles HAY HIELO / RECARGAS y cosas en la azotea.
- Los clientes hablan en una caja abajo, letra por letra y con sonidito.
- En celular pide girar a horizontal.
- Regenerar el kit: `blender -b --factory-startup --python tools/blender/city_kit.py -- public/models/world [carpeta_renders]`.

Etapa 15 (lista del equipo, primera parte):
- Manage: arrastra en el piso para girar la vista, rueda o pellizco para acercar, Q / E y + / −, o los botones del panel. Arrastra un mueble para moverlo.
- Toca la reputación (⭐) para ver qué la sube, qué la baja, para qué sirve y qué pasó hoy. Cada cambio sale flotando con su motivo.
- Recibo de luz: se cobra al cerrar cada día, abras o no ($30 + $18 por refri + $8 la cafetera). Un día sin abrir sale en pérdida.
- Los postes alumbran de noche.

Etapa 16 (la computadora y una interfaz más limpia):
- En la caja, voltea a la derecha (o `D`): ahí está la computadora. "Usar computadora" (o clic en el monitor, o `S`) la prende.
  Apps: Mayorista (pedir), Banco (dinero, días y reputación), Estantes (mapa → Reponer), Plano (→ Manage), Libreta y Ajustes. El reloj sigue corriendo: si llega un cliente sale un aviso.
- Mercado solo tiene dos botones grandes abajo (abrir/cerrar o empezar el día, y el letrero). Las cajas del proveedor tienen una flecha: clic y entran brincando a la bodega.
- Ya no está la cajita de abajo a la izquierda. Reponer tiene un minimapa para saltar entre muebles y esconde lo que tapa; los refris abren sus puertas y los productos caen uno por uno.
- La libreta es una libreta: hojas rayadas, espiral, separadores y letra a mano (Gochi Hand, licencia OFL, en `public/fonts`).
- Mayorista en lista: tocas un producto y lo ves girando en 3D (arrástralo para girarlo) con lo que cuesta, en cuánto lo vendes y + / −.
- Arriba ya no están dinero ni reputación (viven en la compu y en la pantallita del monitor: ★ y $). El reloj es un reloj de pared con "Día N" y sol o luna.
- "Empezar día": la cámara mira al cielo y amanece. "Abrir tienda" (la primera vez del día): acercamiento al letrero que pasa a ABIERTO.
- Mercado tiene "Entrar a la tienda". El cierre del día sale impreso como ticket, renglón por renglón (clic = sale todo).

Etapa 17 (comentarios del equipo):
- Cobrar: `Espacio` entrega el cambio / despide al cliente. El ticket del cierre se cierra con la ✕ o `Esc` (para acomodar en la noche).
- Manage: mientras arrastras un mueble, `Ctrl` o la rueda lo giran. La rueda acerca hacia donde apunta el mouse; de cerca la cámara baja un poco.
- Libreta 3D sobre el mostrador (clic = abrir); los separadores salen por la derecha. Ya no está en la compu.
- Cajones del escritorio que se abren, con 6 secretos (notitas). Buscaminas en la compu.
- Basura más grande, con sombra y un globito que rebota en Manage. Líquidos tirados: clic → zoom y trapo para tallar.
- Arco de Tijuana más grande y dorado. Marcas parodia (Tokis Fuego, Chesitos, Chipotas, Cola Loca, Cola Azulita, Sopa Marucha).
- Reloj de pared de tiendita (aro de metal y números).

Etapa 18 (versión 0.18.0):
- Sin logo, sin pestañas de vistas y sin la línea de pistas; el reloj se queda. En la caja, "Salir" arriba a la izquierda.
- Toda la interfaz se esconde durante las transiciones y cinemáticas. El tutorial va arriba a la izquierda.
- Botón de pantalla completa en celular (Android; iPhone no lo permite en páginas web).
- Libreta: solo adentro (caja). El botón es una libreta dibujada; la libreta sube desde abajo, baja al cerrar,
  y las hojas vuelan hacia arriba (siguiente) o bajan (anterior). Lleva la versión del juego. Libreta 3D rehecha.
- Las notitas de los secretos se van solas (o al cerrar el cajón).
- Minimapa de Reponer: los estantes de dos caras salen partidos (lado A / lado B).
- Plano: lo de afuera de la tienda se oscurece. Clic izquierdo arrastra la vista, clic derecho gira.
- Clientes: los que no están en la caja hablan en un globo sobre su cabeza; el de la caja, abajo.
- Ticket del cierre: sale ya impreso, en 3 jalones ("chu, chu, chu").
- Si el cliente pregunta algo, primero se contesta: antes no se puede escanear, preparar, tomar dinero ni entregar.
- Al entregar el cambio, la cámara sube sola del cajón al mostrador.
- Reloj despertador e íconos de los botones dibujados a mano (`ui/doodles.js`), con el estilo de la libreta.

Etapa 19 (vista de servicio y muebles, versión 0.19.0):
- Muebles: nada puede ir en la entrada; los estantes de dos caras necesitan libres el frente y la parte de atrás
  (no van pegados a la pared). Al arrastrar, flechas en el piso: verde = cara libre, roja = tapada.
- Vista de servicio como en el documento: repisa de sopas arriba; abajo microondas, cafetera de dos boquillas,
  objetos para el café y garrafón. Modelos nuevos en Blender con rejillas, cables, contactos y desgaste.
- Sopa: arrástrala de la repisa al dispensador, clic en el switch rojo (sale agua), clic otra vez (se corta).
  Poca agua = dura; de más = se derrama. Clic para taparla y llévala al borde de la pantalla para entregarla.
- Microondas: arrastra el pedido del platito (la puerta se abre al pasar), suéltalo adentro, teclea el tiempo
  del empaque e INICIAR. Muy poco = crudo; de más = quemado (o carbonizado: no te lo pagan).
- Café: los vasos y accesorios están en su porta-objetos; si se llena de más, escurre y el charco crece.

Etapa 20 (progresión, versión 0.20.0):
- La tienda empieza vacía: solo la caja, el mueble de atrás y la compu. Las partidas de antes ya no se cargan.
- El dinero inicial alcanza exacto para un estante, un refri y 2 paquetes de cada uno de sus productos.
- App nueva en la compu, **MueblesYa**: muebles (llegan al momento, con la tienda cerrada), aparatos
  (microondas, garrafón, cafetera: hasta comprarlos no se ven ni los piden) y decoración para la banqueta.
- Los primeros días llegan pocos clientes (día 1: máximo 2 adentro); desde el día 6 es lo normal.
- Vendedor ambulante: Don Chuy llega el día 2 y luego cada 3 días hasta las 3 pm, con ofertas de un solo día.
- Tutorial nuevo para la tienda vacía (sale otra vez aunque ya hayas hecho el anterior).

Etapa 20.1 y 20.2 (versión 0.20.2):
- Tutorial guiado: resalta lo que hay que tocar, el reloj se detiene; empieza en el taller del letrero.
  Al terminar sale "Día 1" en grande y la primera noche explica cómo prepararte. Funciona en celular.
- Se arranca con una **repisa de pared** chica (un solo lado) y el refri; el Mayorista solo vende lo básico.
- **Agente de productos** (días 3, 6, 9…): solo él vende los productos que el Mayorista no maneja.
- En Reponer: toca una repisa para elegir qué producto va ahí y su etiqueta para cambiar el precio.
- Contestar al cliente ya no bloquea escanear (solo el cambio). "Partida nueva" vuelve a mostrar el tutorial.
- Se arregló arrastrar productos en la caja. Al atender ya no hay tarjeta: las preguntas salen en el diálogo del
  cliente. Los precios del refri se ven y sus puertas se quedan abiertas al reponer. "Modo reto" está en Ajustes.
- La tarjeta de la venta desapareció: en tus primeras 3 ventas un globito te dice qué hacer. Los calentables salen en
  tickets con dibujitos. MueblesYa tiene iconos pixelados. Don Chuy y el agente usan el modelo de los clientes con ropa.

Etapa 21 (versión 0.21.2):
- Ajustes del equipo: la meta de cambio exacto cuenta clientes, el ticket del cierre solo tiene "Volver" y el papel
  sale de la impresora, reloj de pared, tickets de comida junto al reloj y avisos del primer cliente y de la basura.
- **Inventario de muebles**: lo que compras en MueblesYa llega al día siguiente en una caja azul a la banqueta
  (el kit del día 1 llega el mismo día, "envío de bienvenida"). Al meterla, el mueble pasa a la barra del Plano.
- **Plano como editor**: barra de inventario abajo (Muebles · Decoración), herramientas a la izquierda con "Volver".
  Arrastra o toca para colocar; "Guardar" regresa un mueble a la barra.
- **Decoración** para el piso, la pared y la banqueta (planta, cuadro del Arco, letrero "Hoy no fío", nopal,
  Catrina, papel picado, talavera). Don Chuy trae piezas que solo él vende. Lo de pared se pega solo al muro.

Modelos 3D del equipo: `node tools/import-models.mjs "<carpeta JUNO>"` los optimiza y copia a `public/models/`.
