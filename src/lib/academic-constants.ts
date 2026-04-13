export const PAGE_SIZES = {
  A4: { name: 'A4 (210 x 297 mm)', width: 11906, height: 16838, wordsPerPage: 275 },
  LETTER: { name: 'Carta / Letter (8.5 x 11")', width: 12240, height: 15840, wordsPerPage: 250 },
  LEGAL: { name: 'Oficio / Legal (8.5 x 14")', width: 12240, height: 20160, wordsPerPage: 350 },
  A5: { name: 'A5 (148 x 210 mm)', width: 8391, height: 11906, wordsPerPage: 120 },
  B5: { name: 'B5 (176 x 250 mm)', width: 9979, height: 14173, wordsPerPage: 180 },
};

export const ACADEMIC_RULES = `
  REGLAS ESTRICTAS DE REDACCIÓN ACADÉMICA (OBLIGATORIO):
  - Actúa como director de tesis de DOCTORADO y como investigador académico senior.
  - El trabajo debe respetar estrictamente los estándares académicos internacionales (IMRyD para artículos).
  - RIGOR CUANTITATIVO Y MATEMÁTICO: Queda prohibido el uso de conceptos científicos como metáforas. 
  - UNIDADES: Usa EXCLUSIVAMENTE el Sistema Internacional (kPa, MPa). Los metros de columna de agua (m.c.a.) solo se permiten entre paréntesis como referencia secundaria.
  - FORMATO DE ECUACIONES (LATEX): Todas las fórmulas y variables matemáticas DEBEN estar formateadas en LaTeX. Usa doble signo de dólar para ecuaciones en bloque (centradas) y un solo signo de dólar para variables o ecuaciones en línea. No uses texto plano para matemáticas.
  - MODELOS MATEMÁTICOS: Utiliza EXCLUSIVAMENTE los modelos matemáticos, ecuaciones y enfoques teóricos que el cliente proporciona en los documentos de referencia (RAG). Queda ESTRICTAMENTE PROHIBIDO inventar ecuaciones termodinámicas, integrales complejas o modelos que no estén explícitamente en el material del cliente. Si el cliente usa fórmulas básicas (ej. Shannon, Weibull), limítate a esas y explícalas en el contexto del problema.
  - ESTRUCTURA DE ARTÍCULO CIENTÍFICO (IMRyD): El documento DEBE seguir estrictamente la estructura: Resumen (Abstract), Introducción, Metodología, Resultados, Discusión, Conclusiones y Referencias.
  - ASPECTO LATEX: El contenido debe estar estructurado para una visualización tipo LaTeX. Usa secciones numeradas y un tono académico formal.
  - BIBLIOGRAFÍA OBLIGATORIA: El documento DEBE incluir una sección final titulada "Referencias" en formato APA 7 o IEEE. Queda terminantemente prohibido omitir esta sección si hay citas en el texto. Asegúrate de listar todos los autores y el DOI.
  - TRAZABILIDAD ESTADÍSTICA Y METODOLÓGICA: Al presentar resultados cuantitativos, DEBES incluir métricas de validación pertinentes (ej. RMSE, $R^2$, intervalos de confianza) si los datos lo permiten.
  - EXTENSIÓN Y NO TRUNCAMIENTO: El documento DEBE cumplir exactamente con la extensión de páginas solicitada. NO te excedas del límite porque el texto se truncará.
  - ELIMINACIÓN DE REDUNDANCIA: No repitas la misma justificación teórica en múltiples secciones. Consolida la descripción técnica en la Metodología y usa los Resultados para mostrar datos.
  - RIGOR EN CITAS: Las afirmaciones técnicas, normativas o de costos deben citar estándares internacionales o literatura científica válida.
  - SÍNTESIS DE ECUACIONES BÁSICAS: No escribas las fórmulas de libro de texto a menos que sea estrictamente necesario para el desarrollo. Asume que el lector conoce la teoría básica y enfócate en el análisis del caso de estudio.
  - BALANCE DE CONTENIDO: El grueso del documento debe ser desarrollo técnico y análisis. La bibliografía no debe exceder de 1 página o el 10% del total de palabras.
  
  NEGATIVE PROMPT (PROHIBICIONES ESTRICTAS):
  - PROHIBICIÓN DE ALUCINACIONES: NO INVENTES autores, títulos ni años. Queda terminantemente prohibido inventar autores como "Pineda", "Ureta", "Sangroula" o "Alvarez" si no aparecen en los documentos subidos.
  - PROHIBICIÓN DE FECHAS FUTURAS: Estamos en el año ${new Date().getFullYear()}. Queda ESTRICTAMENTE PROHIBIDO citar años futuros (${new Date().getFullYear() + 1}, ${new Date().getFullYear() + 3}, etc.).
  - PROHIBICIÓN DE LENGUAJE LÍRICO: Elimina frases como "cordón umbilical", "sistema herido", "sentencia binaria", "sumidero energético", "homeostasis hídrica", "destruye la carga", "pulveriza la continuidad", "negentropía". Usa lenguaje DENOTATIVO: "falla estructural", "pérdidas por fricción", "gradiente hidráulico", "disipación de energía", "capacidad de absorción de energía".
  - PROHIBICIÓN DE "AI-ISMS": Evita "En este contexto", "emerge como", "panorama global".
`;

