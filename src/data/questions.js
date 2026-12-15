/**
 * Preguntas que hacen algunos clientes en la caja (sobre todo los desconfiados).
 * Cada respuesta: { text, good } · good = true sube la reputación, false la baja.
 * reply: lo que dice el cliente después ([si fue buena, si fue mala]).
 */
export const QUESTIONS = [
  {
    text: '¿Esto no está caducado?',
    answers: [
      { text: 'No, llegó esta semana.', good: true },
      { text: 'Quién sabe, revíselo usted.', good: false },
    ],
    reply: ['Ah, bueno.', 'Mmm… qué mal servicio.'],
  },
  {
    text: '¿Me lo puede dejar más barato?',
    answers: [
      { text: 'Lo siento, ese es el precio.', good: true },
      { text: '¡No! Pague o váyase.', good: false },
    ],
    reply: ['Bueno, ni modo.', '¡Qué grosero!'],
  },
  {
    text: '¿Aceptan tarjeta?',
    answers: [
      { text: 'Por ahora solo efectivo, disculpe.', good: true },
      { text: 'No.', good: false },
    ],
    reply: ['Está bien, traigo efectivo.', 'Mmm…'],
  },
  {
    text: '¿A qué hora cierran?',
    answers: [
      { text: 'A las diez de la noche.', good: true },
      { text: 'Cuando yo quiera.', good: false },
    ],
    reply: ['Gracias.', '…Ok.'],
  },
  {
    text: '¿Este billete sí lo aceptan? Está un poco roto.',
    answers: [
      { text: 'Sí, no se preocupe.', good: true },
      { text: 'Ese billete es falso.', good: false },
    ],
    reply: ['Qué amable.', '¡¿Me está diciendo ladrón?!'],
  },
];

/** Probabilidad de preguntar, por tipo de cliente (los demás: default). */
export const QUESTION_CHANCE = { desconfiado: 0.7, indeciso: 0.35, default: 0.12 };
