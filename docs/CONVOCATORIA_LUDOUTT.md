# JUNO · Mini Súper: propuesta para el Concurso de juegos lúdicos educativos (UTT · Plurales MX)

> Borrador para el equipo. Los datos marcados con **[EQUIPO]** los tienen que llenar ustedes.
> Ojo: la fecha límite de inscripción del PDF era el **2 de noviembre de 2026**. Confirmen con Plurales MX si siguen dentro del concurso antes de entregar.

---

## 1. Nombre y descripción del juego

**JUNO · Mini Súper** es un videojuego web en 3D donde el jugador es dueño de una tiendita de barrio.
Decide qué comprar al proveedor, qué precio poner, cómo acomodar la tienda y cómo atender a cada cliente en la caja.
Al cerrar cada día ve sus números (ventas, costos, ganancia y flujo de caja) y aprende de sus decisiones.

- Plataforma: navegador web en computadora (Three.js + JavaScript). No hay que instalar nada.
- Equipo: **[EQUIPO: nombres, matrículas y cuatrimestre, máximo 3 integrantes]**

## 2. Objetivo educativo

Que el jugador entienda, **tomando decisiones**, cómo funciona un pequeño negocio:

- la diferencia entre vender y ganar;
- cómo el precio, el costo y el inventario afectan la ganancia;
- por qué la atención al cliente y la confianza (reputación) hacen crecer el negocio.

## 3. Conceptos de emprendimiento que aborda

| Concepto | Dónde se vive en el juego |
|---|---|
| Ingreso, costo y ganancia | Cada venta. Cierre del día con estado de resultados |
| Margen | Al cambiar precios. Meta "margen de 25 % o más" |
| Precio, oferta y demanda | Precio arriba del mercado → algunos clientes no compran. Ofertas → venden más, ganan menos por pieza |
| Inventario y venta perdida | Estantes que se vacían, bodega, cliente que no encuentra lo que busca |
| Proveedores y crédito | Dos proveedores (rápido y caro, o barato y al día siguiente). El mayorista fía más unidades con más reputación |
| Flujo de caja e inversión | Comprar mercancía hoy para venderla mañana: "Flujo de caja" del día |
| Atención al cliente y propuesta de valor | Café en mano, cobrar rápido, dar el cambio exacto, tienda surtida |
| Costo de oportunidad (el tiempo) | Reponer toda la tienda de golpe cuesta 2–3 horas sin ventas |
| Identidad del negocio | Editor del letrero de la tienda |

Temas de la convocatoria que cubre: **toma de decisiones y solución de problemas**, **desarrollo y crecimiento de emprendimientos**, **propuesta de valor y atención a las necesidades del mercado**, **modelo de negocio** (comprar, transformar con servicio y vender).

## 4. Público

Estudiantes de secundaria, preparatoria y primeros cuatrimestres de universidad (13 años en adelante), y cualquier persona que quiera empezar un negocio pequeño sin conocimientos previos de finanzas.

## 5. Mecánica y reglas principales

1. **El día dura de 8:00 a 22:00.** El reloj corre aunque la tienda esté cerrada.
2. **Abrir y cerrar:** clic en el letrero "ABIERTO / CERRADO" de la puerta.
3. **Cobrar (vista Cajero):**
   - arrastra los productos a la bolsa;
   - prepara café o calienta comida en el mueble de atrás;
   - abre la caja y entrega el cambio exacto.
   - El cambio de más es dinero perdido. El cambio de menos enoja al cliente y baja la reputación.
   - **Modo reto:** la pantalla de la caja no dice el cambio y hay que calcularlo.
4. **Surtir:**
   - pide mercancía al proveedor (cuesta dinero);
   - acomódala a mano en la vista Reponer (las frutas y verduras van en canastas).
   - "Reponer toda la tienda" de un golpe adelanta el reloj 2–3 horas sin ventas.
