import { GoogleGenAI, GenerateContentResponse, Type, FunctionDeclaration } from "../lib/gemini-monitor";
import { AnalysisResult, Claim } from "../types";
import * as pdfjsLib from 'pdfjs-dist';
import { getRelevantContext } from './knowledgeService';
import { jsonrepair } from 'jsonrepair';
import { db } from '../firebase';
import { doc, getDoc } from 'firebase/firestore';
import { handleFirestoreError, OperationType } from '../firebase';

const CHUNK_SIZE = 200000; // Reverted to 200k for quota stability
const OVERLAP_SIZE = 20000; // 10% overlap
const MAIN_MODEL = "gemini-3-flash-preview"; // Used for deep consolidation
const FAST_MODEL = "gemini-3-flash-preview"; // Used for chunk extraction
const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500MB limit
const DRIVE_DOCS_LIMIT = 10; // Increased limit for RAG context

const searchGoogleDriveTool: FunctionDeclaration = {
  name: "search_google_drive",
  parameters: {
    type: Type.OBJECT,
    description: "Busca documentos relevantes en TODO Google Drive (incluyendo todas las carpetas, subcarpetas y unidades compartidas) para obtener contexto adicional sobre la reclamación (cronogramas, oficios, minutas).",
    properties: {
      query: {
        type: Type.STRING,
        description: "Términos de búsqueda (ej. 'retraso excavación', 'oficio 045'). Puedes usar ' OR ' para buscar múltiples términos a la vez.",
      },
    },
    required: ["query"],
  },
};

const readGoogleDriveFileTool: FunctionDeclaration = {
  name: "read_google_drive_file",
  parameters: {
    type: Type.OBJECT,
    description: "Lee el contenido de un archivo de Google Drive para profundizar en los detalles de un evento.",
    properties: {
      fileId: {
        type: Type.STRING,
        description: "El ID del archivo obtenido de la búsqueda.",
      },
    },
    required: ["fileId"],
  },
};

export async function parseScheduleWithGemini(text: string, useDrive = false, userId?: string): Promise<any[]> {
  try {
    const ai = new GoogleGenAI();
    
    let driveContext = "";
    if (useDrive) {
      driveContext = await getDriveKnowledgeContext(text, undefined, 'schedule', userId);
    }

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `You are an expert project controls engineer specializing in Primavera P6 and MS Project. 
      Your task is to parse the following text extracted from a project schedule document and extract EVERY task activity.
      
      CRITICAL: DO NOT SUMMARIZE. DO NOT SKIP TASKS. I need the full list of activities as they appear in the document.
      
The text is often messy because it comes from PDF exports where columns are merged.
Look for these patterns:
- Activity ID: Usually an alphanumeric code (e.g., A1000, 10, 1.1.1).
- Activity Name: The descriptive text of the task.
- Original Duration: A number representing days.
- WBS: Look for WBS codes (e.g., 1.1, 1.1.1) and WBS level names (e.g., "Civil Works", "Excavation").
- Predecessors: A list of IDs, sometimes with relationship types (FS, SS, FF, SF) and lags (e.g., 123FS+2d).

Return a JSON array of objects, where each object represents a task and has the following exact structure:
{
  "id": "string (the activity ID)",
  "name": "string (the name or description of the activity)",
  "duration": number (the original duration in days, just the number)",
  "wbs": "string (optional, the WBS code or level, e.g., '1.1.2')",
  "wbsName": "string (optional, the name of the WBS level, e.g., 'Civil Works')",
  "startDate": "string (optional, the start date as shown in the document, e.g., '2025-05-12')",
  "endDate": "string (optional, the finish date as shown in the document, e.g., '2025-05-22')",
  "predecessors": [
    {
      "id": "string (the ID of the predecessor activity)",
      "type": "string (one of 'FS', 'SS', 'FF', 'SF', default to 'FS')",
      "lag": number (the lag in days, default to 0)
    }
  ],
  "calendarId": "string (optional, e.g., 'Standard', '7-Day')",
  "constraintType": "string (optional, one of 'SNET', 'SNLT', 'FNET', 'FNLT', 'MSO', 'MFO')",
  "constraintDate": "string (optional, ISO date or day number if relative)"
}

Rules:
1. Extract ALL task activities. Only skip WBS headers if they contain NO duration and NO predecessors and are clearly just organizational.
2. If you find WBS headers, try to associate the following activities with that WBS code and name.
3. Carefully extract predecessors. If you see "123FS+2d", the ID is "123", type is "FS", and lag is 2.
3. Keep names as close to original as possible, only removing obvious PDF artifacts like page numbers or repeated headers.
4. If the duration is 0, it's a milestone.
5. Ensure the output is valid JSON. Do not include markdown formatting like \`\`\`json.
6. Ignore headers and footers that repeat on every page.
7. Use the provided Drive Knowledge context to better understand acronyms, project phases, or specific task names if they are unclear in the raw text.

Example Input (messy text from PDF):
1.1 CIVIL WORKS
A1000 10 Prior Consultation Final Report No 3 Yes 5/12/2025 9/05/2025 9/05/2025 A999FS+2d SNET 5/12/2025
A1010 5 Excavation Works Yes 2 No 10/05/2025 15/05/2025 A1000SS

Example Output:
[
  {
    "id": "A1000",
    "name": "Prior Consultation Final Report",
    "duration": 10,
    "wbs": "1.1",
    "wbsName": "CIVIL WORKS",
    "predecessors": [{"id": "A999", "type": "FS", "lag": 2}],
    "constraintType": "SNET",
    "constraintDate": "2025-12-05"
  },
  {
    "id": "A1010",
    "name": "Excavation Works",
    "duration": 5,
    "wbs": "1.1",
    "wbsName": "CIVIL WORKS",
    "predecessors": [{"id": "A1000", "type": "SS", "lag": 0}]
  }
]

${driveContext ? `\nDRIVE KNOWLEDGE CONTEXT:\n${driveContext}\n` : ''}

Schedule Text:
${text}
`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              name: { type: Type.STRING },
              duration: { type: Type.NUMBER },
              wbs: { type: Type.STRING },
              wbsName: { type: Type.STRING },
              startDate: { type: Type.STRING },
              endDate: { type: Type.STRING },
              predecessors: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    type: { type: Type.STRING },
                    lag: { type: Type.NUMBER }
                  },
                  required: ["id", "type", "lag"]
                }
              },
              calendarId: { type: Type.STRING },
              constraintType: { type: Type.STRING },
              constraintDate: { type: Type.STRING }
            },
            required: ["id", "name", "duration", "predecessors"]
          }
        }
      }
    });

    const jsonStr = response.text?.trim() || "[]";
    return JSON.parse(jsonStr);
  } catch (error) {
    console.error("Error parsing schedule with Gemini:", error);
    return [];
  }
}

