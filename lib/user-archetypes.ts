// lib/user-archetypes.ts

export interface UserArchetype {
  title: string;
  description: string;
}

// Normaliza para lookup: minúsculas + sin tildes (TMDb puede devolver "Acción").
const norm = (genre?: string): string =>
  (genre ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const cap = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

export const USER_ARCHETYPES: Record<string, UserArchetype> = {
  "accion|drama": {
    title: "El Corazón Adrenalínico",
    description:
      "Sos alguien que busca intensidad, pero también quiere que la historia signifique algo. No te alcanza con la explosión: necesitás que detrás haya un conflicto que te mueva. Vivís el cine como un viaje emocional con ritmo.",
  },
  "accion|comedia": {
    title: "El Piloto de la Diversión",
    description:
      "Querés entretenimiento garantizado y una buena cuota de risas. Tu película ideal combina ritmo frenético con diálogos que te arrancan una sonrisa. Nunca tomás el cine demasiado en serio, y eso te hace disfrutar el doble.",
  },
  "accion|aventura": {
    title: "El Guerrero del Fin de Semana",
    description:
      "Buscás escapar de lo cotidiano y entrar de lleno en una misión. Las persecuciones, los mapas y los destinos lejanos son tu cable a tierra. Cada historia es una excusa para correr una aventura nueva.",
  },
  "accion|suspense": {
    title: "El Especialista del Riesgo",
    description:
      "Te atrae la tensión constante y las decisiones al borde del abismo. Disfrutás cuando la película te mantiene al filo del asiento y el peligro nunca desaparece. Tu atención no se distrae: cada segundo cuenta.",
  },
  "accion|ciencia ficcion": {
    title: "El Explorador del Futuro",
    description:
      "Vivís la ciencia ficción con los ojos de quien quiere ser parte de la acción. Te fascinan los mundos tecnológicos, pero los querés ver en movimiento, con conflicto y vértigo. El futuro, para vos, se vive corriendo.",
  },
  "accion|western": {
    title: "El Último Pistolero",
    description:
      "Hay algo en la frontera, el polvo y los duelos que te atrapa. Valorás la acción con carácter, donde cada gesto vale más que mil diálogos. Sos de los que aprecian la ley del más fuerte, siempre que tenga código.",
  },
  "comedia|romance": {
    title: "Romántico Incurable",
    description:
      "Creés en los finales felices y en los encuentros que cambian todo. Te encanta reír mientras el corazón se va acelerando. La química entre dos personas y los chistes internos son tu combinación perfecta.",
  },
  "comedia|familia": {
    title: "El Alma de la Reunión",
    description:
      "Sos la persona que elige la película para compartir. Buscás historias alegres que puedan disfrutar todos juntos, sin renunciar a reírse en serio. Para vos, el cine es un plan en compañía.",
  },
  "comedia|animacion": {
    title: "El Nostálgico Alegre",
    description:
      "Sabés que una buena animación no es solo para chicos: es arte con humor inteligente. Te divierten los personajes carismáticos y las historias que esconden más de lo que muestran. Tu humor es ligero pero nunca superficial.",
  },
  "drama|romance": {
    title: "El Romántico Profundo",
    description:
      "No te asusta la emoción a flor de piel. Buscás historias de amor con peso real, donde los sentimientos se construyen y a veces duelen. Valorás los personajes que se entregan de verdad, sin atajos.",
  },
  "drama|documental": {
    title: "El Observador Lúcido",
    description:
      "Te interesa la vida real contada con honestidad y emoción. Las historias humanas, crudas y verdaderas, te conmueven más que cualquier efecto especial. Buscás comprender, no solo mirar.",
  },
  "drama|fantasia": {
    title: "El Soñador con los Pies en la Tierra",
    description:
      "Te gusta lo profundo, pero con un toque de magia. Las metáforas, los mundos simbólicos y los personajes en conflicto te llegan directo al corazón. Creés que las historias fantásticas dicen verdades muy reales.",
  },
  "documental|historia": {
    title: "El Arquitecto del Saber",
    description:
      "Sos de los que eligen aprender mientras se entretienen. Te atraen los hechos reales, el contexto y las historias que explican cómo llegamos hasta acá. Tu curiosidad es insaciable y tu paciencia, infinita.",
  },
  "terror|suspense": {
    title: "El Cazador de Suspiros",
    description:
      "Buscás la tensión en estado puro y te encanta que te ganen el miedo. Sabés que una buena película de terror se disfruta mucho más con la luz apagada. No gritás por cualquier cosa: gritás cuando vale la pena.",
  },
  "terror|misterio": {
    title: "El Detective del Miedo",
    description:
      "Te atrae lo oscuro, pero necesitás un enigma que lo explique. Cada pista es una pieza de un rompecabezas que te obsesiona hasta resolverlo. Disfrutás el escalofrío mientras tu cabeza trabaja sin parar.",
  },
  "misterio|suspense": {
    title: "El Detective de Salón",
    description:
      "Sos el típico que descubre al culpable antes que los personajes. Las tramas enrevesadas y los giros de guión son tu campo de juego. Casi nunca te sorprenden, y cuando lo logran, los aplaudís de pie.",
  },
  "misterio|drama": {
    title: "El Indagador Emotivo",
    description:
      "No te interesa solo resolver el misterio: te importa lo que esconde detrás. Buscás capas, secretos y personajes que cargan con su pasado. La verdad, para vos, siempre llega con una historia que contar.",
  },
  "aventura|fantasia": {
    title: "El Soñador de Mundos",
    description:
      "Vivís para perderte en mundos que no existen. Los mapas, las criaturas y los reinos lejanos son tu lugar seguro. Cada película es una puerta que estás ansioso por cruzar.",
  },
  "ciencia ficcion|fantasia": {
    title: "El Devorador de Universos",
    description:
      "Tu imaginación no tiene techo: del futuro lejano a los reinos mágicos, todo te cabe. Buscás ideas grandes, mundos bien construidos y reglas propias que respetar. La maravilla es tu combustible.",
  },
  "ciencia ficcion|suspense": {
    title: "El Ingeniero del Suspenso",
    description:
      "Te fascinan las distopías y los escenarios donde todo puede salir mal. La tecnología, el control y los dilemas éticos te mantienen alerta de principio a fin. Te encanta cuando la ciencia ficción se vuelve tensa.",
  },
  "música|drama": {
    title: "El Alma en Cuerdas",
    description:
      "Sentís que una buena banda sonora lo es todo, y una historia que la merezca, aún más. Te conmueven los artistas, sus luchas y sus pasiones. Para vos, el cine se escucha tanto como se mira.",
  },
  "animacion|fantasia": {
    title: "El Arquitecto de la Magia",
    description:
      "La animación te permite creer en lo imposible sin pedir permiso. Apreciás el detalle, el color y las historias que se vuelven clásicos. Tu niño interior sigue eligiendo la película, y eso es un regalo.",
  },
  "romance|familia": {
    title: "El Guardián de los Sentimientos",
    description:
      "Buscás historias tiernas que celebren el amor en todas sus formas. Te emocionan las dinámicas familiares y los romances que crecen con paciencia. Valorás el cine que se siente seguro y cálido.",
  },
  "accion|terror": {
    title: "El Buscador de Emociones",
    description:
      "Necesitás que tu corazón lata rápido, y si es por dos motivos, mejor. La adrenalina y el miedo son tus dos drogas favoritas. Las películas lentas no son lo tuyo: vos venís a sentir, no a descansar.",
  },
  "aventura|misterio": {
    title: "El Arqueólogo Moderno",
    description:
      "Te encanta viajar tras un secreto. Los tesoros, las pistas y los acertijos escondidos en lugares lejanos te enganchan al instante. Sos Indiana Jones en el fondo, con una taza de café en la mano.",
  },
};

export const GENRE_DESCRIPTIONS: Record<string, string> = {
  accion: "te atrae el ritmo, la adrenalina y las secuencias que no te dejan respirar.",
  aventura: "buscás viajes, mapas y destinos lejanos que te saquen de lo cotidiano.",
  animacion: "sabés que la animación es arte, con historias capaces de emocionar a cualquier edad.",
  comedia: "valorás reírte en serio y encontrás humor incluso en las situaciones más simples.",
  romance: "te conmueve el amor en todas sus formas y creés en las historias con corazón.",
  familia: "elegís cine para compartir, donde todos puedan sentarse juntos y disfrutar.",
  documental: "te atrae la realidad contada con honestidad y la posibilidad de aprender mirando.",
  drama: "te mueven los personajes profundos y las historias que tocan sentimientos reales.",
  fantasia: "te dejás llevar por mundos imaginarios y magia que rompe las reglas de lo posible.",
  historia: "querés entender cómo llegamos hasta acá a través de hechos y personajes reales.",
  terror: "disfrutás el miedo bien contado y la tensión que te mantiene al filo del asiento.",
  musica: "sentís que el cine se escucha tanto como se mira y una buena canción lo cambia todo.",
  misterio: "necesitás resolver el enigma antes de los créditos y cada pista te obsesiona.",
  "ciencia ficcion": "te fascina el futuro, la tecnología y las ideas que desafían lo que creés posible.",
  suspense: "te atrapa la tensión constante y las tramas que te mantienen adivinando todo el tiempo.",
  western: "te seduce la frontera, el polvo y los héroes de pocas palabras y mucho carácter.",
  "accion y aventura": "combinás el vértigo con la exploración: cada historia es una misión que vale la pena.",
  "ciencia ficcion y fantasia": "tu imaginación no tiene techo y te encantan los universos imposibles bien construidos.",
  "guerra y politica": "te interesan los conflictos grandes, las decisiones difíciles y las historias con peso histórico.",
  crimen: "te atrapan las tramas oscuras, los dilemas morales y los personajes al límite de la ley.",
  guerra: "te conmueven las historias donde el coraje y el sacrificio se ponen a prueba.",
};

export function getUserArchetype(
  genreA: string | undefined,
  genreB: string | undefined
): UserArchetype | null {
  const a = norm(genreA);
  const b = norm(genreB);

  const validA = a.length > 0;
  const validB = b.length > 0;

  if (!validA && !validB) return null;

  if (validA && !validB) {
    return {
      title: `Explorador de ${cap(genreA!.trim())}`,
      description:
        GENRE_DESCRIPTIONS[a] ??
        "todavía estás definiendo tu estilo, pero cada película suma a tu perfil.",
    };
  }

  if (!validA && validB) {
    return {
      title: `Explorador de ${cap(genreB!.trim())}`,
      description:
        GENRE_DESCRIPTIONS[b] ??
        "todavía estás definiendo tu estilo, pero cada película suma a tu perfil.",
    };
  }

  const pair = [a, b].sort();
  const key = `${pair[0]}|${pair[1]}`;
  // Las claves de la constante pueden estar en cualquier orden ("terror|suspense"),
  // así que probamos ambas combinaciones.
  const exact = USER_ARCHETYPES[key] ?? USER_ARCHETYPES[`${pair[1]}|${pair[0]}`];
  if (exact) return exact;

  const descA = GENRE_DESCRIPTIONS[a];
  const descB = GENRE_DESCRIPTIONS[b];
  const labelA = cap(genreA!.trim());
  const labelB = cap(genreB!.trim());

  return {
    title: `Mezcla de ${labelA} y ${labelB}`,
    description: descA && descB
      ? `${cap(descA)} Al mismo tiempo, ${descB}`
      : `Preferís historias donde ${labelA.toLowerCase()} y ${labelB.toLowerCase()} se cruzan: una combinación que recién empieza a tomar forma.`,
  };
}