5. **Precios:** cada producto puede subir o bajar de precio. Si está muy caro, algunos clientes no lo compran.
6. **Reputación (0 a 100):** sube si los clientes salen contentos. Con más reputación llegan más clientes y el mayorista fía más unidades al día.
7. **Metas del día:** 3 metas por día (por ejemplo "Atiende a 6 clientes", "Da el cambio exacto a todos"). Se califican al cerrar.
8. **Se gana** haciendo crecer la tienda día con día: más dinero, más reputación y más metas cumplidas.

## 6. Formato

Videojuego web funcional (prototipo jugable).
- Para jugar en desarrollo: `npm install` y luego `npm run dev`.
- Para publicar: `npm run build` genera la carpeta `dist/`, que se puede subir a cualquier hosting estático.

## 7. Cómo el juego facilita el aprendizaje

- **Aprender haciendo:** cada concepto aparece primero como una situación del juego. Por ejemplo, el cliente no encontró un producto y se fue. Después la **Libreta del emprendedor** le pone nombre: "Venta perdida".
- **Retroalimentación inmediata:** el **cierre del día** muestra un estado de resultados sencillo:
  - Ventas − Costo de lo vendido = Ganancia bruta, con su margen;
  - pérdidas por cambio;
  - Ganancia del día;
  - Flujo de caja.
  - Después da **un consejo** según cómo le fue al jugador.
- **Metas claras y medibles:** 3 metas por día con barra de avance. Convierten los conceptos en objetivos concretos.
- **Progresión:** 12 conceptos se desbloquean jugando. La libreta muestra cuántos lleva y una gráfica de ventas contra ganancia de los últimos días.
- **Tutorial guiado** de 6 pasos la primera vez (se puede repetir desde la libreta).
- **Matemáticas aplicadas:** calcular el cambio en "modo reto" y el margen al poner precios.

## 8. Guion de demostración (5 minutos)

1. **(30 s) Presentación:** el problema es que emprender da miedo porque no entendemos los números. JUNO lo enseña jugando.
2. **(1 min) Tutorial:** abrir la tienda con el letrero de la puerta y pasar a la caja.
3. **(1 min 30 s) Venta con café:**
   - embolsar y preparar el café (la cámara se acerca a la cafetera, la tapa cae);
   - cobrar, con el modo reto activado para calcular el cambio en voz alta.
4. **(1 min) Decisión de negocio:** pedir mercancía, toparse con el límite de crédito del mayorista y explicar la reputación. Subir un precio y ver la etiqueta en el estante.
5. **(1 min) Cierre del día:** leer el estado de resultados, las metas y el consejo. Abrir la libreta, en "Conceptos" y "Tus números".

## Cómo responde a los criterios de evaluación

| Criterio (peso) | Lo que tenemos |
|---|---|
| Innovación y creatividad (20 %) | Tienda 3D con estilo propio (muebles hechos en Blender, filtro pixel art opcional). Letrero personalizable. Clientes con personalidad |
| **Valor educativo y claridad (25 %, desempate)** | Libreta del emprendedor, cierre del día con estado de resultados, metas diarias, tutorial y modo reto de la caja |
| Diseño, dinámica y experiencia (20 %) | Interfaces ilustradas, cursor de manita, cámara que se acerca al preparar, letrero que se voltea |
| Funcionalidad y viabilidad técnica (20 %) | Corre en el navegador sin instalar, guarda la partida sola y renderiza a menor resolución con el filtro (más ligero) |
| Presentación (15 %) | Guion de 5 minutos (sección 8) |

## Pendientes del equipo antes de entregar

- [ ] Confirmar con Plurales MX si la inscripción sigue abierta (el plazo del PDF ya pasó).
- [ ] Llenar los datos del equipo **[EQUIPO]**.
- [ ] **Uso de IA:** el desarrollo se hizo con ayuda de un asistente de IA (programación y modelos 3D generados por código). La convocatoria pide proyectos "originales y desarrollados por los integrantes del equipo". Pregunten a la organización si se permite y **declárenlo** en la entrega para evitar problemas.
- [ ] Probar el juego en la computadora donde se va a presentar (navegador actualizado).
- [ ] Preparar la presentación breve (diapositivas) con capturas del juego.