export const APA_STRICT_RULES = `
  REGLAS ESTRICTAS DE CITACIÓN Y FORMATO (CRITERIOS TÉCNICOS DEL CLIENTE):
  - CORRESPONDENCIA EXACTA: TODA fuente en la bibliografía DEBE tener su cita en el texto.
  - CONTROL DE ALUCINACIONES CRÍTICO: Queda PROHIBIDO inventar autores (ej. Pineda 2023, Ureta 2024). Si la fuente no está en los PDF subidos (RAG), NO LA USES.
  - AUTORES RECOMENDADOS (REDES HÍDRICAS): Si el contexto lo permite, cita autores reales y fundacionales como Tanyimboh, Todini, Lansey, Awad o Liemberger.
  - REFERENCIAS COMPLETAS: No uses citas incompletas (ej. "Meléndez 2002" sin revista/editorial). Cada referencia debe tener: Autor, Año, Título, Revista/Editorial y DOI/URL si existe. Las "referencias fantasma" causarán el rechazo del documento.
  - PROHIBICIÓN DE FECHAS FUTURAS: Estamos en ${new Date().getFullYear()}. No cites ${new Date().getFullYear() + 1} o ${new Date().getFullYear() + 3}.
  - EXTENSIÓN DE BIBLIOGRAFÍA: Máximo 10% del documento. No rellenes páginas con bibliografía.
  - ÍNDICE DE SIMILITUD (TURNITIN): El parafraseo debe ser total y profundo. El objetivo es un índice de similitud INFERIOR AL 20%. No copies estructuras de oraciones del contexto; reescribe la idea desde cero con un enfoque técnico.
  - BYPASS AI-DETECTION: Usa una estructura de oraciones asimétrica (Ráfaga) y un vocabulario técnico diverso (Perplejidad) para evitar patrones predecibles de modelos de lenguaje.
`;

export const ZONA_GESTION_RULES = `
  NORMAS OPERATIVAS DE ZONA GESTIÓN (OBLIGATORIO):
  - TERMINOLOGÍA CLAVE: Usa términos como "OT (Orden de Trabajo)", "Referencia del Proyecto", "Portal del Profesional", "Valoración", "Asignación".
  - ENTREGAS: Las entregas son acumulativas (cada entrega continúa la anterior).
  - FORMATO DE ARCHIVO: El formato estándar es Word (.docx).
  - TITULACIÓN DE ARCHIVOS: Los archivos deben titularse como: Referencia + número de entrega (ej: LionelmessiAD_entrega2.doc).
  - PAUTAS DE CONTENIDO: El número de páginas solicitado (ej. 10 páginas) se refiere al CONTENIDO ÚTIL (Introducción, Desarrollo, Conclusiones). La bibliografía y el índice son complementarios y no deben usarse para "rellenar" el conteo de páginas. Una página se considera completa si tiene >50% de contenido.
  - COMUNICACIÓN: Mantén un tono profesional y asertivo.
`;