export async function extractTextFromPDF(base64Data: string, fileName: string, onProgress?: (msg: string) => void): Promise<string> {
  try {
    const pdfjs = (pdfjsLib as any).default || pdfjsLib;
    const pdfjsVersion = pdfjs.version || '5.5.207';
    pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsVersion}/build/pdf.worker.min.mjs`;
    
    // Decode base64 to Uint8Array efficiently without regex replace
    const binaryString = window.atob(base64Data);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    
    const loadingTask = pdfjs.getDocument({ data: bytes });
    const pdf = await loadingTask.promise;
    let extractedText = `\n\n--- INICIO DOCUMENTO: ${fileName} ---\n`;
    
    const maxPages = pdf.numPages;
    const pageTexts: string[] = [];
    
    // Process pages in batches to avoid memory issues and provide better progress
    const BATCH_SIZE = 10;
    for (let i = 0; i < maxPages; i += BATCH_SIZE) {
        const currentBatchSize = Math.min(BATCH_SIZE, maxPages - i);
        if (onProgress) onProgress(`Extrayendo texto de ${fileName}: página ${i + 1} de ${maxPages}...`);
        
        const batchPromises = Array.from({ length: currentBatchSize }, async (_, j) => {
            const pageNum = i + j + 1;
            const page = await pdf.getPage(pageNum);
            const textContent = await page.getTextContent();
            
            let lastY = -1;
            let pageText = `\n[Página ${pageNum}]\n`;
            
            for (const item of textContent.items as any[]) {
              if (lastY !== -1 && Math.abs(item.transform[5] - lastY) > 5) {
                pageText += "\n";
              }
              pageText += item.str + " ";
              lastY = item.transform[5];
            }
            
            return pageText;
        });

        const batchResults = await Promise.all(batchPromises);
        pageTexts.push(...batchResults);
    }

    extractedText += pageTexts.join("\n") + "\n";
    extractedText += `\n--- FIN DOCUMENTO: ${fileName} ---\n`;
    
    const rawTextLength = extractedText.length - (`\n\n--- INICIO DOCUMENTO: ${fileName} ---\n`.length + `\n--- FIN DOCUMENTO: ${fileName} ---\n`.length);
    if (rawTextLength < 50) {
      return `\n\n[ADVERTENCIA: El documento ${fileName} parece ser una imagen escaneada sin texto seleccionable. La extracción de texto falló. Por favor, proporciona un documento con texto (OCR).]\n`;
    }
    
    return extractedText;
  } catch (err) {
    console.error(`Error extracting text from ${fileName}:`, err);
    return `\n\n[ERROR AL EXTRAER TEXTO DE ${fileName}]\n`;
  }
}

async function runGeminiPrompt(ai: any, payloadText: string, mode: string, useDrive = false, modelName = MAIN_MODEL, userId?: string): Promise<AnalysisResult> {
  const model = modelName; 
  
  let modeInstructions = "";
  if (mode === 'review') {
    modeInstructions = `MODO: AUDITORÍA FORENSE DE RECLAMACIONES (RIGOR TÉCNICO MÁXIMO). 
       - TU OBJETIVO: Identificar y extraer ÚNICAMENTE los reclamos (claims) formales o eventos principales claramente identificados en el texto.
       - PRIORIDAD ABSOLUTA: Validación de Mérito y Legitimidad basada en AACE 120R-21.
       - NO REALICES CÁLCULOS DE QUANTUM (MONTO) por ahora, a menos que el documento los mencione explícitamente como una pretensión final. Enfócate en la DEFENSA TÉCNICA.
       - REGLA DE ORO 1: NO INVENTES NI FRAGMENTES. Si el documento presenta un número específico de reclamos (ej. 18 reclamos, Reclamo 1 al 18), extrae EXACTAMENTE esos.
       - REGLA DE ORO 2: EXHAUSTIVIDAD OBLIGATORIA. Extrae la lista COMPLETA de eventos identificados.`;
  } else if (mode === 'discovery') {
    modeInstructions = `MODO: DISCOVERY Y MINERÍA DE EVENTOS (EXHAUSTIVIDAD TOTAL). 
       - TU OBJETIVO: Identificar CUALQUIER evento que pueda generar un reclamo futuro.
       - ANÁLISIS DE MÉRITO: Por cada evento, evalúa su reclamabilidad según AACE 120R-21 (Causalidad, Notificación, Entitlement).
       - SENSIBILIDAD: Máxima. Cualquier mención a problemas de ejecución debe ser reportada.
       - REGLA DE ORO: NO RESUMAS. Enumera cada evento por separado con su fecha y causa.`;
  } else if (mode === 'consolidate') {
    modeInstructions = `MODO: CONSOLIDACIÓN MAESTRA (SIN PÉRDIDA DE DATOS).
       - Recibes múltiples análisis parciales. 
       - TU OBJETIVO: Crear la lista definitiva de reclamos del proyecto.
       - REGLA DE ORO: NO ELIMINES NADA. Solo fusiona si el evento es EXACTAMENTE el mismo (mismo título, misma fecha, misma descripción).
       - INTEGRIDAD: Asegúrate de que las descripciones técnicas no se pierdan.`;
  } else if (mode === 'refine') {
    modeInstructions = `MODO: REFINAMIENTO DE RECLAMACIONES (CRÍTICO - ELIMINACIÓN DE DUPLICADOS Y SUMA EXACTA).
       - Recibes una lista de reclamos extraídos de múltiples partes de un documento.
       - TU OBJETIVO: Consolidar la lista eliminando RECLAMOS DUPLICADOS (mismo evento, misma fecha, misma causa), pero manteniendo separados los eventos que son distintos.
       - REGLA DE ORO 1: FUSIONA los reclamos que sean claramente el mismo evento reportado en diferentes partes del texto. Combina sus descripciones para hacer un reclamo más robusto.
       - REGLA DE ORO 2: NO agrupes eventos distintos bajo categorías generales. Si son problemas diferentes, mantenlos separados.
       - REGLA DE ORO 3: SUMA EXACTA DEL QUANTUM. El campo 'totalClaimedValue' DEBE SER EXACTAMENTE LA SUMA MATEMÁTICA de todos los campos 'estimatedValue' de los reclamos resultantes tras la deduplicación.`;
  } else if (mode === 'rebuttal') {
    modeInstructions = `MODO: CONTRADICCIÓN PERICIAL (REBUTTAL EXPERT WITNESS).
       - Estás analizando un informe pericial o de reclamación de la CONTRAPARTE.
       - TU OBJETIVO: Actuar como perito contradictor. Debes buscar debilidades, falencias metodológicas, falta de nexo causal, errores de cálculo y afirmaciones sin sustento.
       - REGLA DE ORO 1: Cada "claim" extraído representará una DEBILIDAD o HALLAZGO CRÍTICO en el informe de la contraparte.
       - REGLA DE ORO 2: En el campo "recommendations", proporciona los contra-argumentos o la estrategia de defensa para desvirtuar esa debilidad.
       - ENFOQUE: Destruye constructiva y técnicamente el informe (AACE, SCL, FIDIC). Busca dónde fallan en probar causa-efecto o dónde inflan el quantum.`;
  } else if (mode === 'shielding') {
    modeInstructions = `MODO: BLINDAJE DE INFORME (CROSS-CHECK).
       - Estás analizando un INFORME PRINCIPAL (que queremos defender) cruzado contra INFORMES DE LA CONTRAPARTE.
       - TU OBJETIVO: Identificar las vulnerabilidades de nuestro informe principal frente a los argumentos de la contraparte y recomendar cómo reforzarlo.
       - REGLA DE ORO 1: Cada "claim" extraído representará un PUNTO DE VULNERABILIDAD o RIESGO en nuestro informe principal, basado en lo que dice la contraparte.
       - REGLA DE ORO 2: En el campo "recommendations", proporciona la ESTRATEGIA DE BLINDAJE: qué evidencia adicional necesitamos, qué cálculos debemos revisar, o cómo ajustar nuestra narrativa para anular el ataque de la contraparte.
       - ENFOQUE: Protege nuestro informe. Anticipa los ataques de la contraparte y sugiere mejoras técnicas (AACE, SCL, FIDIC) para hacer nuestro informe inatacable.`;
  }

  const basePrompt = `
    ACTÚA COMO UN PERITO TÉCNICO VETERANO Y EXPERTO EN RECLAMACIONES (EXPERT WITNESS).
    
    ${modeInstructions}
    
    CRITICAL: El usuario espera identificar una gran cantidad de eventos (potencialmente más de 100). 
    NO RESUMAS. EXTRAE CADA EVENTO INDIVIDUALMENTE. 
    Si el documento menciona 116 eventos, debes intentar extraer los 116 eventos con su respectivo análisis.
    
    INSTRUCCIONES DE ANÁLISIS DE MÉRITO (AACE 120R-21 y 130R-23):
    Para cada reclamo/evento, DEBES analizar los siguientes 7 elementos para demostrar el mérito contractual:
    1. Ocurrencia del evento causal: ¿Ocurrió realmente el evento? (Prueba documental).
    2. Cumplimiento de requisitos de cambio o modificación: ¿Se cumplieron los requisitos contractuales para solicitar el cambio?
    3. Derecho a presentar reclamo: ¿Existe el derecho contractual para presentar el reclamo?
    4. Demostración que el evento afectó los costos y/o tiempos del proyecto: ¿Cómo afectó este evento específico a la obra? (Nexo causal).
    5. Esfuerzo prudente para mitigar el impacto: ¿Hizo el contratista algo para evitar o reducir el impacto?
    6. Responsabilidad: ¿Quién es el responsable del impacto resultante del evento?
    7. Cuantificación del impacto: Validez y existencia del cálculo del impacto en tiempo y/o costo.

    INSTRUCCIONES DE RIESGO (CRÍTICO):
    1. overallRiskScore: Debe ser un número entero entre 0 y 100.
       - LÓGICA: El riesgo es INVERSAMENTE proporcional a la fortaleza técnica (entitlement, causation).
       - FÓRMULA: 100 - (Promedio de entitlementScore y causationScore). 
    
    INSTRUCCIONES DE EXTRACCIÓN (MANDATORIO):
    - PRECISIÓN EXTREMA: Extrae ÚNICAMENTE los reclamos (claims) formales o eventos de impacto.
    - CITAS EXACTAS (PAGE INDEXING): DEBES incluir SIEMPRE la referencia a la página exacta [Página X].
    - QUANTUM (DEPRIORIZADO): No te esfuerces en calcular montos si no están claros. Prioriza la validación del mérito.
    - SUMA DE QUANTUM: Si hay montos, 'totalClaimedValue' debe ser la suma de 'estimatedValue'. Si no hay montos, pon 0.
    
    INSTRUCCIONES DE COMPARACIÓN (SI SE PROPORCIONAN EVENTOS DEL CLIENTE):
    Si el usuario proporcionó una lista de "EVENTOS IDENTIFICADOS POR EL CLIENTE", DEBES:
    1. Comparar cada evento del cliente con lo que encuentres en el documento.
    2. Determinar la VIABILIDAD de cada evento del cliente (Alta, Media, Baja, Nula) basándote en la evidencia del documento.
    3. Identificar coincidencias (matches), eventos que el cliente vio pero la IA no (missingInAI), y eventos que la IA encontró pero el cliente no (missingInClient).
    4. Para 'matches' y 'missingInAI', DEBES realizar un análisis utilizando las prácticas recomendadas AACE 120R-21 y 130R-23, determinando la causa, el responsable y si tiene mérito de reclamo.
    5. El campo 'clientComparison' en el JSON de salida es OBLIGATORIO si se proporcionan estos eventos.

    ESTRUCTURA DE SALIDA (JSON ESTRICTO):
    {
      "summary": "Resumen ejecutivo detallado y amplio del análisis...",
      "overallRiskScore": 0-100,
      "totalClaimedValue": número,
      "improvementPlan": ["Recomendación de mejora 1 detallada", "Recomendación 2..."],
      "lessonsLearned": ["Lección aprendida 1 detallada", "Lección 2..."],
      "clientComparison": {
        "matches": [
          { 
            "clientTitle": "...", 
            "aiTitle": "...", 
            "viability": "Alta/Media/Baja/Nula", 
            "reasoning": "Justificación técnica...",
            "cause": "Causa raíz del evento...",
            "responsibleParty": "Parte responsable (Contratista, Cliente, etc.)...",
            "meritAnalysis": "Análisis de si tiene mérito para un reclamo...",
            "aace120RAnalysis": "Análisis según AACE 120R-21 (Causalidad, Notificación, Entitlement, etc.)...",
            "aace130RAnalysis": "Análisis según AACE 130R-23 (Impacto Acumulativo, etc.)..."
          }
        ],
        "missingInAI": [
          { 
            "clientTitle": "...", 
            "viability": "Nula/Baja", 
            "reasoning": "Por qué no se encontró sustento en el documento...",
            "cause": "Causa raíz (si se puede inferir)...",
            "responsibleParty": "Parte responsable (si se puede inferir)...",
            "meritAnalysis": "Análisis de mérito...",
            "aace120RAnalysis": "Análisis según 120R-21...",
            "aace130RAnalysis": "Análisis según 130R-23..."
          }
        ],
        "missingInClient": [
          { "aiTitle": "...", "description": "Breve descripción del evento omitido por el cliente..." }
        ]
      },
      "claims": [
        {
          "id": "id_unico",
          "title": "Título descriptivo del reclamo",
          "date": "Fecha del evento (ej. 15-Ene-2024)",
          "description": "Análisis técnico del evento. Debe incluir contexto, causas raíz e impactos. Sé preciso y detallado pero evita redundancias para permitir la extracción de múltiples eventos.",
          "type": "Delay | Disruption | Acceleration | Other",
          "entitlementScore": 0-100,
          "causationScore": 0-100,
          "quantumScore": 0-100,
          "methodologyApplied": "Nombre del método (ej. Milla Medida, Costo Total Modificado, etc.)",
          "methodologyDetails": "Análisis de por qué este método es el adecuado.",
          "calculationMethod": "Explicación del método de cálculo utilizado.",
          "example": "Extracto pertinente del documento.",
          "alignmentAACE": "Alineación AACE detallada",
          "alignmentFIDIC": "Alineación FIDIC detallada",
          "recommendations": ["Recomendación accionable 1", "Recomendación accionable 2"],
          "criticalPathImpact": boolean,
          "estimatedValue": número,
          "citations": ["Cita textual EXACTA del documento subido que respalde este reclamo, INCLUYENDO EL NÚMERO DE PÁGINA (ej. '[Página 45] El contratista...')"],
          "responsibleParty": "Entidad o persona responsable del evento (ej. Contratista, Entidad Contratante, Interventoría, Fuerza Mayor)",
          "concurrency": "Indica si hay concurrencia de retrasos o eventos (ej. 'Concurrente con paro nacional', 'Retraso exclusivo del contratista', 'Ninguna')",
          "meritAnalysis": "VALIDACIÓN DE RECLAMABILIDAD (MÉRITO): Analiza si el evento tiene mérito de reclamo según AACE 120R-21 y FIDIC 2017. Indica si es 'Reclamable', 'No Reclamable' o 'Parcialmente Reclamable' y justifica técnicamente.",
          "causalEventOccurrence": "1. Ocurrencia del evento causal: Evidencia de que el evento causal realmente ocurrió.",
          "changeRequirementCompliance": "2. Cumplimiento de requisitos de cambio o modificación: Análisis de si se cumplieron los requisitos de notificación o cambio.",
          "claimRight": "3. Derecho a presentar reclamo: Base contractual que otorga el derecho a reclamar.",
          "impactDemonstration": "4. Demostración que el evento afectó los costos y/o tiempos del proyecto: Demostración del nexo causal entre el evento y el impacto.",
          "mitigationEffort": "5. Esfuerzo prudente para mitigar el impacto: Análisis de los esfuerzos de mitigación realizados.",
          "responsibility": "6. Responsabilidad: Quién es el responsable del impacto resultante del evento.",
          "quantification": "7. Cuantificación del impacto: Validez y existencia del cálculo del impacto en tiempo y/o costo.",
          "cumulativeImpactAnalysis": "ANÁLISIS DE IMPACTO ACUMULADO (AACE 130R-23): Evalúa si este evento contribuye a un efecto sinérgico ('ripple effect') que afecta a trabajos no cambiados originalmente.",
          "synergisticEffectScore": 0-100,
          "disruptionToUnchangedWork": "Descripción de cómo este evento interfiere con la productividad de otras actividades no relacionadas directamente (Efecto dominó)."
        }
      ]
    }
  `;

  const relevantContext = await getRelevantContext(payloadText);
  const contextText = relevantContext.map(c => `[Fuente: ${c.source}, p.${c.page}]\n${c.content}`).join('\n\n');
  
  const finalPrompt = `${basePrompt}\n\nCONTEXTO TÉCNICO DE REFERENCIA:\n${contextText}`;

  const contents = [
    {
      parts: [
        { text: `DATOS A ANALIZAR:\n${payloadText}` },
        { text: finalPrompt }
      ]
    }
  ];

  const tools = useDrive 
    ? [
        { functionDeclarations: [searchGoogleDriveTool, readGoogleDriveFileTool] }
      ] 
    : [{ googleSearch: {} }];

  // CRITICAL: Built-in tools (googleSearch) and responseMimeType: "application/json" 
  // (which often uses Function Calling internally) cannot be combined in some environments.
  // We will only use responseMimeType if NO tools are present, or if we are in a mode that requires it.
  const useJsonMode = !useDrive && (mode === 'consolidate' || mode === 'refine'); // Consolidate/Refine don't use tools in this implementation

  let response;
  try {
    response = await ai.models.generateContent({
      model,
      contents,
      config: {
        tools: useDrive || (mode !== 'consolidate' && mode !== 'refine') ? tools : undefined,
        responseMimeType: useJsonMode ? "application/json" : undefined,
        temperature: 0.1,
        maxOutputTokens: 8192,
        responseSchema: useJsonMode ? {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            overallRiskScore: { type: Type.NUMBER },
            totalClaimedValue: { type: Type.NUMBER },
            improvementPlan: { type: Type.ARRAY, items: { type: Type.STRING } },
            lessonsLearned: { type: Type.ARRAY, items: { type: Type.STRING } },
            claims: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  title: { type: Type.STRING },
                  date: { type: Type.STRING },
                  description: { type: Type.STRING },
                  type: { type: Type.STRING },
                  entitlementScore: { type: Type.NUMBER },
                  causationScore: { type: Type.NUMBER },
                  quantumScore: { type: Type.NUMBER },
                  methodologyApplied: { type: Type.STRING },
                  methodologyDetails: { type: Type.STRING },
                  calculationMethod: { type: Type.STRING },
                  example: { type: Type.STRING },
                  alignmentAACE: { type: Type.STRING },
                  alignmentFIDIC: { type: Type.STRING },
                  recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
                  criticalPathImpact: { type: Type.BOOLEAN },
                  estimatedValue: { type: Type.NUMBER },
                  citations: { type: Type.ARRAY, items: { type: Type.STRING } },
                  responsibleParty: { type: Type.STRING },
                  concurrency: { type: Type.STRING },
                  meritAnalysis: { type: Type.STRING },
                  causalEventOccurrence: { type: Type.STRING },
                  changeRequirementCompliance: { type: Type.STRING },
                  claimRight: { type: Type.STRING },
                  impactDemonstration: { type: Type.STRING },
                  mitigationEffort: { type: Type.STRING },
                  responsibility: { type: Type.STRING },
                  quantification: { type: Type.STRING },
                  cumulativeImpactAnalysis: { type: Type.STRING },
                  synergisticEffectScore: { type: Type.NUMBER },
                  disruptionToUnchangedWork: { type: Type.STRING }
                },
                required: ["id", "title", "description", "type", "entitlementScore", "causationScore", "quantumScore", "meritAnalysis"]
              }
            }
          },
          required: ["summary", "overallRiskScore", "totalClaimedValue", "improvementPlan", "lessonsLearned", "claims"]
        } : undefined
      }
    }) as GenerateContentResponse;
  } catch (e: any) {
    if (e.message?.includes('404') || e.message?.includes('NOT_FOUND')) {
      console.warn(`Model ${model} not found, falling back to gemini-flash-latest`);
      response = await ai.models.generateContent({
        model: 'gemini-flash-latest',
        contents,
        config: {
          tools: useDrive || (mode !== 'consolidate' && mode !== 'refine') ? tools : undefined,
          responseMimeType: useJsonMode ? "application/json" : undefined,
          temperature: 0.1,
          maxOutputTokens: 8192,
          responseSchema: useJsonMode ? {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              overallRiskScore: { type: Type.NUMBER },
              totalClaimedValue: { type: Type.NUMBER },
              improvementPlan: { type: Type.ARRAY, items: { type: Type.STRING } },
              lessonsLearned: { type: Type.ARRAY, items: { type: Type.STRING } },
              claims: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    title: { type: Type.STRING },
                    date: { type: Type.STRING },
                    description: { type: Type.STRING },
                    type: { type: Type.STRING },
                    entitlementScore: { type: Type.NUMBER },
                    causationScore: { type: Type.NUMBER },
                    quantumScore: { type: Type.NUMBER },
                    methodologyApplied: { type: Type.STRING },
                    methodologyDetails: { type: Type.STRING },
                    calculationMethod: { type: Type.STRING },
                    example: { type: Type.STRING },
                    alignmentAACE: { type: Type.STRING },
                    alignmentFIDIC: { type: Type.STRING },
                    recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
                    criticalPathImpact: { type: Type.BOOLEAN },
                    estimatedValue: { type: Type.NUMBER },
                    citations: { type: Type.ARRAY, items: { type: Type.STRING } },
                    responsibleParty: { type: Type.STRING },
                    concurrency: { type: Type.STRING },
                    meritAnalysis: { type: Type.STRING },
                    causalEventOccurrence: { type: Type.STRING },
                    changeRequirementCompliance: { type: Type.STRING },
                    claimRight: { type: Type.STRING },
                    impactDemonstration: { type: Type.STRING },
                    mitigationEffort: { type: Type.STRING },
                    responsibility: { type: Type.STRING },
                    quantification: { type: Type.STRING },
                    cumulativeImpactAnalysis: { type: Type.STRING },
                    synergisticEffectScore: { type: Type.NUMBER },
                    disruptionToUnchangedWork: { type: Type.STRING }
                  },
                  required: ["id", "title", "description", "type", "entitlementScore", "causationScore", "quantumScore", "meritAnalysis"]
                }
              }
            },
            required: ["summary", "overallRiskScore", "totalClaimedValue", "improvementPlan", "lessonsLearned", "claims"]
          } : undefined
        }
      }) as GenerateContentResponse;
    } else {
      throw e;
    }
  }

  // Handle Function Calls
  let functionCalls = response.functionCalls;
  if (functionCalls && useDrive) {
    const functionResponses = [];
    for (const call of functionCalls) {
      const args = call.args as any;
      if (call.name === "search_google_drive") {
        const res = await fetch(`/api/drive/search?q=${encodeURIComponent(args.query)}`, {
          headers: await getAuthHeaders(userId)
        });
        
        let data;
        if (res.ok) {
          data = await res.json();
        } else {
          console.error("Function call search failed:", res.status, await res.text());
          data = { error: "Failed to search Drive" };
        }
        
        functionResponses.push({ name: call.name, response: { content: data }, id: call.id });
      } else if (call.name === "read_google_drive_file") {
        const res = await fetch(`/api/drive/read/${args.fileId}`, {
          headers: await getAuthHeaders(userId)
        });
        
        let data;
        if (res.ok) {
          data = await res.json();
        } else {
          console.error("Function call read failed:", res.status, await res.text());
          data = { error: "Failed to read file from Drive" };
        }
        
        functionResponses.push({ name: call.name, response: { content: data }, id: call.id });
      }
    }

    if (functionResponses.length > 0) {
      response = await ai.models.generateContent({
        model,
        contents: [
          ...contents,
          { role: 'model', parts: response.candidates[0].content.parts },
          { role: 'user', parts: functionResponses.map(r => ({ functionResponse: r })) }
        ],
        config: { 
          tools, 
          // Still avoiding responseMimeType here if tools are used
          temperature: 0.1
        }
      });
    }
  }

  let jsonStr = response.text?.trim() || "{}";
  
  // Robust JSON extraction using regex to find the first { and last }
  const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    jsonStr = jsonMatch[0];
  } else {
    // Fallback to markdown block removal if regex fails
    if (jsonStr.startsWith("```json")) jsonStr = jsonStr.replace(/^```json\n?/, "").replace(/\n?```$/, "");
    else if (jsonStr.startsWith("```")) jsonStr = jsonStr.replace(/^```\n?/, "").replace(/\n?```$/, "");
  }
  
  let result: AnalysisResult;
  try {
    result = JSON.parse(jsonStr);
  } catch (e) {
    console.warn("JSON parse failed, attempting repair...");
    try {
      result = JSON.parse(jsonrepair(jsonStr));
    } catch (repairError) {
      console.warn("Standard JSON repair failed, attempting aggressive truncation repair...");
      const lastBraceIndex = jsonStr.lastIndexOf('}');
      if (lastBraceIndex > 0) {
        // Truncate to the last complete object and let jsonrepair close the rest
        const truncatedJson = jsonStr.substring(0, lastBraceIndex + 1);
        
        try {
          result = JSON.parse(jsonrepair(truncatedJson));
          console.log("Aggressive repair succeeded! Salvaged partial data.");
        } catch (e2) {
          console.error("Aggressive JSON repair failed. Raw string:", jsonStr);
          throw new Error("El modelo generó una respuesta truncada o inválida. Intenta con un documento más pequeño.");
        }
      } else {
        console.error("JSON repair failed completely. Raw string:", jsonStr);
        throw new Error("El modelo generó una respuesta truncada o inválida. Intenta con un documento más pequeño.");
      }
    }
  }
  
  if (!result.claims) result.claims = [];
  
  result.claims = result.claims.map((c, idx) => {
    const uniqueId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' 
      ? crypto.randomUUID() 
      : Math.random().toString(36).substring(2, 15);
    const timestamp = Date.now();
    return { 
      ...c, 
      id: c.id ? `${c.id}-${idx}-${uniqueId}-${timestamp}` : `claim-${idx}-${uniqueId}-${timestamp}`,
      status: c.status || 'completed' 
    };
  });
  
  // Fallbacks just in case the AI ignores the schema requirements
  if (!result.improvementPlan || result.improvementPlan.length === 0) {
    result.improvementPlan = ["Mejorar la trazabilidad documental de los eventos.", "Implementar un control de cambios más riguroso según estándares AACE."];
  }
  if (!result.lessonsLearned || result.lessonsLearned.length === 0) {
    result.lessonsLearned = ["La falta de notificaciones tempranas debilita la posición contractual.", "Es vital mantener cronogramas actualizados (As-Built) para análisis de impacto."];
  }

  return result;
}

