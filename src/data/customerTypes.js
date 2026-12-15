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
