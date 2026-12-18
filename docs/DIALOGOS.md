# Diálogos de JUNO

Cambia lo que quieras (en tu estilo, menos formal) y pásanos el archivo: lo copiamos al juego.
Generado con `node tools/dialog-list.mjs`. No cambies los nombres entre `código`.

## Clientes (src/data/customerTypes.js)

### Agresivo `agresivo`
- **Cambio correcto** `ok`
  - Ya era hora.
  - Gracias.
- **Le diste poquito cambio de menos** `shortSmall`
  - ¿Y lo demás? Pensé que era más.
- **Le diste mucho cambio de menos** `shortBig`
  - ¡Ratero! No vuelvo.
- **Le diste de más (y lo regresa)** `overReturn`
  - Te equivocaste, toma.
- **Se desesperó y se fue** `impatient`
  - ¡Qué lento! Me voy.

### Desconfiado `desconfiado`
- **Cambio correcto** `ok`
  - Mmm… está bien. Gracias.
- **Le diste poquito cambio de menos** `shortSmall`
  - Pensé que era más…
- **Le diste mucho cambio de menos** `shortBig`
  - ¡Ratero! Lo sabía.
- **Le diste de más (y lo regresa)** `overReturn`
  - Me diste de más. Ten, no quiero problemas.
- **Se desesperó y se fue** `impatient`
  - Aquí hay algo raro. Me voy.

### Fiel `fiel`
- **Cambio correcto** `ok`
  - ¡Gracias, nos vemos mañana!
  - Como siempre, gracias.
- **Le diste poquito cambio de menos** `shortSmall`
  - Pensé que era más… bueno.
- **Le diste mucho cambio de menos** `shortBig`
  - Oye… me diste mal el cambio.
- **Le diste de más (y lo regresa)** `overReturn`
  - Me diste de más, aquí tienes.
- **Se desesperó y se fue** `impatient`
  - Hoy no puedo esperar, vuelvo luego.

### Impulsivo `impulsivo`
- **Cambio correcto** `ok`
  - ¡Listo, gracias!
  - ¡Gracias!
- **Le diste poquito cambio de menos** `shortSmall`
  - ¿Eh? Pensé que era más.
- **Le diste mucho cambio de menos** `shortBig`
  - ¡Ratero!
- **Le diste de más (y lo regresa)** `overReturn`
  - ¡Uy, me diste de más! Toma.
- **Se desesperó y se fue** `impatient`
  - ¡Ay, ya me voy!

### Indeciso `indeciso`
- **Cambio correcto** `ok`
  - Creo que es todo… gracias.
- **Le diste poquito cambio de menos** `shortSmall`
  - ¿Era así? Pensé que era más…
- **Le diste mucho cambio de menos** `shortBig`
  - Eso no está bien… ¡ratero!
- **Le diste de más (y lo regresa)** `overReturn`
  - ¿Me diste de más? Creo que sí, toma.
- **Se desesperó y se fue** `impatient`
  - Mejor regreso otro día…

### Silencioso `silencioso`
- **Cambio correcto** `ok`
  - null
- **Le diste poquito cambio de menos** `shortSmall`
  - …
- **Le diste mucho cambio de menos** `shortBig`
  - Ratero.
- **Le diste de más (y lo regresa)** `overReturn`
  - …(te regresa el dinero)
- **Se desesperó y se fue** `impatient`
  - null

### Ratero `ratero`
- **Cambio correcto** `ok`
  - null
- **Le diste poquito cambio de menos** `shortSmall`
  - null
- **Le diste mucho cambio de menos** `shortBig`
  - null
- **Le diste de más (y lo regresa)** `overReturn`
  - null
- **Se desesperó y se fue** `impatient`
  - null

### Visitante `alien`
- **Cambio correcto** `ok`
  - Bip. Cambio correcto. Eficiencia terrícola: alta.
- **Le diste poquito cambio de menos** `shortSmall`
  - Bup… faltan unidades monetarias.
- **Le diste mucho cambio de menos** `shortBig`
  - ¡Bup! Cambio incorrecto. Reportaré a la nave.
- **Le diste de más (y lo regresa)** `overReturn`
  - Exceso detectado. Devuelvo.
- **Se desesperó y se fue** `impatient`
  - Tiempo agotado. Regreso a la nave.

### Don Beto `beto`
- **Cambio correcto** `ok`
  - Gracias, mijo. Dios se lo pague.
- **Le diste poquito cambio de menos** `shortSmall`
  - Me falta tantito cambio, ¿no?
- **Le diste mucho cambio de menos** `shortBig`
  - Ay, mijo, me dio muy poquito cambio.
- **Le diste de más (y lo regresa)** `overReturn`
  - Me dio de más, tenga.
- **Se desesperó y se fue** `impatient`
  - Ya me voy, mijo, otro día vengo.

## Preguntas en la caja (src/data/questions.js)

1. **Cliente:** ¿Esto no está caducado?
   - Tú (buena): No, llegó esta semana.
   - Tú (mala): Quién sabe, revíselo usted.
   - Cliente responde: Ah, bueno. / Mmm… qué mal servicio.

2. **Cliente:** ¿Me lo puede dejar más barato?
   - Tú (buena): Lo siento, ese es el precio.
   - Tú (mala): ¡No! Pague o váyase.
   - Cliente responde: Bueno, ni modo. / ¡Qué grosero!

3. **Cliente:** ¿Aceptan tarjeta?
   - Tú (buena): Por ahora solo efectivo, disculpe.
   - Tú (mala): No.
   - Cliente responde: Está bien, traigo efectivo. / Mmm…

4. **Cliente:** ¿A qué hora cierran?
   - Tú (buena): A las diez de la noche.
   - Tú (mala): Cuando yo quiera.
   - Cliente responde: Gracias. / …Ok.

5. **Cliente:** ¿Este billete sí lo aceptan? Está un poco roto.
   - Tú (buena): Sí, no se preocupe.
   - Tú (mala): Ese billete es falso.
   - Cliente responde: Qué amable. / ¡¿Me está diciendo ladrón?!

## Personajes especiales (src/story/)

### Specials.js
- Oiga, ¿no que esto estaba en oferta? Déjemelo en $${ck.total - off}, ¿no?
- No hay oferta, ese es el precio.
- Ah… bueno, ya ni modo. Era broma.
- Ándele, pues.
- Jeje, gracias.
- ¡¿Falso?! Ay, no me di cuenta… tenga, este sí es bueno.
- Oiga, yo le di un billete de $${claim}, ¿eh? No se vaya a equivocar con el cambio.
- No, me dio $${ck.paid}. Mire la charola.
- Ah… sí, sí, es cierto. Me confundí.
- Ah, perdón, ahorita le doy más cambio.
- Así me gusta.
- Aquí está lo que le debo, $${total - bonus}, y $${bonus} de agradecimiento. Ya les dije a mis compadres que aquí sí lo tratan a uno bien.
- Como le prometí: aquí están sus $${total - bonus}, y $${bonus} más por la confianza. Le traje ${gift}.
- Ah, ya vi su letrero: hoy no fía. Ni modo, aquí está, mijo.
- Buenas, mijo. ¿Me lo fía? Ando corto. Mañana sin falta le pago, palabra de Beto.
- Sí, Don Beto, se lo fío.
- ¡Dios se lo pague! Mañana vengo, ya verá.
- No, aquí no se fía.
- Ah… está bien, mijo. Ya no lo molesto.

### Visitors.js
- Bip… bup… Saludos, terrícola. Vi su tienda desde el cielo. ¿Aceptan pesos?
- Cinco estrellas, terrícola. Volveré… bip.