async function runGeminiPromptWithRetry(ai: any, payloadText: string, mode: string, useDrive = false, retries = 5, delay = 20000, currentModel = FAST_MODEL, userId?: string): Promise<AnalysisResult> {
  try {
    return await runGeminiPrompt(ai, payloadText, mode, useDrive, currentModel, userId);
  } catch (error: any) {
    let errorMessage = error.message || "";
    if (typeof errorMessage === 'object') {
      try { errorMessage = JSON.stringify(errorMessage); } catch (e) { errorMessage = String(errorMessage); }
    } else {
      errorMessage = String(errorMessage);
    }
    
    // Many 429 Rate Limit errors include the word "billing", so we treat them all as retryable quota errors
    const isQuotaError = errorMessage.includes('429') || errorMessage.toLowerCase().includes('quota') || errorMessage.toLowerCase().includes('rate limit') || errorMessage.toLowerCase().includes('resource_exhausted') || errorMessage.toLowerCase().includes('billing');
    const isTimeoutError = errorMessage.toLowerCase().includes('timeout') || errorMessage.includes('503') || errorMessage.includes('504');
    const isJsonError = errorMessage.includes('truncada o inválida') || errorMessage.includes('JSON');
    const isRetryableError = isQuotaError || isTimeoutError || isJsonError;
    
    if (retries > 0 && isRetryableError) {
      const jitter = Math.random() * 10000;
      const nextDelay = delay + jitter;
      
      // Fallback to FAST_MODEL if we're hitting persistent errors
      const nextModel = FAST_MODEL;
      
      console.warn(`Error (${isQuotaError ? 'Quota/RateLimit' : 'Timeout/Server'}), retrying in ${Math.round(nextDelay)}ms... (${retries} retries left). Model: ${nextModel}`);
      await new Promise(resolve => setTimeout(resolve, nextDelay));
      
      // Exponential backoff with a cap
      const backoffFactor = 2.0;
      return runGeminiPromptWithRetry(ai, payloadText, mode, useDrive, retries - 1, Math.min(delay * backoffFactor, 60000), nextModel, userId);
    }
    
    if (isQuotaError) {
      throw new Error("Se ha excedido la cuota de uso de la API tras múltiples reintentos. Por favor, espera unos minutos o verifica los límites de tu proyecto en Google Cloud.");
    }
    throw error;
  }
}

