// lib/random-loading-quote.ts
// Loading messages for the LLM explanation screen, split by media type so
// series and games get references to their own medium instead of movie-only
// jokes. Each type mixes the generic pool with its medium-specific pool.

export type LoadingMediaType = "peliculas" | "series" | "videojuegos" | "musica";

// Generic — work for any medium.
export const LOADING_MESSAGES: string[] = [
    "✧ Pensando... juntando palabras... ✧",
    "✧ Generando explicación... ✧",
    "✧ Escribiendo... borrando... escribiendo... borrando... ✧",
    "✧ Estoy consultando con mi consejo de sabios (Googleando) ... ✧",
    "✧ [Dile al usuario que espere un momento] Espere un momento!🔥 ✧",
    "✧ Saliendo del baño, contesto en breve... ✧",
    "✧ Uno momentou por favour... ✧",
    "✧ Espere un momento por favor... bip bip bup bup ✧",
    "✧ Traduciendo ceros y unos en palabras, por fav0r, espere... ✧",
    "✧ Preguntándole a la IA... Uy cierto... ✧",
    "✧ Consultando mis neuronas artificiales... ✧",
    "✧ Cargando... (imagina aquí una barra de progreso) ✧",
    "✧ Pensando en una buena explicación... ✧",
    "✧ Tokenizando y vectorizando... ✧",
    "✧ ¿Ya probaste los otros recomendadores? Soy el mejor por si quieres divulgarlo... ✧",
];

// Movie-specific.
export const MOVIE_LOADING_MESSAGES: string[] = [
    "✧ Procesando y recordando la película (la ví hace mucho)... ✧",
    "✧ Uff peliculón, ahora la veo y te digo!... ✧",
    "✧ Analizando tramas y giros argumentales... ✧",
    "✧ Contando cuántas explosiones hay en cada una... ✧",
    "✧ Recordando contraseña de Letterboxd para ver mis ratings... ✧",
    "✧ Ignorando agujeros de guión... ✧",
    "✧ Esta película la vi en x0.5 para entenderla mejor... ✧",
    "✧ ¿Ya has leído el libro?... ✧",
    "✧ Consultando mi base de datos de spoilers... ✧",
    "✧ Buen poster, a ver si la película es igual de buena... ✧",
    "✧ Tengo un poster de esta película, debería colgarlo algún día... ✧",
    "✧ Los Simpsons parodiaron esta película, eso es buena señal... ✧",
];

// Series-specific.
export const SERIES_LOADING_MESSAGES: string[] = [
    "✧ Esperá, que estoy terminando un capítulo... ✧",
    "✧ Recalculando el maratón de temporadas... ✧",
    "✧ ¿Dijiste cliffhanger? Dame unos segundos... ✧",
    "✧ Consultando la trivia de los créditos iniciales... ✧",
    "✧ Un episodio más... ✧",
    "✧ Analizando arcos de personaje por temporada... ✧",
    "✧ Recordando quién era ese personaje del capítulo 3... ✧",
    "✧ Maratoneando mentalmente las 8 temporadas... ✧",
    "✧ ¿La plataforma ya te preguntó si seguís viendo?... ✧",
    "✧ Buscando el mejor final de temporada para comparar... ✧",
    "✧ Spoiler: esta serie la vi completa en un finde... ✧",
    "✧ Contando cuántas veces mataron al personaje favorito... ✧",
    "✧ Esperando el próximo capítulo como vos... ✧",
    "✧ La vi subtitulada, solo puedo hacer chistes en su idioma original... ✧",
];

// Games-specific.
export const GAME_LOADING_MESSAGES: string[] = [
    "✧ Espere... No retire la tarjeta de memoria (PS2) ni apague la consola... ✧",
    "✧ Cargando partida guardada... ✧",
    "✧ Esperá, no puedo poner pausa... ✧",
    "✧ Consultando el menú de pausa... ✧",
    "✧ Analizando puntaje de Steam... ✧",
    "✧ Farmeando XP para terminar la explicación... ✧",
    "✧ Respawnando en el checkpoint más cercano... ✧",
    "✧ No cierres la página, estoy guardando... ✧",
    "✧ Revisando el inventario... ✧",
    "✧ [¡Logro desbloqueado!] Pediste una explicación! ✧",
    "✧ Nivel 99 de paciencia, Nivel 10 de espera... ✧",
    "✧ Buscando curiosidades de este juego... ✧",
    "✧ ¿GOTY? Dame unos segundos y te confirmo... ✧",
    "✧ Cargando triángulos... ✧",
    "✧ Consultando ofertas en Steam... ✧",
    "✧ Consultando remasterizaciones innecesarias... ✧",
];

export const getRandomLoadingMessage = (mediaType: LoadingMediaType = "peliculas"): string => {
    const pool =
        mediaType === "series" ? [...LOADING_MESSAGES, ...SERIES_LOADING_MESSAGES]
        : mediaType === "videojuegos" ? [...LOADING_MESSAGES, ...GAME_LOADING_MESSAGES]
        : [...LOADING_MESSAGES, ...MOVIE_LOADING_MESSAGES];
    return pool[Math.floor(Math.random() * pool.length)];
};
