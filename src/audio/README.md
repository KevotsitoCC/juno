# audio/ — Música, ambiente y efectos de sonido (Etapa 19)

- `sfx.js` — efectos sintetizados con Web Audio (sin archivos). Comparte su `AudioContext`.
- `Music.js` — mezclador de tres capas según dónde está el jugador:

| Lugar | Tienda (música) | Filtro de graves | Calle (pájaros/viento) | Compu (retro) |
|---|---|---|---|---|
| Afuera (vista Mercado) | bajita | cerrado: suena "tras la pared" | alto | — |
| Adentro (caja, reponer, manage) | normal | abierto | casi nada | — |
| Computadora (JUNO OS) | de fondo | medio | casi nada | normal |

Los cambios son fundidos suaves (~1.5 s). Al entrar suena la campanita de la puerta.
Música y sonidos se apagan por separado en **Ajustes** de JUNO OS.

Archivos en `public/audio/` — créditos y licencias en `CREDITS.md` (todo CC0).
Si falta un archivo, esa capa queda en silencio (la campanita usa un "din-don" sintetizado).
Para cambiar pistas: edita `STORE_TRACKS`, `COMPUTER_TRACK`, `AMBIENCE` y las mezclas en `MIXES`.