async function runGeminiPromptWithTimeout(ai: any, payloadText: string, mode: string, useDrive = false, modelToUse = FAST_MODEL, userId?: string): Promise<AnalysisResult> {
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error(`TIEMPO EXCEDIDO en la parte actual. El análisis tomó más de 15 minutos.`)), 900000); // 15 minutes per chunk
    });
    return Promise.race([runGeminiPromptWithRetry(ai, payloadText, mode, useDrive, 5, 20000, modelToUse, userId), timeoutPromise]);
}

// Helper to get auth headers from Firestore
async function getAuthHeaders(userId?: string) {
  if (!userId) return {};
  
  const path = `users/${userId}/config/google_drive`;
  try {
    const driveDoc = await getDoc(doc(db, path));
    if (driveDoc.exists()) {
      const driveData = driveDoc.data();
      const tokens = driveData.tokens;
      if (tokens) {
        const tokensStr = typeof tokens === 'string' ? tokens : JSON.stringify(tokens);
        // Send the full JSON string (base64 encoded) so the server can have the full context (including refresh_token)
        // Using btoa(unescape(encodeURIComponent(str))) for safe UTF-8 base64 encoding
        try {
          const base64Tokens = btoa(unescape(encodeURIComponent(tokensStr)));
          return { 'Authorization': `Bearer ${base64Tokens}` };
        } catch (e) {
          // Fallback to URI encoding if base64 fails
          return { 'Authorization': `Bearer ${encodeURIComponent(tokensStr)}` };
        }
      }
    }
  } catch (e) {
    handleFirestoreError(e, OperationType.GET, path);
  }
  return {};
}

