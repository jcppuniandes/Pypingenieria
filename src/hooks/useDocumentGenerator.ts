import { useRef } from 'react';
import { toast } from 'react-hot-toast';
import { DocBlueprint, DocSection, SavedDoc, DocVersion } from '../types';
import { DOC_TYPES, PAGE_SIZES, ACADEMIC_RULES, APA_STRICT_RULES, ZONA_GESTION_RULES, USER_STYLE_PROMPT } from '../lib/academic-constants';
import { extractTextFromPDF } from '../services/pdf';
import JSZip from 'jszip';
import { saveDocToFirestore } from '../services/firebase';
import { calculateOriginality, callGeminiWithRetry as callGeminiWithRetryService } from '../services/ai';

interface GeneratorState {
  topic: string;
  docType: keyof typeof DOC_TYPES;
  academicLevel: string;
  wordCount: string;
  pageCount: string;
  customRequirements: string;
  blueprint: DocBlueprint | null;
  setBlueprint: (b: DocBlueprint | null) => void;
  generatedContent: string;
  setGeneratedContent: (c: string) => void;
  generationStep: number;
  setGenerationStep: (s: number) => void;
  setIsGenerating: (g: boolean) => void;
  setIsPaused: (p: boolean) => void;
  setError: (e: string | null) => void;
  selectedModel: 'gemini-3.1-pro-preview' | 'gemini-3-flash-preview';
  setSelectedModel: (m: 'gemini-3.1-pro-preview' | 'gemini-3-flash-preview') => void;
  currentRagContext: string;
  setCurrentRagContext: (c: string) => void;
  frozenSummary: string;
  setFrozenSummary: (s: string) => void;
  activeDocId: string | null;
  setActiveDocId: (id: string | null) => void;
  savedDocs: SavedDoc[];
  setSavedDocs: (docs: SavedDoc[]) => void;
  activeVersions: DocVersion[];
  setActiveVersions: (v: DocVersion[]) => void;
  activeVersionId: string | null;
  setActiveVersionId: (id: string | null) => void;
  generatedTitle: string;
  setGeneratedTitle: (t: string) => void;
  customTitle: string;
  driveFiles: {name: string, content: string}[];
  files: File[];
  abortControllerRef: React.MutableRefObject<AbortController | null>;
  setOriginalityScore: (score: number | null) => void;
  setQualityReport: (report: any | null) => void;
}

