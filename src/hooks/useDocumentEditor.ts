import { useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DocVersion, SavedDoc, FeedbackItem } from '../types';
import { APA_STRICT_RULES, ZONA_GESTION_RULES, USER_STYLE_PROMPT, DOC_TYPES } from '../lib/academic-constants';
import { saveDocToFirestore } from '../services/firebase';
import { extractCommentsFromDocx } from '../utils/docx';

interface DocumentEditorState {
  user: any;
  activeDocId: string | null;
  activeVersions: DocVersion[];
  setActiveVersions: (versions: DocVersion[]) => void;
  activeVersionId: string | null;
  setActiveVersionId: (id: string | null) => void;
  generatedContent: string;
  setGeneratedContent: (content: string) => void;
  generatedTitle: string;
  setGeneratedTitle: (title: string) => void;
  observations: string;
  setObservations: (obs: string) => void;
  observationFiles: File[];
  setObservationFiles: (files: File[]) => void;
  currentRagContext: string;
  setCurrentRagContext: (context: string) => void;
  selectedModel: string;
  callGeminiWithRetry: (params: any) => Promise<any>;
  calculateOriginality: (generated: string, source: string) => number;
  setOriginalityScore: (score: number | null) => void;
  setIsGenerating: (is: boolean) => void;
  setGenerationStep: (step: number) => void;
  setError: (err: string | null) => void;
  savedDocs: SavedDoc[];
  setSavedDocs: (docs: SavedDoc[]) => void;
  globalFeedback: FeedbackItem[];
  setGlobalFeedback: (fb: FeedbackItem[]) => void;
  selectedText: string;
  setSelectedText: (text: string) => void;
  rewriteInstruction: string;
  setRewriteInstruction: (ins: string) => void;
  setIsRewriteModalOpen: (open: boolean) => void;
  setSelectionCoords: (coords: {x: number, y: number} | null) => void;
  docType: keyof typeof DOC_TYPES;
  customRequirements: string;
  frozenSummary: string;
  setFrozenSummary: (summary: string) => void;
  expandInstructions: string;
  setExpandInstructions: (ins: string) => void;
  getRagContext: (query: string) => Promise<string>;
}