// Generic retry wrapper for simple text generation - optimized for speed
async function generateTextWithRetry(ai: any, model: string, contents: string, retries = 8, delay = 15000): Promise<string> {
  try {
    const response = await ai.models.generateContent({
      model: model,
      contents: contents,
    });
    return response.text || "";
  } catch (error: any) {
    const errorMessage = String(error.message || error);
    const isQuotaError = errorMessage.includes('429') || errorMessage.toLowerCase().includes('quota') || errorMessage.toLowerCase().includes('rate limit') || errorMessage.toLowerCase().includes('resource_exhausted');
    
    if (retries > 0 && isQuotaError) {
      console.warn(`Quota error in generateText, retrying in ${delay}ms... (${retries} left)`);
      await new Promise(resolve => setTimeout(resolve, delay + (Math.random() * 5000)));
      return generateTextWithRetry(ai, model, contents, retries - 1, delay * 2.5);
    }
    throw error;
  }
}

async function getDriveKnowledgeContext(payloadText: string, onProgress?: (msg: string) => void, contextType: 'claims' | 'schedule' = 'claims', userId?: string): Promise<string> {
  try {
    if (onProgress) onProgress("Generando búsqueda inteligente en Google Drive...");
    
    const ai = new GoogleGenAI();
    
    const promptContent = contextType === 'claims' 
      ? `Analiza este fragmento de documento de construcción y genera una consulta de búsqueda para Google Drive que ayude a encontrar estándares técnicos (AACE, FIDIC), normativas locales o antecedentes del proyecto que den soporte a las reclamaciones mencionadas.\n\nDocumento: ${payloadText.substring(0, 3000)}\n\nResponde SOLO con la consulta de búsqueda (ej. "FIDIC Yellow Book 2017 extension of time clauses").`
      : `Analiza este fragmento de cronograma de construcción y genera una consulta de búsqueda para Google Drive que ayude a encontrar documentos del proyecto, líneas base, o reportes de progreso relacionados con estas actividades.\n\nCronograma: ${payloadText.substring(0, 3000)}\n\nResponde SOLO con la consulta de búsqueda (ej. "Project Baseline Schedule Report").`;
 
    // Add a timeout to the search query generation to avoid blocking the whole process
    let searchText = "";
    try {
      const timeoutPromise = new Promise<string>((_, reject) => setTimeout(() => reject(new Error("Timeout")), 15000));
      searchText = await Promise.race([
        generateTextWithRetry(ai, FAST_MODEL, promptContent),
        timeoutPromise
      ]);
    } catch (e) {
      console.warn("Drive search query generation timed out or failed, using fallback.");
      searchText = contextType === 'claims' ? "reclamaciones construcción estándares técnicos" : "cronograma proyecto baseline";
    }
 
    const searchQuery = searchText.trim() || (contextType === 'claims' ? "reclamaciones construcción estándares técnicos" : "cronograma proyecto baseline");
    
    if (onProgress) onProgress(`Buscando en Drive: "${searchQuery}"...`);
    
    // 1. Buscar archivos relevantes
    const searchRes = await fetch(`/api/drive/search?q=${encodeURIComponent(searchQuery)}`, {
      headers: await getAuthHeaders(userId)
    });
    
    if (!searchRes.ok) {
      console.error("Drive search failed:", searchRes.status, await searchRes.text());
      return "";
    }
    
    const files = await searchRes.json();
    
    if (!files || files.length === 0) return "";
 
    // 2. Leer los primeros archivos encontrados para obtener un contexto más amplio en paralelo
    let driveContext = "\n--- CONOCIMIENTO TÉCNICO Y ANTECEDENTES DESDE GOOGLE DRIVE (RAG) ---\n";
    const filesToRead = files.slice(0, DRIVE_DOCS_LIMIT);
    
    if (onProgress) onProgress(`Leyendo ${filesToRead.length} documentos de Drive en paralelo...`);
    
    const filePromises = filesToRead.map(async (file: any) => {
      try {
        const readRes = await fetch(`/api/drive/read/${file.id}`, {
          headers: await getAuthHeaders(userId)
        });
        
        if (!readRes.ok) return null;
        
        const fileData = await readRes.json();
        if (fileData.content) {
          return `\n[FUENTE DRIVE: ${file.name}]\n${fileData.content.substring(0, 5000)}\n`;
        }
      } catch (e) {
        console.error(`Error reading drive file ${file.name}:`, e);
      }
      return null;
    });

    const results = await Promise.all(filePromises);
    results.forEach(res => {
      if (res) driveContext += res;
    });
    
    return driveContext;
  } catch (error) {
    console.error("Error fetching drive knowledge:", error);
    return "";
  }
}

