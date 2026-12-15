/**
 * Conceptos de emprendimiento que el jugador va "descubriendo" al jugar (Libreta del emprendedor).
 * Cada concepto se desbloquea con algo que pasa en el juego (ver Ledger: CONCEPT_TRIGGERS),
 * así lo lee justo cuando lo acaba de vivir.
 *
 * Lenguaje pensado para secundaria y prepa: corto, con un ejemplo de la propia tienda.
 */
export const CONCEPTS = [
  {
    id: 'ingreso',
    title: 'Ingreso (venta)',
    text: 'Es el dinero que entra cuando vendes. Si un cliente compra 2 refrescos de $20, tu ingreso es $40.',
    tip: 'Vender mucho no es lo mismo que ganar mucho: falta restar lo que te costó.',
  },
  {
    id: 'costo',
    title: 'Costo',
    text: 'Lo que pagas al proveedor por cada producto. En la ventana de pedidos lo ves en la columna "Costo".',
    tip: 'Comparar proveedores (rápido pero caro, o barato pero tarda) es parte del negocio.',
  },
  {
    id: 'ganancia',
    title: 'Ganancia',
    text: 'Precio de venta menos costo. Si compras una manzana en $31 y la vendes en $40, ganas $9 por cada una.',
    tip: 'Ganancia del día = lo que vendiste − lo que te costó lo vendido − lo que perdiste (por ejemplo, cambio de más).',
  },
  {
    id: 'cambio',
    title: 'Dar el cambio',
    text: 'Cambio = lo que te pagan − el total. Si la cuenta es $73 y te dan $100, regresas $27.',
    tip: 'Contar mal es perder dinero (o clientes). Prueba el "modo reto" de la caja para calcularlo tú.',
  },
  {
    id: 'inventario',
    title: 'Inventario',
    text: 'Todo lo que tienes para vender: en los estantes y en la bodega. Es dinero convertido en mercancía.',
    tip: 'Si compras demasiado, tu dinero se queda "parado" en la bodega; si compras poco, se te acaba.',
  },
  {
    id: 'margen',
    title: 'Margen',
    text: 'Qué parte del precio es ganancia: (precio − costo) ÷ precio × 100. Manzana: (40 − 31) ÷ 40 = 22 %.',
    tip: 'Con el margen puedes comparar productos baratos y caros en la misma escala.',
  },
  {
    id: 'oferta_demanda',
    title: 'Precio, oferta y demanda',
    text: 'Si cobras arriba del precio del mercado, algunos clientes no compran. Si bajas el precio, vendes más pero ganas menos por pieza.',
    tip: 'El mejor precio no es el más alto: es el que deja más ganancia en total.',
  },
  {
    id: 'venta_perdida',
    title: 'Venta perdida',
    text: 'Cuando un cliente busca algo y no lo encuentra en el estante, esa venta se pierde (y se va menos contento).',
    tip: 'Revisa qué se acaba primero: esos productos son los que más demanda tienen.',
  },
  {
    id: 'credito',
    title: 'Crédito con el proveedor',
    text: 'El mayorista te fía cierta cantidad de unidades al día. Con más reputación, confía más en ti y te vende más.',
    tip: 'La confianza también es un activo del negocio: se gana con el tiempo y se pierde rápido.',
  },
  {
    id: 'reputacion',
    title: 'Reputación',
    text: 'Lo que opinan los clientes de tu tienda. Sube si los atiendes bien y hay de todo; baja si esperan mucho o no encuentran nada.',
    tip: 'Más reputación = más clientes y más crédito con el proveedor.',
  },
  {
    id: 'flujo',
    title: 'Flujo de caja',
    text: 'El dinero que entró hoy menos el que salió (por ejemplo, pedidos). Un día puede salir más del que entra si invertiste en mercancía.',
    tip: 'No es lo mismo que la ganancia: la mercancía que compraste hoy la vendes mañana.',
  },
  {
    id: 'gasto_fijo',
    title: 'Gastos fijos',
    text: 'Son los que pagas aunque no vendas nada, como el recibo de luz: los refris están prendidos todo el día. Por eso un día sin abrir es un día con pérdida.',
    tip: 'Primero hay que vender lo suficiente para cubrir los gastos fijos; lo que sobra ya es ganancia.',
  },
  {
    id: 'tiempo',
    title: 'El tiempo también cuesta',
    text: 'Mientras repones toda la tienda de golpe, el reloj avanza 2 o 3 horas y no vendes nada. Ese tiempo es dinero que dejas de ganar.',
    tip: 'Reponer poco a poco mientras está abierto también es una decisión de negocio.',
  },
];

export const CONCEPTS_BY_ID = Object.fromEntries(CONCEPTS.map((c) => [c.id, c]));