export function useDocumentEditor(state: DocumentEditorState) {
  const [isRewriting, setIsRewriting] = useState(false);
  const [isExpanding, setIsExpanding] = useState(false);
  const [isGeneratingTable, setIsGeneratingTable] = useState(false);
  const [isFreezing, setIsFreezing] = useState(false);

  const applyObservations = async () => {
    const currentVersion = state.activeVersions.find(v => v.id === state.activeVersionId) || state.activeVersions[state.activeVersions.length - 1];
    if (!currentVersion || !currentVersion.content) return;
    
    if (!state.observations.trim() && state.observationFiles.length === 0) {
      state.setError("Por favor, ingresa observaciones o sube archivos con correcciones.");
      return;
    }

    state.setIsGenerating(true);
    state.setError(null);
    state.setGenerationStep(0);

    try {
      let extraObservations = "";
      if (state.observationFiles.length > 0) {
        for (const file of state.observationFiles) {
          const fileName = file.name.toLowerCase();
          if (fileName.endsWith('.docx')) {
            const comments = await extractCommentsFromDocx(file);
            if (comments) {
              extraObservations += `\n\n[REVISOR: ${file.name}]\n${comments}`;
            }
          } else if (fileName.endsWith('.txt') || file.type === 'text/plain') {
            const text = await file.text();
            extraObservations += `\n\n[REVISOR: ${file.name}]\n${text}`;
          }
        }
      }

      const finalObservations = `${state.observations}${extraObservations}`;

      const customReqPrompt = state.customRequirements 
        ? `\n>>> REQUISITOS ESPECÍFICOS DEL CLIENTE (MÁXIMA PRIORIDAD) <<<\nESTOS REQUISITOS SOBREESCRIBEN CUALQUIER OTRA REGLA (INCLUYENDO APA):\n${state.customRequirements}\n` 
        : '';

      const feedbackContext = state.globalFeedback.length > 0
        ? `\nREPOSITORIO DE APRENDIZAJE Y ESTILO (LECCIONES APRENDIDAS DE REVISIONES PASADAS):\n${state.globalFeedback.slice(-10).map(f => `- ${f.text}`).join('\n')}\n`
        : '';

      const prompt = `
        Actúa como un Editor Académico Senior y Experto en Humanización de IA.
        Tu tarea es aplicar una serie de OBSERVACIONES y CORRECCIONES a un documento académico existente.
        
        DOCUMENTO ORIGINAL (Versión Actual):
        TITULO: ${currentVersion.title}
        CONTENIDO:
        ${currentVersion.content}
        
        OBSERVACIONES A ATENDER (MÁXIMA PRIORIDAD):
        ${finalObservations}
        
        CONTEXTO DE INVESTIGACIÓN (RAG):
        ${state.currentRagContext.substring(0, 10000)}
        
        ${customReqPrompt}
        ${feedbackContext}
        ${USER_STYLE_PROMPT}
        ${APA_STRICT_RULES}
        ${ZONA_GESTION_RULES}
        
        REGLAS:
        1. TÍTULO: La PRIMERA línea DEBE ser "TITULO: " seguido del título. DEBES mantener el título original EXACTAMENTE igual ("${currentVersion.title}") a menos que una observación pida explícitamente cambiarlo.
        2. EDICIÓN QUIRÚRGICA: Solo modifica, expande o corrige las partes del texto directamente relacionadas con las observaciones. NO reescribas párrafos que ya están bien.
        3. PRESERVACIÓN DE IDENTIDAD: No elimines nombres propios, ubicaciones geográficas, siglas o términos técnicos específicos.
        4. MANTENER EXTENSIÓN: Es CRÍTICO que mantengas la misma extensión y nivel de detalle del documento original. NO resumas ni recortes secciones que no fueron observadas.
        5. SI UNA OBSERVACIÓN PIDE ACLARAR O REDACTAR MEJOR UN TÉRMINO, NO ELIMINES EL TÉRMINO. Al contrario, amplía la explicación.
        6. FORMATO, CITAS Y CERO ALUCINACIONES: Mantén las citas APA 7 y la estructura de subtítulos (##).
        7. OBLIGATORIO: Al final de todo el documento, añade EXACTAMENTE este separador en una línea sola:
        [REPORTE_ATENCION_OBSERVACIONES]
        Y debajo de ese separador, escribe una lista detallada donde para cada observación recibida, copies la observación original y justo debajo expliques CÓMO la atendiste.
      `;
      
      const response = await state.callGeminiWithRetry({
        model: state.selectedModel,
        contents: prompt,
        config: { temperature: 0.7, topP: 0.9 }
      });
      
      if (!response) throw new Error("No se recibió respuesta del modelo.");
      
      let fullText = response.text || '';
      let extractedTitle = currentVersion.title;
      let changeSummary = "";

      const titleMatch = fullText.match(/^TITULO:\s*(.*)/i);
      if (titleMatch) {
        extractedTitle = titleMatch[1].trim();
        fullText = fullText.replace(/^TITULO:\s*(.*)\n*/i, '').trim();
      }

      const summaryMatch = fullText.split(/\[REPORTE_ATENCION_OBSERVACIONES\]/i);
      if (summaryMatch.length > 1) {
        fullText = summaryMatch[0].trim();
        changeSummary = summaryMatch[1].trim();
      }

      const score = state.calculateOriginality(fullText, state.currentRagContext); 
      
      const newVersion: DocVersion = {
        id: Date.now().toString(),
        date: Date.now(),
        title: extractedTitle,
        content: fullText,
        originality: score,
        observationUsed: finalObservations,
        changeSummary: changeSummary
      };
      
      const updatedVersions = [...state.activeVersions, newVersion];
      state.setActiveVersions(updatedVersions);
      state.setActiveVersionId(newVersion.id);
      state.setGeneratedTitle(extractedTitle);
      state.setGeneratedContent(fullText);
      state.setOriginalityScore(score);
      
      if (changeSummary) {
        state.setObservations(""); 
        state.setObservationFiles([]);
      }

      if (finalObservations.trim()) {
        const newFeedback: FeedbackItem = {
          id: Date.now().toString(),
          text: finalObservations.trim(),
          date: Date.now(),
          source: extractedTitle
        };
        const updatedFeedback = [newFeedback, ...state.globalFeedback];
        state.setGlobalFeedback(updatedFeedback);
        if (state.user) {
          const fbPath = `users/${state.user.uid}/feedback/${newFeedback.id}`;
          const fbWithUid = { ...newFeedback, uid: state.user.uid };
          setDoc(doc(db, fbPath), fbWithUid).catch(e => handleFirestoreError(e, OperationType.WRITE, fbPath));
        }
      }

      const updatedDoc = state.savedDocs.find(doc => doc.id === state.activeDocId);
      if (updatedDoc) {
        const newDoc = { ...updatedDoc, updatedAt: Date.now(), versions: updatedVersions, ragContext: state.currentRagContext };
        const updatedDocs = state.savedDocs.map(doc => doc.id === state.activeDocId ? newDoc : doc);
        state.setSavedDocs(updatedDocs);
        saveDocToFirestore(newDoc);
      }
      
      state.setGenerationStep(4);
    } catch (err: any) {
      console.error(err);
      state.setError(err?.message || "Error al aplicar observaciones.");
    } finally {
      state.setIsGenerating(false);
    }
  };

  const handleRewrite = async () => {
    if (!state.selectedText || !state.rewriteInstruction || isRewriting) return;
    setIsRewriting(true);
    try {
      const prompt = `
        Actúa como un editor académico experto en ingeniería civil y gestión de proyectos.
        TEXTO ORIGINAL A REESCRIBIR:
        "${state.selectedText}"
        
        INSTRUCCIÓN DE EDICIÓN:
        "${state.rewriteInstruction}"
        
        REGLA ESTRICTA: Devuelve ÚNICAMENTE el texto reescrito. No incluyas comillas, ni explicaciones, ni introducciones. El texto debe encajar perfectamente donde estaba el original.
      `;
      
      const response = await state.callGeminiWithRetry({
        model: state.selectedModel,
        contents: prompt,
        config: { temperature: 0.4 }
      });
      
      let newText = response.text || '';
      newText = newText.trim();
      
      const currentVersion = state.activeVersions.find(v => v.id === state.activeVersionId);
      if (!currentVersion) return;
      
      const newContent = currentVersion.content.replace(state.selectedText, newText);
      
      const newVersion: DocVersion = {
        id: Date.now().toString(),
        date: Date.now(),
        title: state.generatedTitle,
        content: newContent,
        originality: currentVersion.originality,
        observationUsed: 'Reescritura parcial: ' + state.rewriteInstruction
      };
      
      const updatedVersions = [...state.activeVersions, newVersion];
      state.setActiveVersions(updatedVersions);
      state.setActiveVersionId(newVersion.id);
      
      if (state.activeDocId) {
        const updatedDoc = state.savedDocs.find(doc => doc.id === state.activeDocId);
        if (updatedDoc) {
          const newDoc = { ...updatedDoc, versions: updatedVersions, updatedAt: Date.now() };
          const updatedDocs = state.savedDocs.map(doc => doc.id === state.activeDocId ? newDoc : doc);
          state.setSavedDocs(updatedDocs);
          saveDocToFirestore(newDoc);
        }
      }
      
      state.setIsRewriteModalOpen(false);
      state.setSelectionCoords(null);
      state.setRewriteInstruction('');
      
    } catch (err) {
      console.error(err);
      state.setError("Error al reescribir la selección.");
    } finally {
      setIsRewriting(false);
    }
  };

  const handleGenerateTable = async () => {
    if (!state.selectedText || isGeneratingTable) return;
    setIsGeneratingTable(true);
    try {
      const prompt = `
        Actúa como un experto en gestión de proyectos (PMI).
        Convierte el siguiente texto en una tabla Markdown profesional, estructurada y analítica (ej. Matriz de Riesgos, Cuadro Comparativo, etc., según el contexto del texto).
        
        TEXTO ORIGINAL:
        "${state.selectedText}"
        
        REGLA ESTRICTA: Devuelve ÚNICAMENTE la tabla en formato Markdown. No incluyas texto antes ni después de la tabla.
      `;
      
      const response = await state.callGeminiWithRetry({
        model: state.selectedModel,
        contents: prompt,
        config: { temperature: 0.3 }
      });
      
      let newText = response.text || '';
      newText = newText.trim();
      
      const currentVersion = state.activeVersions.find(v => v.id === state.activeVersionId);
      if (!currentVersion) return;
      
      const newContent = currentVersion.content.replace(state.selectedText, newText);
      
      const newVersion: DocVersion = {
        id: Date.now().toString(),
        date: Date.now(),
        title: state.generatedTitle,
        content: newContent,
        originality: currentVersion.originality,
        observationUsed: 'Conversión a tabla (Estilo PMI)'
      };
      
      const updatedVersions = [...state.activeVersions, newVersion];
      state.setActiveVersions(updatedVersions);
      state.setActiveVersionId(newVersion.id);
      
      if (state.activeDocId) {
        const updatedDoc = state.savedDocs.find(doc => doc.id === state.activeDocId);
        if (updatedDoc) {
          const newDoc = { ...updatedDoc, versions: updatedVersions, updatedAt: Date.now() };
          const updatedDocs = state.savedDocs.map(doc => doc.id === state.activeDocId ? newDoc : doc);
          state.setSavedDocs(updatedDocs);
          saveDocToFirestore(newDoc);
        }
      }
      
      state.setSelectionCoords(null);
      state.setSelectedText('');
      
    } catch (err) {
      console.error(err);
      state.setError("Error al generar la tabla.");
    } finally {
      setIsGeneratingTable(false);
    }
  };

  const handleFreeze = async () => {
    if (!state.generatedContent || isFreezing) return;
    setIsFreezing(true);
    try {
      const prompt = `
        Actúa como un analista experto.
        A continuación se presenta un documento extenso. Tu tarea es crear un RESUMEN SEMÁNTICO PROFUNDO (aprox 500 palabras) que capture:
        1. La tesis principal y los argumentos clave desarrollados hasta ahora.
        2. Las conclusiones o puntos de cierre del último capítulo.
        3. El tono y estilo utilizado.
        
        Este resumen servirá como "memoria a largo plazo" para continuar escribiendo el documento más adelante sin perder el hilo conductor.
        
        DOCUMENTO:
        ${state.generatedContent}
      `;
      
      const response = await state.callGeminiWithRetry({
        model: state.selectedModel,
        contents: prompt,
        config: { temperature: 0.3 }
      });
      
      state.setFrozenSummary(response.text || '');
    } catch (err) {
      console.error(err);
      state.setError("Error al congelar el contexto.");
    } finally {
      setIsFreezing(false);
    }
  };

  const handleExpand = async () => {
    if (!state.expandInstructions.trim() || isExpanding) return;
    
    const currentVersion = state.activeVersions.find(v => v.id === state.activeVersionId);
    if (!currentVersion) return;

    setIsExpanding(true);
    state.setError(null);

    try {
      const contextQuery = state.expandInstructions || "Ampliar y detallar el documento";
      const context = await state.getRagContext(contextQuery);
      state.setCurrentRagContext(context);

      const customReqPrompt = state.customRequirements 
        ? `\n>>> REQUISITOS ESPECÍFICOS DEL CLIENTE (MÁXIMA PRIORIDAD) <<<\nESTOS REQUISITOS SOBREESCRIBEN CUALQUIER OTRA REGLA (INCLUYENDO APA):\n${state.customRequirements}\n` 
        : '';

      const feedbackContext = state.globalFeedback.length > 0
        ? `\nREPOSITORIO DE APRENDIZAJE Y ESTILO (LECCIONES APRENDIDAS DE REVISIONES PASADAS):\n${state.globalFeedback.slice(-10).map(f => `- ${f.text}`).join('\n')}\n`
        : '';

      const documentContext = state.frozenSummary 
        ? `RESUMEN DE CAPÍTULOS ANTERIORES (CONGELADOS):\n${state.frozenSummary}\n\nÚLTIMA PARTE DEL DOCUMENTO (Para continuidad exacta):\n${currentVersion.content.slice(-3000)}`
        : `DOCUMENTO ACTUAL (Hasta ahora):\n${currentVersion.content}`;

      const prompt = `
        Actúa como un Ingeniero Civil senior y Magíster en Gestión de Proyectos con 25 años de experiencia.
        Estás redactando un documento extenso paso a paso.
        
        TIPO DE DOCUMENTO: ${DOC_TYPES[state.docType].name}
        
        ${documentContext}
        
        INSTRUCCIONES PARA LA NUEVA SECCIÓN:
        "${state.expandInstructions}"
        
        ${context ? `BASE DE CONOCIMIENTO (RAG):\n${context.substring(0, 50000)}\n` : ''}
        ${customReqPrompt}
        ${feedbackContext}
        ${USER_STYLE_PROMPT}
        ${APA_STRICT_RULES}
        ${ZONA_GESTION_RULES}
        
        REGLAS GENERALES (ANTI-IA, ANTI-PLAGIO, NIVEL POSGRADO Y HUMANIZACIÓN EXTREMA):
        1. Genera ÚNICAMENTE el contenido nuevo que se añadirá al final del documento. NO repitas el contenido que ya está escrito.
        2. Mantén la coherencia, el hilo conductor y el tono del documento actual.
        3. Usa formato Markdown para subtítulos (##), listas, etc.
        4. NO incluyas el título principal del documento. Empieza directamente con el nuevo contenido o subtítulo.
        5. TONO Y NIVEL ACADÉMICO (POSGRADO): 
           - Escribe estrictamente en TERCERA PERSONA.
           - El nivel de análisis debe corresponder a una tesis de Maestría o nivel profesional senior.
        6. CAPA DE HUMANIZACIÓN EXTREMA (ANTI-IA - BYPASS TURNITIN): 
           - ALTA PERPLEJIDAD (PERPLEXITY).
           - ALTA RÁFAGA (BURSTINESS).
           - ASIMETRÍA NATURAL.
           - CONECTORES SOFISTICADOS.
        7. PARAFRASEO OBLIGATORIO Y CERO PLAGIO LITERAL.
        8. CITAS, REFERENCIAS Y CERO ALUCINACIONES: 
           - ESTRICTAMENTE PROHIBIDO INVENTAR REFERENCIAS BIBLIOGRÁFICAS.
           - SOLO puedes citar y referenciar los documentos explícitamente proporcionados en la BASE DE CONOCIMIENTO (RAG).
      `;

      const response = await state.callGeminiWithRetry({
        model: state.selectedModel,
        contents: prompt,
        config: {
          temperature: 0.4,
        }
      });

      let newContent = response.text || '';
      newContent = newContent.replace(/^```markdown\n/, '').replace(/\n```$/, '');

      const combinedContent = currentVersion.content + '\n\n' + newContent;

      const newVersion: DocVersion = {
        id: Date.now().toString(),
        date: Date.now(),
        title: state.generatedTitle,
        content: combinedContent,
        originality: null,
        observationUsed: 'Expansión: ' + state.expandInstructions
      };
      
      const updatedVersions = [...state.activeVersions, newVersion];
      state.setActiveVersions(updatedVersions);
      state.setActiveVersionId(newVersion.id);
      state.setExpandInstructions('');
      
      if (state.activeDocId) {
        const updatedDoc = state.savedDocs.find(doc => doc.id === state.activeDocId);
        if (updatedDoc) {
          const newDoc = { ...updatedDoc, versions: updatedVersions, updatedAt: Date.now() };
          const updatedDocs = state.savedDocs.map(doc => doc.id === state.activeDocId ? newDoc : doc);
          state.setSavedDocs(updatedDocs);
          saveDocToFirestore(newDoc);
        }
      }
      
      const score = state.calculateOriginality(combinedContent, state.currentRagContext);
      state.setOriginalityScore(score);
      // Update the version with the score
      const finalVersions = updatedVersions.map(v => v.id === newVersion.id ? { ...v, originality: score } : v);
      state.setActiveVersions(finalVersions);

    } catch (err: any) {
      console.error("Error expanding document:", err);
      state.setError(err.message || 'Error al expandir el documento. Inténtalo de nuevo.');
    } finally {
      setIsExpanding(false);
    }
  };

  return {
    isRewriting,
    setIsRewriting,
    isExpanding,
    setIsExpanding,
    isGeneratingTable,
    setIsGeneratingTable,
    isFreezing,
    setIsFreezing,
    applyObservations,
    handleRewrite,
    handleGenerateTable,
    handleFreeze,
    handleExpand
  };
}