export function useDocumentGenerator(state: GeneratorState) {
  const callGeminiWithRetry = (params: any) => 
    callGeminiWithRetryService(params, state.abortControllerRef.current?.signal);

  const getRagContext = async (query?: string, onProgress?: (msg: string) => void) => {
    let fullContext = "";
    
    for (const dFile of state.driveFiles) {
      fullContext += `\n\n--- Documento (Drive): ${dFile.name} ---\n${dFile.content}\n`;
    }

    if (state.files.length > 0) {
      for (const file of state.files) {
        try {
          if (file.type === 'application/pdf') {
            const reader = new FileReader();
            const base64Promise = new Promise<string>((resolve, reject) => {
              reader.onload = () => {
                const base64 = (reader.result as string).split(',')[1];
                resolve(base64);
              };
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
            const base64Data = await base64Promise;
            const text = await extractTextFromPDF(base64Data, file.name);
            fullContext += `\n\n--- Documento: ${file.name} ---\n${text}\n`;
          } else if (file.type === 'text/plain' || file.name.endsWith('.txt')) {
            const text = await file.text();
            fullContext += `\n\n--- Documento: ${file.name} ---\n${text}\n`;
          } else if (file.name.endsWith('.docx') || file.name.endsWith('.doc')) {
             const arrayBuffer = await file.arrayBuffer();
             const zip = await JSZip.loadAsync(arrayBuffer);
             const docXml = await zip.file("word/document.xml")?.async("string");
             if (docXml) {
               const text = docXml.replace(/<[^>]+>/g, ' ');
               fullContext += `\n\n--- Documento: ${file.name} ---\n${text}\n`;
             }
          } else {
            console.warn(`Formato no soportado para extracción de texto: ${file.name}`);
          }
        } catch (fileErr) {
          console.error(`Error procesando archivo ${file.name}:`, fileErr);
        }
      }
    }

    if (query && fullContext.length > 50000) {
      if (onProgress) onProgress("Optimizando contexto con IA...");
      try {
        const ai = new GoogleGenAI();
        const response = await ai.models.generateContent({
          model: 'gemini-3-flash-preview',
          contents: `Extrae la información más relevante de los siguientes documentos para responder a esta consulta o tema: "${query}".\n\nDOCUMENTOS:\n${fullContext.substring(0, 150000)}`,
          config: { temperature: 0.1 }
        });
        return response.text || fullContext.substring(0, 50000);
      } catch (e) {
        console.warn("Error optimizing context, using raw text", e);
        return fullContext.substring(0, 50000);
      }
    }

    return fullContext.substring(0, 50000);
  };

  const saveProgressToFirestore = (content: string, currentBlueprint: DocBlueprint, isFinal = false, docId: string | null = null, currentDocs: SavedDoc[] = []) => {
    const displayTitle = state.generatedTitle || state.customTitle || state.topic || 'Marco Teórico';
    const newVersion: DocVersion = {
      id: Date.now().toString(),
      date: Date.now(),
      title: displayTitle,
      content: content,
      originality: null,
    };

    let newDocId = docId;
    let newDocs = [...currentDocs];

    if (newDocId) {
      const existingDoc = newDocs.find(d => d.id === newDocId);
      if (existingDoc) {
        const updatedDoc = {
          ...existingDoc,
          versions: [...existingDoc.versions, newVersion],
          updatedAt: Date.now()
        };
        newDocs = newDocs.map(d => d.id === newDocId ? updatedDoc : d);
        saveDocToFirestore(updatedDoc);
      }
    } else {
      newDocId = Date.now().toString();
      const newDoc: SavedDoc = {
        id: newDocId,
        topic: state.topic,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        versions: [newVersion]
      };
      newDocs = [newDoc, ...newDocs];
      saveDocToFirestore(newDoc);
    }

    state.setSavedDocs(newDocs);
    state.setActiveDocId(newDocId);
    
    const activeDoc = newDocs.find(d => d.id === newDocId);
    if (activeDoc) {
      state.setActiveVersions(activeDoc.versions);
      state.setActiveVersionId(newVersion.id);
    }

    return { newDocId, newDocs };
  };

  const generateBlueprint = async (topic: string, ragContext: string): Promise<DocBlueprint> => {
    const targetWords = state.wordCount ? parseInt(state.wordCount) : (state.pageCount ? parseInt(state.pageCount) * 350 : 2500);
    const numSections = state.pageCount ? Math.max(5, Math.ceil(parseInt(state.pageCount) * 1.0)) : 7;

    const customReqPrompt = state.customRequirements 
      ? `\n>>> REQUISITOS ESPECÍFICOS DEL CLIENTE (MÁXIMA PRIORIDAD) <<<\nESTOS REQUISITOS SOBREESCRIBEN CUALQUIER OTRA REGLA:\n${state.customRequirements}\n` 
      : '';

    const structureRule = state.docType === 'ARTICULO_CIENTIFICO' 
      ? `1. ESTRUCTURA IMRyD OBLIGATORIA: El documento DEBE incluir obligatoriamente: "Introducción", "Metodología", "Resultados", "Discusión", "Conclusiones" y "Referencias Bibliográficas". NO agregues "Marco Teórico" ni "Resumen". PARA ALCANZAR LA LONGITUD, DEBES subdividir "Metodología" y "Resultados" en múltiples subsecciones (ej. "Metodología: Diseño", "Metodología: Análisis", "Resultados: Fase 1", etc.).`
      : `1. ESTRUCTURA: Debe incluir obligatoriamente: "Introducción", "Marco Teórico/Estado del Arte", "Análisis Crítico/Desarrollo", "Conclusiones" y "Referencias Bibliográficas". NO DUPLIQUES SECCIONES NI CONTENIDOS. PARA ALCANZAR LA LONGITUD, subdivide el Desarrollo en múltiples subsecciones.`;

    const prompt = `
      Actúa como Arquitecto de Sistemas LLM y Gestor de Proyectos Senior.
      Tu tarea es crear un BLUEPRINT (Estructura Maestra) para un documento académico/profesional de ALTA CALIDAD.
      
      TEMA: "${topic}"
      TIPO DE DOCUMENTO: ${DOC_TYPES[state.docType].name}
      NIVEL ACADÉMICO: ${state.academicLevel}
      OBJETIVO: ${DOC_TYPES[state.docType].prompt}
      PÁGINAS OBJETIVO: ${state.pageCount || 'N/A'} (Aprox. 350 palabras por página)
      PALABRAS OBJETIVO TOTALES: ${targetWords}
      
      CONTEXTO RAG (RESUMEN):
      ${ragContext.substring(0, 10000)}

      ${customReqPrompt}
      
      REGLAS DEL BLUEPRINT (MANDATORIAS):
      ${structureRule}
      2. FUNDAMENTACIÓN TEÓRICA / DATOS EMPÍRICOS: Debe basarse estrictamente en los documentos PDF (RAG) proporcionados.
      3. RIGOR TÉCNICO: El blueprint debe contemplar secciones para la formulación matemática o teórica pertinente y el análisis de datos empíricos del caso de estudio.
      4. SECCIONES: Divide el documento en secciones lógicas (mínimo ${Math.max(6, Math.floor(numSections * 0.8))}, máximo ${numSections + 3}). DEBES crear suficientes secciones para que el promedio de palabras por sección sea realista (aprox. 400-600 palabras por sección).
      5. LONGITUD DE SECCIONES: Asigna un "minWords" a cada sección de manera que la suma total sea EXACTAMENTE IGUAL a ${targetWords} palabras. Ninguna sección debe superar las 700 palabras para evitar cortes abruptos por límites de tokens.
      6. BIBLIOGRAFÍA: La ÚLTIMA sección debe llamarse EXACTAMENTE "Referencias Bibliográficas" y tener un minWords de 300.
      7. CONCLUSIÓN: La PENÚLTIMA sección debe llamarse "Conclusiones" y tener al menos el 10% del total de palabras.
      8. CITAS: Cada sección de desarrollo debe requerir al menos 3 fuentes bibliográficas distintas del contexto RAG.
      9. ESTILO: Define un estilo "Doctorado en Ingeniería, Técnico, Matemático y Crítico".
      
      RESPONDE ÚNICAMENTE EN FORMATO JSON:
      {
        "id": "string",
        "title": "string",
        "totalTargetWords": number,
        "style": "string",
        "ragSummary": "string",
        "sections": [
          {
            "id": "string",
            "title": "string",
            "minWords": number,
            "contextRefs": ["string"],
            "status": "pending"
          }
        ]
      }
    `;

    const response = await callGeminiWithRetry({
      model: state.selectedModel,
      contents: prompt,
      config: { responseMimeType: 'application/json' }
    });

    if (!response || !response.text) throw new Error("Error al generar el blueprint.");
    return JSON.parse(response.text);
  };

  const generateSection = async (section: DocSection, blueprint: DocBlueprint, ragContext: string, previousContent: string = ''): Promise<string> => {
    const customReqPrompt = state.customRequirements 
      ? `\n>>> REQUISITOS ESPECÍFICOS DEL CLIENTE (MÁXIMA PRIORIDAD) <<<\nESTOS REQUISITOS SOBREESCRIBEN CUALQUIER OTRA REGLA:\n${state.customRequirements}\n` 
      : '';

    const prompt = `
      Actúa como un Académico de Nivel ${state.academicLevel} experto en el tema.
      Tu tarea es redactar ÚNICAMENTE la sección "${section.title}" del documento "${blueprint.title}".
      
      ESTILO REQUERIDO: ${blueprint.style}
      PALABRAS MÍNIMAS PARA ESTA SECCIÓN: ${section.minWords}
      
      ${customReqPrompt}
      
      CONTEXTO RAG (Fuentes a citar):
      ${ragContext.substring(0, 20000)}
      
      CONTEXTO DEL DOCUMENTO (Secciones anteriores para mantener coherencia):
      ${previousContent.substring(previousContent.length - 10000)}
      
      REGLAS ESTRICTAS PARA ESTA SECCIÓN:
      1. NO incluyas el título de la sección (yo lo agregaré).
      2. NO escribas una introducción general si esta no es la sección de introducción. Ve directo al grano.
      3. CITA LAS FUENTES: Usa formato APA 7ma edición (Autor, Año) basándote en el CONTEXTO RAG.
      4. PROFUNDIDAD: Desarrolla argumentos complejos, usa terminología técnica precisa.
      5. LONGITUD: Debes escribir AL MENOS ${section.minWords} palabras. Expande las ideas con ejemplos, análisis crítico y comparaciones teóricas.
      6. FORMATO: Usa Markdown (párrafos, listas, negritas para conceptos clave).
      ${section.title.toLowerCase().includes('bibliograf') ? '7. FORMATO BIBLIOGRAFÍA: Lista las referencias en formato APA estricto, orden alfabético, sangría francesa.' : ''}
    `;

    const response = await callGeminiWithRetry({
      model: state.selectedModel,
      contents: prompt,
      config: { temperature: 0.4 }
    });

    return response.text || '';
  };

  const runQualityAudit = async (content: string, ragContext: string): Promise<any> => {
    const prompt = `
      Actúa como un Auditor de Calidad Académica de una revista de alto impacto (Q1). Evalúa el siguiente documento con un criterio extremadamente riguroso.
      
      DOCUMENTO A EVALUAR (LONGITUD TOTAL: ${content.split(' ').length} palabras):
      ${content}
      
      CONTEXTO ORIGINAL (RAG):
      ${ragContext.substring(0, 5000)}
      
      RUBRICA DE EVALUACIÓN (0-100):
      - CUMPLIMIENTO DE REQUISITOS (30%): ¿Cumple con la extensión solicitada? ¿Sigue la estructura académica adecuada (ej. IMRyD)? ¿Usa los documentos RAG?
      - ASPECTO LATEX (10%): ¿El documento tiene un formato profesional tipo LaTeX (secciones numeradas, ecuaciones correctas)?
      - ORIGINALIDAD (20%): ¿Evita lenguaje poético/IA y muletillas repetitivas?
      - RIGOR TÉCNICO (20%): ¿Usa unidades correctas? ¿Los modelos matemáticos y teóricos son precisos y fieles al RAG?
      - BIBLIOGRAFÍA (20%): ¿Hay referencias "fantasma"? ¿Están correctamente citados los autores?
      
      NIVELES DE RIESGO DE RECHAZO:
      - BAJO: Score > 90. Excelente calidad, estilo humano, citas perfectas.
      - MEDIO: Score 75-89. Calidad aceptable pero con rastros de IA o falta de profundidad.
      - ALTO: Score < 75. Plagio detectado, estilo robótico o errores graves de APA.

      RESPONDE ÚNICAMENTE EN FORMATO JSON:
      {
        "score": number,
        "riskLevel": "low" | "medium" | "high",
        "apaDensity": "string (ej: 1 cita cada 150 palabras)",
        "originalityScore": number,
        "forbiddenTermsFound": ["lista de términos robóticos o prohibidos"],
        "structuralCoherence": "string (evaluación breve)",
        "improvementSuggestions": ["sugerencia 1", "sugerencia 2"],
        "requirementsValidation": {
          "lengthCheck": "string (evaluación de las 10 páginas)",
          "structureCheck": "string (evaluación de la estructura IMRyD)",
          "latexCheck": "string (evaluación del aspecto LaTeX)",
          "ragUsage": "string (evaluación del uso de documentos RAG)",
          "initialRequirementsStatus": "passed" | "failed" | "partial"
        }
      }
    `;

    const response = await callGeminiWithRetry({
      model: state.selectedModel,
      contents: prompt,
      config: { responseMimeType: 'application/json' }
    });

    if (!response || !response.text) throw new Error("Error al auditar el documento.");
    return JSON.parse(response.text);
  };

  const generateOnlyBlueprint = async () => {
    if (!state.topic) {
      state.setError("Por favor, ingresa el tema de investigación.");
      return;
    }
    state.setError(null);
    state.setIsGenerating(true);
    state.abortControllerRef.current = new AbortController();

    try {
      state.setGenerationStep(0);
      const ragContext = await getRagContext(state.topic);
      state.setCurrentRagContext(ragContext);

      state.setGenerationStep(1);
      const newBlueprint = await generateBlueprint(state.topic, ragContext);
      newBlueprint.sections = newBlueprint.sections.filter((section, index, self) =>
        index === self.findIndex((t) => t.title === section.title)
      );
      state.setBlueprint(newBlueprint);
      state.setGeneratedTitle(newBlueprint.title);
      
      toast.success("Estructura generada con éxito. Puedes editarla antes de generar el contenido.");
    } catch (err: any) {
      console.error(err);
      state.setError(err.message || "Error al generar la estructura.");
    } finally {
      state.setIsGenerating(false);
    }
  };

  const generateSingleSection = async (sectionId: string) => {
    if (!state.blueprint || !state.currentRagContext) return;
    
    state.setIsGenerating(true);
    state.abortControllerRef.current = new AbortController();
    
    try {
      const sectionIndex = state.blueprint.sections.findIndex(s => s.id === sectionId);
      if (sectionIndex === -1) return;
      
      const section = state.blueprint.sections[sectionIndex];
      const previousContent = state.generatedContent; // Simplification
      
      const newSections = [...state.blueprint.sections];
      newSections[sectionIndex] = { ...section, status: 'drafting' };
      state.setBlueprint({ ...state.blueprint, sections: newSections });
      
      const sectionContent = await generateSection(section, state.blueprint, state.currentRagContext, previousContent);
      
      newSections[sectionIndex] = { ...section, status: 'completed', content: sectionContent };
      state.setBlueprint({ ...state.blueprint, sections: newSections });
      
      // Rebuild full content
      let newFullContent = '';
      newSections.forEach(s => {
        if (s.status === 'completed' && s.content) {
          newFullContent += `## ${s.title}\n\n${s.content}\n\n`;
        }
      });
      
      state.setGeneratedContent(newFullContent);
      saveProgressToFirestore(newFullContent, { ...state.blueprint, sections: newSections }, false, state.activeDocId, state.savedDocs);
      
      toast.success(`Sección "${section.title}" generada.`);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Error al generar la sección.");
    } finally {
      state.setIsGenerating(false);
    }
  };

  const startOrResumeGeneration = async () => {
    if (!state.topic) {
      state.setError("Por favor, ingresa el tema de investigación.");
      return;
    }
    state.setError(null);
    state.setIsGenerating(true);
    state.setIsPaused(false);
    
    state.abortControllerRef.current = new AbortController();

    try {
      let currentBlueprint = state.blueprint;
      let currentFullContent = state.generatedContent || '';
      let currentRagContextLocal = state.currentRagContext;
      let currentSummary = state.frozenSummary || '';
      
      let currentDocIdLocal = state.activeDocId;
      let currentDocsLocal = state.savedDocs;

      if (!currentBlueprint) {
        state.setGenerationStep(0);
        currentRagContextLocal = await getRagContext(state.topic);
        state.setCurrentRagContext(currentRagContextLocal);

        state.setGenerationStep(1);
        currentBlueprint = await generateBlueprint(state.topic, currentRagContextLocal);
        currentBlueprint.sections = currentBlueprint.sections.filter((section, index, self) =>
          index === self.findIndex((t) => t.title === section.title)
        );
        state.setBlueprint(currentBlueprint);
        state.setGeneratedTitle(currentBlueprint.title);
        
        const saveResult = saveProgressToFirestore(currentFullContent, currentBlueprint, false, currentDocIdLocal, currentDocsLocal);
        currentDocIdLocal = saveResult.newDocId;
        currentDocsLocal = saveResult.newDocs;
      }

      state.setGenerationStep(2);
      let currentSections = [...currentBlueprint.sections];

      for (let i = 0; i < currentSections.length; i++) {
        if (currentSections[i].status === 'completed') continue;

        currentSections[i].status = 'drafting';
        state.setBlueprint({ ...currentBlueprint, sections: currentSections });

        try {
          let contextToPass = currentFullContent;
          if (currentFullContent.length > 15000) {
             contextToPass = `RESUMEN DE SECCIONES ANTERIORES:\n${currentSummary}\n\nÚLTIMA SECCIÓN:\n${currentSections[i-1]?.content || ''}`;
          }

          const sectionContent = await generateSection(currentSections[i], currentBlueprint, currentRagContextLocal, contextToPass);
          
          currentFullContent += `## ${currentSections[i].title}\n\n${sectionContent}\n\n`;
          
          if (currentFullContent.length > 15000) {
             const summaryPrompt = `Resume en 1 párrafo los hallazgos clave de esta sección para mantener contexto:\n${sectionContent}`;
             const summaryResponse = await callGeminiWithRetry({ model: state.selectedModel, contents: summaryPrompt, config: { temperature: 0.3 }});
             currentSummary += `\n- ${currentSections[i].title}: ${summaryResponse.text}`;
             state.setFrozenSummary(currentSummary);
          }

          currentSections[i].status = 'completed';
          currentSections[i].content = sectionContent;
          state.setBlueprint({ ...currentBlueprint, sections: currentSections });
          state.setGeneratedContent(currentFullContent);

          const saveResult = saveProgressToFirestore(currentFullContent, currentBlueprint, false, currentDocIdLocal, currentDocsLocal);
          currentDocIdLocal = saveResult.newDocId;
          currentDocsLocal = saveResult.newDocs;

        } catch (err: any) {
          currentSections[i].status = 'pending';
          state.setBlueprint({ ...currentBlueprint, sections: currentSections });
          throw err;
        }
      }

      state.setGenerationStep(3);
      const audit = await runQualityAudit(currentFullContent, currentRagContextLocal);
      state.setQualityReport(audit);

      const score = calculateOriginality(currentFullContent, currentRagContextLocal);
      state.setOriginalityScore(score);
      
      saveProgressToFirestore(currentFullContent, currentBlueprint, true, currentDocIdLocal, currentDocsLocal);
      state.setGenerationStep(4);
    } catch (err: any) {
      if (err.message === "Generación cancelada por el usuario.") {
        console.log("Generación pausada.");
      } else {
        console.error(err);
        state.setError(err.message || "Ocurrió un error durante la generación.");
      }
    } finally {
      state.setIsGenerating(false);
    }
  };

  const pauseGeneration = () => {
    if (state.abortControllerRef.current) {
      state.abortControllerRef.current.abort();
      state.setIsPaused(true);
      state.setIsGenerating(false);
    }
  };

  return {
    generateOnlyBlueprint,
    generateSingleSection,
    startOrResumeGeneration,
    pauseGeneration,
    callGeminiWithRetry,
    runQualityAudit,
    getRagContext
  };
}
