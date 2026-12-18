/**
 * Tipos de cliente (documento de diseño, "Tipos de Clientes").
 * El color tiñe el modelo; los multiplicadores ajustan su comportamiento.
 *
 *  - patience:  multiplica los minutos que aguanta en la caja
 *  - browse:    multiplica el tiempo que tarda frente a cada estante
 *  - extraItems: productos de más que suele llevar
 *  - honesty:   probabilidad de devolver el cambio que le diste de más
 *  - dislikes:  lo que le molesta: sucio, desorden, mucha gente, mucha variedad, sin ofertas
 *  - messy:     multiplica la probabilidad de tirar basura
 *  - lines:     frases al pagar según el resultado (null = no dice nada)
 */
export const CUSTOMER_TYPES = {
  agresivo: {
    label: 'Agresivo',
    color: 0xd9434a,
    weight: 1,
    patience: 0.6,
    browse: 0.8,
    extraItems: 0,
    honesty: 0.25,
    messy: 1.6,
    dislikes: ['desorden', 'sucio', 'mala calidad'],
    lines: {
      ok: ['Ya era hora.', 'Gracias.'],
      shortSmall: ['¿Y lo demás? Pensé que era más.'],
      shortBig: ['¡Ratero! No vuelvo.'],
      overReturn: ['Te equivocaste, toma.'],
      impatient: ['¡Qué lento! Me voy.'],
    },
  },
  desconfiado: {
    label: 'Desconfiado',
    color: 0xc04fd9,
    weight: 1,
    patience: 1.0,
    browse: 1.8,
    extraItems: 0,
    honesty: 0.8,
    messy: 0.6,
    dislikes: ['mucha gente', 'mucha variedad'],
    lines: {
      ok: ['Mmm… está bien. Gracias.'],
      shortSmall: ['Pensé que era más…'],
      shortBig: ['¡Ratero! Lo sabía.'],
      overReturn: ['Me diste de más. Ten, no quiero problemas.'],
      impatient: ['Aquí hay algo raro. Me voy.'],
    },
  },
  fiel: {
    label: 'Fiel',
    color: 0x4b55d9,
    weight: 1,
    patience: 1.4,
    browse: 0.9,
    extraItems: 0,
    honesty: 0.95,
    messy: 0.4,
    dislikes: [],
    lines: {
      ok: ['¡Gracias, nos vemos mañana!', 'Como siempre, gracias.'],
      shortSmall: ['Pensé que era más… bueno.'],
      shortBig: ['Oye… me diste mal el cambio.'],
      overReturn: ['Me diste de más, aquí tienes.'],
      impatient: ['Hoy no puedo esperar, vuelvo luego.'],
    },
  },
  impulsivo: {
    label: 'Impulsivo',
    color: 0xf08a3a,
    weight: 1,
    patience: 0.9,
    browse: 0.5,
    extraItems: 1,
    honesty: 0.5,
    messy: 1.5,
    dislikes: ['sin ofertas'],
    lines: {
      ok: ['¡Listo, gracias!', '¡Gracias!'],
      shortSmall: ['¿Eh? Pensé que era más.'],
      shortBig: ['¡Ratero!'],
      overReturn: ['¡Uy, me diste de más! Toma.'],
      impatient: ['¡Ay, ya me voy!'],
    },
  },
  indeciso: {
    label: 'Indeciso',
    color: 0xe8d33c,
    weight: 1,
    patience: 1.1,
    browse: 2.0,
    extraItems: 0,
    honesty: 0.6,
    messy: 1,
    dislikes: ['mucha variedad'],
    lines: {
      ok: ['Creo que es todo… gracias.'],
      shortSmall: ['¿Era así? Pensé que era más…'],
      shortBig: ['Eso no está bien… ¡ratero!'],
      overReturn: ['¿Me diste de más? Creo que sí, toma.'],
      impatient: ['Mejor regreso otro día…'],
    },
  },
  silencioso: {
    label: 'Silencioso',
    color: 0xeeeeee,
    weight: 1,
    patience: 1.0,
    browse: 1.2,
    extraItems: 0,
    honesty: 0.5,
    messy: 0.8,
    dislikes: ['mucha gente'],
    lines: {
      ok: null,
      shortSmall: ['…'],
      shortBig: ['Ratero.'],
      overReturn: ['…(te regresa el dinero)'],
      impatient: null,
    },
  },
  // Etapa 24: clientes especiales. weight 0 = nunca salen al azar; los manda story/Specials.js.
  ratero: {
    label: 'Ratero',
    color: 0x3a3f4a,
    weight: 0,
    patience: 1.0,
    browse: 1.6,
    extraItems: 1,
    honesty: 0,
    messy: 1.2,
    dislikes: [],
    lines: { ok: null, shortSmall: null, shortBig: null, overReturn: null, impatient: null },
  },
  alien: {
    label: 'Visitante',
    color: 0x6fd65f,
    weight: 0,
    patience: 3.0,
    browse: 0.8,
    extraItems: 1,
    honesty: 1,
    messy: 0,
    dislikes: [],
    lines: {
      ok: ['Bip. Cambio correcto. Eficiencia terrícola: alta.'],
      shortSmall: ['Bup… faltan unidades monetarias.'],
      shortBig: ['¡Bup! Cambio incorrecto. Reportaré a la nave.'],
      overReturn: ['Exceso detectado. Devuelvo.'],
      impatient: ['Tiempo agotado. Regreso a la nave.'],
    },
  },
  beto: {
    label: 'Don Beto',
    color: 0x9b6a3c,
    weight: 0,
    patience: 2.0,
    browse: 1.0,
    extraItems: 0,
    honesty: 1,
    messy: 0.2,
    dislikes: [],
    lines: {
      ok: ['Gracias, mijo. Dios se lo pague.'],
      shortSmall: ['Me falta tantito cambio, ¿no?'],
      shortBig: ['Ay, mijo, me dio muy poquito cambio.'],
      overReturn: ['Me dio de más, tenga.'],
      impatient: ['Ya me voy, mijo, otro día vengo.'],
    },
  },
};

export function pickCustomerType() {
  const entries = Object.entries(CUSTOMER_TYPES);
  const total = entries.reduce((s, [, t]) => s + t.weight, 0);
  let r = Math.random() * total;
  for (const [id, t] of entries) {
    r -= t.weight;
    if (r <= 0) return id;
  }
  return entries[0][0];
}

/** Cuándo se activa cada molestia (ver CustomerManager.checkDislikes). */
export const DISLIKE_CONFIG = { voiceChance: 0.7, crowd: 6, variety: 34, leaveChance: { sucio: 0.4, desorden: 0.3, 'mucha gente': 0.4 } };