export async function analyzeClaimsDocument(
  fileData: string | { base64: string; mimeType: string; name: string }[], 
  mimeType: string, 
  mode: 'review' | 'discovery' | 'consolidate' | 'rebuttal' | 'shielding' = 'review', 
  onProgress?: (step: string) => void,
  useDrive = false,
  userId?: string,
  clientEvents?: string
): Promise<AnalysisResult> {
  const ai = new GoogleGenAI();

  let fullText = "";

  if (Array.isArray(fileData)) {
    let totalSize = 0;
    for (const file of fileData) {
      const base64 = file.base64.split(",")[1] || file.base64;
      totalSize += (base64.length * 3) / 4;
      if (totalSize > MAX_FILE_SIZE) {
        throw new Error("El tamaño total de los archivos excede el límite de 500MB.");
      }
      
      if (file.mimeType === 'application/pdf') {
        fullText += await extractTextFromPDF(file.base64.split(",")[1] || file.base64, file.name, onProgress);
      } else {
        try {
           const base64 = file.base64.split(",")[1] || file.base64;
           const binaryString = window.atob(base64);
           const bytes = new Uint8Array(binaryString.length);
           for (let i = 0; i < binaryString.length; i++) {
               bytes[i] = binaryString.charCodeAt(i);
           }
           const text = new TextDecoder().decode(bytes);
           fullText += `\n\n--- ${file.name} ---\n${text}\n`;
        } catch (e) {
           console.warn("Could not decode file", file.name);
        }
      }
    }
  } else {
    const base64Data = fileData.split(",")[1] || fileData;
    const size = (base64Data.length * 3) / 4;
    if (size > MAX_FILE_SIZE) {
      throw new Error("El archivo excede el límite de 500MB.");
    }
    
    if (mimeType === 'application/pdf') {
      fullText = await extractTextFromPDF(base64Data, "Documento Principal", onProgress);
    } else {
      try {
        const binaryString = window.atob(base64Data);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }
        fullText = new TextDecoder().decode(bytes);
      } catch(e) {
        if (onProgress) onProgress("Analizando documento...");
        return await runGeminiPromptWithTimeout(ai, `[Archivo adjunto no procesable como texto plano]`, mode, useDrive, FAST_MODEL, userId);
      }
    }
  }

  // Si Drive está conectado, buscar conocimiento técnico allí primero
  let driveKnowledge = "";
  if (useDrive) {
    driveKnowledge = await getDriveKnowledgeContext(fullText, onProgress, 'claims', userId);
    // Mandatory delay after Drive search to avoid immediate quota hit on first chunk
    if (onProgress) onProgress("Estabilizando conexión con la API...");
    await new Promise(resolve => setTimeout(resolve, 10000));
  }

  // Sliding Window Chunking with Overlap
  const chunks = [];
  const processedHashes = new Set<string>();
  
  let currentPos = 0;
  while (currentPos < fullText.length) {
    const endPos = Math.min(currentPos + CHUNK_SIZE, fullText.length);
    const chunk = fullText.substring(currentPos, endPos);
    
    // Simple hash for similarity check
    const hash = `${chunk.length}-${chunk.substring(0, 500).replace(/\s+/g, '')}`;
    
    if (!processedHashes.has(hash)) {
      processedHashes.add(hash);
      chunks.push(chunk);
    }
    
    if (endPos === fullText.length) break;
    currentPos += (CHUNK_SIZE - OVERLAP_SIZE);
  }

  if (chunks.length === 0) {
    throw new Error("No se pudo extraer texto del documento.");
  }

  if (chunks.length === 1) {
    if (onProgress) onProgress("Analizando documento de forma integral (Análisis profundo)...");
    let payload = driveKnowledge ? `CONTEXTO DE DRIVE:\n${driveKnowledge}\n\nDOCUMENTO A ANALIZAR:\n${chunks[0]}` : chunks[0];
    if (clientEvents) {
      payload = `EVENTOS IDENTIFICADOS POR EL CLIENTE (PARA COMPARACIÓN):\n${clientEvents}\n\n${payload}`;
    }
    return await runGeminiPromptWithTimeout(ai, payload, mode, useDrive, MAIN_MODEL, userId); // Use Pro for single chunk
  }

  // Multiple chunks
  const partialResults: AnalysisResult[] = [];
  let failedChunks = 0;
  
  // Process chunks sequentially to strictly respect rate limits on free tier
  // 1 chunk every 10s = 6 RPM (Safe for 15 RPM limit)
  const BATCH_SIZE = 1;
  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    if (onProgress) onProgress(`Analizando parte ${i + 1} de ${chunks.length}...`);
    
    const batchPromises = batch.map(async (chunk, indexInBatch) => {
      const chunkIndex = i + indexInBatch;
      try {
        console.log(`Iniciando análisis de bloque ${chunkIndex + 1}/${chunks.length}...`);
        let payload = driveKnowledge ? `CONTEXTO DE DRIVE:\n${driveKnowledge}\n\nDOCUMENTO A ANALIZAR (PARTE ${chunkIndex + 1}):\n${chunk}` : chunk;
        if (clientEvents) {
          payload = `EVENTOS IDENTIFICADOS POR EL CLIENTE (PARA COMPARACIÓN):\n${clientEvents}\n\n${payload}`;
        }
        const res = await runGeminiPromptWithTimeout(ai, payload, mode, useDrive, FAST_MODEL, userId);
        console.log(`Bloque ${chunkIndex + 1} completado exitosamente.`);
        return res;
      } catch (err: any) {
        console.error(`Error analyzing chunk ${chunkIndex + 1}:`, err);
        failedChunks++;
        if (err.message && err.message.includes("Se ha excedido la cuota")) {
          throw err;
        }
        return null;
      }
    });

    const batchResults = await Promise.all(batchPromises);
    batchResults.forEach(res => {
      if (res) partialResults.push(res);
    });

    // Delay between chunks to respect RPM (10s for stability)
    if (i + BATCH_SIZE < chunks.length) {
      const waitTime = 10000;
      if (onProgress) onProgress(`Esperando ${waitTime/1000}s para evitar límites de cuota...`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
  }

  if (partialResults.length === 0) {
      throw new Error("Falló el análisis de todas las partes del documento.");
  }

  if (partialResults.length === 1) {
      return partialResults[0];
  }

  // Consolidate programmatically to guarantee ZERO data loss
  if (onProgress) onProgress(`Consolidando ${partialResults.length} análisis parciales de forma segura...`);
  
  const allClaims: Claim[] = [];
  const uniqueClaimTitles = new Set<string>();
  
  // Helper function to calculate word overlap similarity
  const calculateSimilarity = (str1: string, str2: string) => {
    const words1 = new Set(str1.toLowerCase().split(/\s+/).filter(w => w.length > 3));
    const words2 = new Set(str2.toLowerCase().split(/\s+/).filter(w => w.length > 3));
    if (words1.size === 0 || words2.size === 0) return 0;
    const intersection = new Set([...words1].filter(x => words2.has(x)));
    const union = new Set([...words1, ...words2]);
    return intersection.size / union.size;
  };
  
  let totalRiskScore = 0;
  let totalClaimedValue = 0;
  let combinedSummary = "Análisis consolidado de múltiples partes del documento:\n\n";
  const allImprovementPlans: string[] = [];
  const allLessonsLearned: string[] = [];
  const combinedClientComparison: {
    matches: any[];
    missingInAI: any[];
    missingInClient: any[];
  } = {
    matches: [],
    missingInAI: [],
    missingInClient: []
  };

  // Sort results to maintain document order
  for (let i = 0; i < partialResults.length; i++) {
    const res = partialResults[i];
    
    // Merge claims with very high tolerance
    if (res.claims && Array.isArray(res.claims)) {
      for (const claim of res.claims) {
        const titleKey = claim.title.toLowerCase().trim().replace(/\s+/g, ' ');
        const dateKey = (claim.date || "").toLowerCase().trim();
        const fullKey = `${titleKey}|${dateKey}`;
        
        // Check for duplicates using exact match or high similarity
        let isDuplicate = false;
        if (uniqueClaimTitles.has(fullKey)) {
          isDuplicate = true;
        } else {
          for (const existingKey of uniqueClaimTitles) {
            const [existingTitle, existingDate] = existingKey.split('|');
            const similarity = calculateSimilarity(titleKey, existingTitle);
            
            // It's a duplicate if:
            // 1. Titles are VERY similar (> 50% overlap) regardless of date
            // 2. Titles are moderately similar (> 30% overlap) AND dates match
            // 3. One title is completely contained within the other
            if (
              similarity > 0.50 || 
              (similarity > 0.30 && dateKey === existingDate) ||
              (titleKey.includes(existingTitle) && existingTitle.length > 10) ||
              (existingTitle.includes(titleKey) && titleKey.length > 10)
            ) {
              isDuplicate = true;
              break;
            }
          }
        }
        
        if (!isDuplicate) {
          uniqueClaimTitles.add(fullKey);
          const uniqueId = Math.random().toString(36).substring(7);
          claim.id = `chunk${i}-${claim.id || uniqueId}`;
          allClaims.push(claim);
          
          // Sum the quantum correctly
          if (claim.estimatedValue && !isNaN(claim.estimatedValue)) {
            totalClaimedValue += Number(claim.estimatedValue);
          }
        }
      }
    }
    
    // Merge client comparison
    if (res.clientComparison) {
      if (res.clientComparison.matches) combinedClientComparison.matches.push(...res.clientComparison.matches);
      if (res.clientComparison.missingInAI) combinedClientComparison.missingInAI.push(...res.clientComparison.missingInAI);
      if (res.clientComparison.missingInClient) combinedClientComparison.missingInClient.push(...res.clientComparison.missingInClient);
    }
    
    // Merge other fields
    if (res.summary) combinedSummary += `--- Parte ${i + 1} ---\n${res.summary}\n\n`;
    totalRiskScore += res.overallRiskScore || 0;
    if (res.improvementPlan) allImprovementPlans.push(...res.improvementPlan);
    if (res.lessonsLearned) allLessonsLearned.push(...res.lessonsLearned);
  }

  // Deduplicate client comparison results
  const uniqueMatches = new Map();
  combinedClientComparison.matches.forEach(m => uniqueMatches.set(m.clientTitle, m));
  
  const uniqueMissingInAI = new Map();
  combinedClientComparison.missingInAI.forEach(m => uniqueMissingInAI.set(m.clientTitle, m));

  const uniqueMissingInClient = new Map();
  combinedClientComparison.missingInClient.forEach(m => uniqueMissingInClient.set(m.aiTitle, m));

  // Sum the quantum correctly from individual claims
  let sumOfIndividualClaims = 0;
  for (const claim of allClaims) {
    if (claim.estimatedValue && !isNaN(claim.estimatedValue)) {
      sumOfIndividualClaims += Number(claim.estimatedValue);
    }
  }

  // Determine the best totalClaimedValue
  // 1. If the AI provided a totalClaimedValue in any chunk that is significantly larger than the sum, it might be a global total mentioned in the text.
  let maxChunkTotal = 0;
  for (const res of partialResults) {
    if (res.totalClaimedValue && res.totalClaimedValue > maxChunkTotal) {
      maxChunkTotal = res.totalClaimedValue;
    }
  }

  // Use the max chunk total if it exists and is greater than the sum of individual claims (which might be incomplete or missing values)
  // Otherwise, use the sum of individual claims.
  totalClaimedValue = maxChunkTotal > sumOfIndividualClaims ? maxChunkTotal : sumOfIndividualClaims;

  if (failedChunks > 0) {
    combinedSummary = `⚠️ ADVERTENCIA: ${failedChunks} parte(s) del documento no pudieron ser analizadas debido a errores de formato o límites de la API. Los resultados pueden estar incompletos.\n\n` + combinedSummary;
  }

  const finalResult: AnalysisResult = {
    claims: allClaims,
    summary: combinedSummary.trim(),
    overallRiskScore: Math.round(totalRiskScore / partialResults.length) || 0,
    totalClaimedValue: totalClaimedValue,
    improvementPlan: [...new Set(allImprovementPlans)],
    lessonsLearned: [...new Set(allLessonsLearned)],
    clientComparison: {
      matches: Array.from(uniqueMatches.values()),
      missingInAI: Array.from(uniqueMissingInAI.values()),
      missingInClient: Array.from(uniqueMissingInClient.values())
    }
  };
  
  return finalResult;
}
