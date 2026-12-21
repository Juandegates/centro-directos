// Tono especial de los videos por juego (solo videos: clips, resumen, gancho; el bot del chat sigue normal).
//  - "positivo" (predeterminado para cualquier GTA desde el 15 dic 2026): resalta lo que el juego hace bien
//    —detalles del mundo, realismo, gráficos, persecuciones, misiones, logros— con entusiasmo y sin inventar.
//  - "critico" (como estaba del 19 nov al 14 dic): fallos reales con fundamento y sarcasmo.
// Se cambia en config.json → "tonoPositivo": ["grand theft auto", "gta"] y "tonoCritico": []  (lista vacía = apagado).
// Si un juego está en las dos listas, gana el positivo.
const GTA = ['grand theft auto', 'gta', 'gta5', 'gta6'];

function coincide(juego, lista) {
  const j = String(juego ?? '').toLowerCase();
  return lista.some((p) => {
    const x = String(p ?? '').toLowerCase().trim();
    if (!x) return false;
    // Palabras cortas (como "gta") cuentan solo como palabra completa: "GTA VI" sí, "Gtavania" no.
    return x.length <= 4 ? new RegExp(`(^|[^a-z0-9])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(j) : j.includes(x);
  });
}

export function tonoDe(juego, config = {}) {
  const positivo = Array.isArray(config.tonoPositivo) ? config.tonoPositivo : GTA;
  const critico = Array.isArray(config.tonoCritico) ? config.tonoCritico : [];
  if (coincide(juego, positivo)) return 'positivo';
  if (coincide(juego, critico)) return 'critico';
  return null;
}
export const esCritico = (juego, config = {}) => tonoDe(juego, config) === 'critico';
export const esPositivo = (juego, config = {}) => tonoDe(juego, config) === 'positivo';

// Ángulos de crítica: cada video debe atacar algo DISTINTO. Son categorías, no frases para copiar.
export const ANGULOS = [
  'IA de los NPCs (reacciones, rutinas, peatones que no reaccionan)',
  'IA de enemigos (se quedan parados, no flanquean, mueren igual)',
  'policia y sistema de busqueda (llega tarde, no llega, se va solo)',
  'fisica y choques (autos de papel o de tanque, cuerpos de trapo, cosas que no se rompen)',
  'conduccion (agarre irreal, derrapes, camara al manejar)',
  'apuntado y combate (asistencia exagerada, armas sin peso, coberturas)',
  'diseño de misiones (lineales, guiadas con flechas, sin libertad, fallar = repetir igual)',
  'mundo vivo (ciudad de utileria, interiores falsos, gente que aparece y desaparece)',
  'graficos y rendimiento (cosas que aparecen de golpe, texturas, agua, sombras, resolucion)',
  'animaciones (personajes tiesos, transiciones bruscas, manos que atraviesan)',
  'camara e interfaz (camara que se atora, avisos en pantalla que te dicen todo)',
  'historia contra juego (lo que pasa en la escena no cuadra con lo que haces al jugar)',
  'economia y recompensas (dinero facil, logros regalados, progreso inflado)',
  'realismo incongruente (presume realismo pero algo basico no lo es)',
  'repeticion (actividades y frases que ya viste antes)',
];

// Para calificar momentos (imágenes del directo).
export const RUBRICA_CRITICA =
  'Este canal hace CRITICA ANALITICA de este juego: lo valioso es todo lo que no deberia pasar en un juego de este presupuesto. ' +
  'Fijate en: ' + ANGULOS.join('; ') + '. Tambien misiones o logros conseguidos demasiado facil. ' +
  '9-10 = un fallo claro y visible que casi nadie ha señalado, o algo absurdo; 6-8 = un fallo visible normal, o mision/logro que se ve demasiado facil; ' +
  '4-5 = accion normal sin nada que criticar o escena de historia; 1-3 = menus, mapa, carga, caminar o paisaje sin nada que criticar. ' +
  'En "que" describe EXACTAMENTE lo que se ve y que tiene de criticable (objeto, personaje, momento), no una opinion generica.\n';

// Para elegir los clips: el análisis viene ANTES que el título.
export const CRITERIO_CRITICO =
  'ESTE CANAL HACE CRITICA ANALITICA DE ESTE JUEGO. No buscas solo "algo malo": buscas el hallazgo mas interesante y defendible de cada video, como un critico que ya jugo mucho.\n' +
  'Para CADA candidato, antes de elegir, piensa en este orden:\n' +
  '1) OBSERVACION: que se ve exactamente en los cuadros (que personaje u objeto, que pasa, en que segundo).\n' +
  '2) FUNDAMENTO: por que eso no deberia pasar en un juego de este nivel: compara con como funciona en la vida real, con lo que el propio juego hace en otra parte, o con lo que otros juegos de mundo abierto resuelven. Si no hay fundamento claro, ese candidato no sirve.\n' +
  '3) ANGULO: a que categoria pertenece. Categorias: ' + ANGULOS.join('; ') + '.\n' +
  'Elige los candidatos con el hallazgo mas ORIGINAL y polemico. Prefiere angulos que NO se han usado en los videos recientes; si el mismo tipo de critica ya salio (por ejemplo "el juego te dice que hacer"), busca otro detalle del video aunque sea mas sutil.\n' +
  '- NO: menus, mapa, carga, caminar sin que pase nada, pantallas negras o borrosas.\n' +
  '- Prohibido inventar: solo critica lo que DE VERDAD se ve en los cuadros. No afirmes cifras, datos de desarrollo ni declaraciones de nadie.\n' +
  'Agrega a cada elegido en el JSON: "observacion" (1 frase), "fundamento" (1 frase) y "angulo" (la categoria).\n';

// Para escribir gancho, títulos y descripciones.
export const REGLAS_TEXTO_CRITICO =
  'TONO: critica dura, analitica y con sarcasmo, para generar debate CON FUNDAMENTO entre quienes defienden el juego.\n' +
  '- El TITULO es una TESIS concreta sobre el hallazgo de ESE video: nombra lo que se ve (el objeto, el personaje, la situacion) y la critica, de forma que alguien que lo defiende quiera responder. Nada de frases que sirvan para cualquier video.\n' +
  '- El GANCHO es una reaccion o pregunta corta sobre ese detalle especifico, distinta del titulo.\n' +
  '- La DESCRIPCION explica en 1 o 2 frases el fundamento (por que no deberia pasar) y termina con una pregunta de debate sobre ese punto concreto (no una pregunta generica sobre si defienden el juego).\n' +
  '- Cada video debe sonar distinto: cambia la estructura (afirmacion, pregunta, comparacion, ironia, dato de lo que se ve), el inicio y las palabras.\n' +
  '- Puedes usar expresiones mexicanas, pero sin groserias fuertes y sin insultar a quien le guste el juego: la critica es al juego, no a la gente. Nunca inventes algo que no se vea.\n';

// Para la revisión final del video ya armado.
export const REVISION_CRITICA =
  '5) este canal hace critica analitica de este juego: lo que critican el texto y el titulo debe VERSE en los cuadros; el titulo debe ser una tesis sobre ese detalle concreto (no una frase que sirva para cualquier video) y no debe repetir frases ni estructuras de los videos ya publicados. ' +
  'Si critica algo que no se ve, o es generico o repetido, reescribelo con el hallazgo concreto; rechaza el video solo si no hay nada que criticar.\n';

// Para el video resumen del directo.
export const RESUMEN_CRITICO =
  'Este canal hace critica analitica de este juego: el resumen junta los hallazgos del directo en UNA tesis del dia (cual fue el problema que mas se repitio o el mas grave de lo que se vio), ' +
  'con titulo y gancho duros y especificos sobre esos momentos, distintos de los videos anteriores. Sin groserias fuertes ni insultos a los fans; no inventes nada que no este en los datos. ';

// Frases que ya se gastaron: las de 2 a 4 palabras que se repiten en los títulos y ganchos recientes.
const VACIAS = new Set('el la los las un una de del y o a en por para con que es se me mi te lo le su sus al como pero ya no si mas muy esto este esta eso'.split(' '));
export function frasesGastadas(textos, { minimo = 2, juego = '' } = {}) {
  // Las palabras del nombre del juego no cuentan como frase gastada (el título de Shorts debe llevarlo).
  const delJuego = new Set(['gta', 'vi', 'v', 'grand', 'theft', 'auto', ...String(juego).toLowerCase().split(/[^a-z0-9]+/)]);
  const cuenta = new Map();
  for (const t of textos) {
    const palabras = String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ\s]/g, ' ').split(/\s+/).filter(Boolean);
    const vistas = new Set();
    for (let n = 2; n <= 4; n++) {
      for (let i = 0; i + n <= palabras.length; i++) {
        const g = palabras.slice(i, i + n);
        if (g.every((w) => VACIAS.has(w) || delJuego.has(w)) || VACIAS.has(g[0]) && VACIAS.has(g[n - 1])) continue;
        const f = g.join(' ');
        if (vistas.has(f)) continue;
        vistas.add(f);
        cuenta.set(f, (cuenta.get(f) ?? 0) + 1);
      }
    }
  }
  // Quita las que quedan contenidas en otra más larga con la misma cuenta.
  const lista = [...cuenta].filter(([, c]) => c >= minimo).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);
  const final = [];
  for (const [f, c] of lista) if (!final.some(([g, d]) => d >= c && g.includes(f))) final.push([f, c]);
  return final.slice(0, 15).map(([f]) => f);
}

// ================= TONO POSITIVO =================
// Lo que le importa a un jugador de GTA, de MÁS a MENOS importante. Cada video debe presumir algo DISTINTO.
// Son categorías, no frases para copiar. Lo "bonito" (luces, gráficos, animaciones) queda al final: solo de relleno.
export const ANGULOS_POSITIVOS = [
  'atracos y robos (el plan, la entrada, el botin, la huida, el dinero ganado)',
  'coches (uno nuevo, raro o deportivo, tunearlo en el taller, carreras)',
  'coleccionables y secretos (tarjetas y otros coleccionables, easter eggs, lugares escondidos)',
  'persecuciones y estrellas de busqueda (escapar con varias estrellas, perder a la tira)',
  'misiones e historia (mision superada, giros, escenas fuertes de Jason y Lucia)',
  'armas, dinero y propiedades (arma nueva, compras grandes, depa o negocio nuevo)',
  'caos y acrobacias (saltos, choques espectaculares, jugadas que la gente comparte)',
  'comparacion con GTA V (algo que antes no se podia o que mejoro)',
  'detalles del mundo y ciudad viva (solo si no hay nada de lo anterior)',
  'graficos, iluminacion y animaciones (solo si no hay nada de lo anterior)',
];

// Avisos de la pantalla que dicen que pasó algo importante (se leen en la imagen grande).
const AVISOS_PANTALLA =
  'Lee los avisos y textos de la pantalla: "mision superada"/"mission passed", cantidades de dinero ($), estrellas de busqueda arriba a la derecha, ' +
  'nombre de un vehiculo o arma nuevos, "coleccionable"/"tarjeta" encontrados, marcadores de objetivo, temporizadores de golpe o de huida. ';

// Para calificar momentos (imágenes del directo).
export const RUBRICA_POSITIVA =
  'Este canal muestra LO MEJOR de este juego para los fans de GTA. ' + AVISOS_PANTALLA +
  'Lo que mas vale, en orden: ' + ANGULOS_POSITIVOS.join('; ') + '. ' +
  '9-10 = un atraco o robo en accion (entrada, botin, huida), escape con varias estrellas, mision superada, coche nuevo o raro, coleccionable o secreto encontrado, un choque o salto espectacular; ' +
  '6-8 = persecucion, tiroteo, carrera, compra grande, escena fuerte de historia, algo chistoso; ' +
  '4-5 = manejar o caminar con algo de ambiente, una vista o detalle bonito sin accion; 1-3 = menus, mapa, carga o pantallas sin nada. ' +
  'Un robo o atraco NUNCA vale menos que una vista bonita. ' +
  'En "que" describe EXACTAMENTE lo que pasa con datos concretos (que se robo, cuanto dinero, cuantas estrellas, que coche o arma, que mision), no una opinion generica.\n';

// Para elegir los clips: lo que impresiona viene ANTES que el título.
export const CRITERIO_POSITIVO =
  'ESTE CANAL PRESUME LO MEJOR DE ESTE JUEGO PARA LOS FANS DE GTA. Buscas en cada video lo que un jugador de GTA querria ver y compartir.\n' +
  AVISOS_PANTALLA + '\n' +
  'Para CADA candidato, antes de elegir, piensa en este orden:\n' +
  '1) OBSERVACION: que pasa exactamente en los cuadros, con datos concretos (que se robo, cuanto dinero, cuantas estrellas, que coche, que mision, en que segundo).\n' +
  '2) FUNDAMENTO: por que eso le interesa a un fan de GTA (es un golpe, es un coche nuevo, nadie lo habia encontrado, en GTA V no se podia...). Si no hay nada que presumir, ese candidato no sirve.\n' +
  '3) ANGULO: a que categoria pertenece. Categorias, de MAS a MENOS importante: ' + ANGULOS_POSITIVOS.join('; ') + '.\n' +
  'PRIORIDAD: si hay un atraco, un coche, un coleccionable, una persecucion o una mision, eligelo ANTES que cualquier video de graficos, luces o animaciones. Lo bonito solo si no hay nada mas.\n' +
  'Entre los de la misma prioridad, prefiere angulos que NO se han usado en los videos recientes.\n' +
  '- NO: menus, mapa, carga, caminar sin que pase nada, pantallas negras o borrosas.\n' +
  '- Prohibido inventar: solo presume lo que DE VERDAD se ve. No inventes cantidades, nombres de coches ni misiones que no se lean en pantalla. No critiques el juego.\n' +
  'Agrega a cada elegido en el JSON: "observacion" (1 frase), "fundamento" (1 frase) y "angulo" (la categoria, copiada de la lista).\n';

// Para escribir gancho, títulos y descripciones.
export const REGLAS_TEXTO_POSITIVO =
  'TONO: muy positivo, como un fan de GTA que se esta divirtiendo y quiere presumirlo; que den ganas de ver el video y de jugarlo. Nada de criticas ni sarcasmo contra el juego.\n' +
  '- El TITULO dice el DATO concreto que le importa a un jugador: el golpe y el botin, el coche, las estrellas, la mision, el coleccionable o secreto. Ejemplo de estructura (NO copies las palabras): accion + dato + resultado.\n' +
  '- Usa el lenguaje de la comunidad de GTA cuando aplique: golpe, botin, la tira, estrellas, tunear, mision superada, coleccionable, easter egg.\n' +
  '- PROHIBIDO usar solas palabras vacias como "epico", "loco", "alucinante", "increible", "brutal", "una pasada", "todo esta bien" o "muy bien": lo positivo se nota en el dato concreto.\n' +
  '- El GANCHO es una reaccion o pregunta corta sobre ese momento, distinta del titulo.\n' +
  '- La DESCRIPCION explica en 1 o 2 frases que paso y por que esta chido para un fan, y termina con una pregunta concreta para que comenten (como lo harian ellos, que coche usarian, si ya lo encontraron), distinta en cada video.\n' +
  '- Cada video debe sonar distinto: cambia la estructura (afirmacion, pregunta, comparacion con GTA V, dato), el inicio y las palabras.\n' +
  '- Expresiones mexicanas si, sin groserias fuertes. Nunca inventes cantidades, nombres ni algo que no se vea.\n';

// Para la revisión final del video ya armado.
export const REVISION_POSITIVA =
  '5) este canal presume lo mejor de este juego para los fans de GTA: el texto y el titulo deben ser positivos, decir el dato concreto (golpe, botin, coche, estrellas, mision, coleccionable) y lo que destacan debe VERSE en los cuadros; ' +
  'nada de criticas al juego ni palabras vacias solas ("epico", "loco", "alucinante", "increible", "brutal"); no repite frases ni estructuras de los videos ya publicados. ' +
  'Si es generico, vago, critica al juego o repite, reescribelo con el dato concreto; rechaza el video solo si no hay nada que presumir.\n';

// Para el video resumen del directo.
export const RESUMEN_POSITIVO =
  'Este canal presume lo mejor de este juego para los fans de GTA: el resumen junta lo mas fuerte del directo (atracos, coches, persecuciones, misiones, coleccionables) en UNA idea del dia, ' +
  'con titulo y gancho positivos y con el dato concreto (que se robo, que coche, que mision), distintos de los videos anteriores. Sin palabras vacias solas ("epico", "loco", "alucinante"); nada de criticas al juego; no inventes nada que no este en los datos. ';

// Todo lo de un tono junto (para no repetir "si es crítico… si es positivo…" en cada lugar).
export function textosDeTono(tono) {
  if (tono === 'positivo') return { rubrica: RUBRICA_POSITIVA, criterio: CRITERIO_POSITIVO, reglas: REGLAS_TEXTO_POSITIVO, revision: REVISION_POSITIVA, resumen: RESUMEN_POSITIVO,
    eleccion: 'En los de GTA, primero atracos, coches, coleccionables y secretos, persecuciones y misiones; los de graficos o luces solo si no hay nada de eso. Descarta los que repiten algo que ya salio o tienen textos vagos. ' };
  if (tono === 'critico') return { rubrica: RUBRICA_CRITICA, criterio: CRITERIO_CRITICO, reglas: REGLAS_TEXTO_CRITICO, revision: REVISION_CRITICA, resumen: RESUMEN_CRITICO,
    eleccion: 'En los de critica, prefiere los hallazgos mas originales y con mejor fundamento, y descarta los que repiten una critica que ya salio. ' };
  return null;
}
