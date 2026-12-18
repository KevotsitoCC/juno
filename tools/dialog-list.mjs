/**
 * Genera docs/DIALOGOS.md: la lista de todo lo que dicen los clientes, para que el equipo la cambie a su estilo.
 * Uso: node tools/dialog-list.mjs
 * Las frases viven en src/data/customerTypes.js (por tipo de cliente), src/data/questions.js (preguntas en la caja)
 * y en los personajes especiales de src/story/ (ratero, Don Beto, mañosos, alien).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { CUSTOMER_TYPES } from '../src/data/customerTypes.js';
import { QUESTIONS } from '../src/data/questions.js';

const KEY_LABEL = {
  greet: 'Al llegar a la caja', ok: 'Cambio correcto', shortSmall: 'Le diste poquito cambio de menos', shortBig: 'Le diste mucho cambio de menos',
  overReturn: 'Le diste de más (y lo regresa)', impatient: 'Se desesperó y se fue', dislike: 'Algo no le gustó', thanks: 'Gracias',
};
let md = '# Diálogos de JUNO\n\nCambia lo que quieras (en tu estilo, menos formal) y pásanos el archivo: lo copiamos al juego.\n' +
  'Generado con `node tools/dialog-list.mjs`. No cambies los nombres entre `código`.\n\n## Clientes (src/data/customerTypes.js)\n';
for (const [id, t] of Object.entries(CUSTOMER_TYPES)) {
  if (!t.lines) continue;
  md += `\n### ${t.label} \`${id}\`\n`;
  for (const [key, lines] of Object.entries(t.lines)) {
    md += `- **${KEY_LABEL[key] ?? key}** \`${key}\`\n`;
    for (const l of [].concat(lines)) md += `  - ${l}\n`;
  }
}
md += '\n## Preguntas en la caja (src/data/questions.js)\n';
QUESTIONS.forEach((q, i) => {
  md += `\n${i + 1}. **Cliente:** ${q.text}\n`;
  q.answers.forEach((a) => (md += `   - Tú${a.good === true ? ' (buena)' : a.good === false ? ' (mala)' : ''}: ${a.text}\n`));
  if (q.reply) md += `   - Cliente responde: ${[].concat(q.reply).join(' / ')}\n`;
});
md += '\n## Personajes especiales (src/story/)\n';
for (const f of ['Specials.js', 'Visitors.js']) {
  const src = readFileSync(new URL(`../src/story/${f}`, import.meta.url), 'utf8');
  const found = new Set();
  for (const m of src.matchAll(/(?:say|text:|q:|reply:)\s*\(?\s*[`'"]([^`'"]{6,})[`'"]/g)) found.add(m[1]);
  md += `\n### ${f}\n`;
  for (const l of found) md += `- ${l}\n`;
}
writeFileSync(new URL('../docs/DIALOGOS.md', import.meta.url), md);
console.log('docs/DIALOGOS.md listo:', md.split('\n').length, 'líneas');