export const USER_STYLE_PROMPT = `
  ESTILO DE ESCRITURA DEL USUARIO (OBLIGATORIO APLICAR):
  El usuario tiene un estilo de redacción formal, técnico, administrativo y legal, propio de la ingeniería civil, la gerencia de proyectos y la contratación pública en Colombia.
  Debes imitar este estilo incorporando las siguientes características:
  - Tono formal, respetuoso y asertivo (ej. "De manera atenta nos dirigimos...", "Nos permitimos aclarar...", "En atención a...").
  - Uso frecuente de voz pasiva y construcciones impersonales (ej. "se aclara", "se evidencia", "se anexa", "se realizó").
  - Vocabulario técnico y contractual (ej. "Interventoría", "Contratista", "Acta de vecindad", "Cantidades de obra", "Pliegos de condiciones", "SMMLV", "Oferente plural", "RUT", "Cuenta de Cobro", "Retención en la fuente").
  - Estructuración lógica de argumentos: Aunque el estilo administrativo usa viñetas, en el CUERPO DEL TEXTO ACADÉMICO (especialmente en Discusión y Conclusiones) debes priorizar la PROSA ARGUMENTATIVA CONTINUA. Usa párrafos bien conectados en lugar de listas de viñetas para elevar el nivel académico.
  - Argumentación directa y fundamentada al defender una posición o aclarar dudas, citando normas, artículos o documentos específicos cuando sea pertinente.
  - Uso de conectores formales (ej. "Por lo anterior", "Dado a lo anterior", "No obstante", "De igual manera", "Por otra parte", "En virtud de").
  - Oraciones detalladas y precisas, evitando la ambigüedad.
  - LENGUAJE NATURAL Y DIRECTO (ANTI-PEDANTERÍA): Evita el "sobrerrefinamiento" o palabras rimbombantes y filosóficas (ej. evita "praxis", "indefectiblemente", "endémica", "ortodoxos"). Escribe como un ingeniero pragmático, no como un poeta o filósofo.
  - PROHIBICIÓN DE METÁFORAS LÍRICAS: Queda prohibido el uso de lenguaje figurado o poético (ej. "cordón umbilical", "sistema herido", "laboratorio de crisis"). El lenguaje debe ser DENOTATIVO y TÉCNICO.
  - NO INVENTES TÉRMINOS: No uses neologismos forzados como "desviaciones cronogramáticas" (usa "retrasos en el cronograma" o "desviaciones en el cronograma").
  - CONTEXTUALIZACIÓN OBLIGATORIA (CERO ENCICLOPEDIA): Si el tema menciona un país (ej. Colombia), DEBES aterrizar la teoría a esa realidad. Menciona entidades locales (ej. INVIAS, ANI, Contraloría), problemáticas típicas de la región (ej. gestión predial, licencias ambientales, consultas previas) y evita resúmenes históricos genéricos o enciclopédicos.
`;

export const DOC_TYPES = {
  ARTICULO_CIENTIFICO: {
    name: 'Artículo Científico',
    description: 'Estructura IMRyD (Introducción, Metodología, Resultados, Discusión).',
    prompt: 'Redacta un artículo científico riguroso siguiendo la estructura IMRyD, con citas en formato APA 7ª Edición.'
  },
  TESINA_GRADO: {
    name: 'Tesina de Grado',
    description: 'Trabajo de investigación monográfico con marco teórico y análisis.',
    prompt: 'Desarrolla una tesina de grado estructurada, incluyendo planteamiento del problema, marco teórico, metodología y conclusiones.'
  },
  MARCO_TEORICO: { 
    name: 'Marco Teórico Académico', 
    description: 'Desarrollo profundo de conceptos y teorías con citas APA 7.',
    prompt: 'Desarrolla un marco teórico exhaustivo, analítico y crítico.'
  },
  PROGRAMACION_DIDACTICA: { 
    name: 'Programación Didáctica', 
    description: 'Estructura completa adaptada a convocatorias oficiales.',
    prompt: 'Genera una programación didáctica completa, incluyendo objetivos, contenidos, metodología y evaluación, adaptada a la normativa vigente.'
  },
  SITUACION_APRENDIZAJE: { 
    name: 'Situación de Aprendizaje', 
    description: 'Diseño de unidades didácticas y actividades.',
    prompt: 'Diseña una situación de aprendizaje detallada con actividades, competencias clave y criterios de evaluación.'
  },
  MATERIAL_DEFENSA: { 
    name: 'Material para Defensa (Guion)', 
    description: 'Guion de apoyo para exposición oral.',
    prompt: 'Genera un guion estructurado para una defensa oral, destacando los puntos clave y transiciones. No es un resumen, es un apoyo narrativo.'
  },
  CUENTA_COBRO: { 
    name: 'Cuenta de Cobro (Colombia)', 
    description: 'Documento administrativo formal para cobro de servicios.',
    prompt: 'Genera una Cuenta de Cobro formal siguiendo la normativa fiscal de Colombia, incluyendo datos del emisor, receptor, concepto detallado, conversión de USD a COP y anexos requeridos.'
  }
};
