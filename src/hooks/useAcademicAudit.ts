import { useState } from 'react';

interface AcademicAuditState {
  activeVersions: any[];
  activeVersionId: string | null;
  selectedModel: string;
  callGeminiWithRetry: (params: any) => Promise<any>;
  currentRagContext: string;
  setIsJuryModalOpen: (open: boolean) => void;
  setIsCitationModalOpen: (open: boolean) => void;
  setIsRiskModalOpen: (open: boolean) => void;
}

export function useAcademicAudit(state: AcademicAuditState) {
  const [juryFeedback, setJuryFeedback] = useState('');
  const [isJuryLoading, setIsJuryLoading] = useState(false);
  const [citationReport, setCitationReport] = useState('');
  const [isCitationLoading, setIsCitationLoading] = useState(false);
  const [riskReport, setRiskReport] = useState('');
  const [isRiskLoading, setIsRiskLoading] = useState(false);

  const handleJuryAudit = async () => {
    const currentVersion = state.activeVersions.find(v => v.id === state.activeVersionId);
    if (!currentVersion || !currentVersion.content) return;
    
    state.setIsJuryModalOpen(true);
    setIsJuryLoading(true);
    setJuryFeedback('');
    
    try {
      const prompt = `
        Actúa como un Revisor de Revista Indexada (JCR/Scopus) y Sínodo de Doctorado.
        Tu objetivo es realizar una crítica técnica implacable al documento.
        
        CRITERIOS DE EVALUACIÓN (DOCTORADO):
        1. ALUCINACIONES: ¿Hay autores o años inventados (ej. citas de 2025, 2027)? ¿Las fuentes existen en el RAG?
        2. RIGOR TÉCNICO: ¿Usa metáforas líricas (ej. "sistema herido") en lugar de datos de ingeniería? ¿Faltan ecuaciones para conceptos como Entropía?
        3. DATOS REALES: ¿Usa porcentajes genéricos o datos específicos extraídos del RAG?
        4. APARATO CRÍTICO: ¿Las referencias están completas o son "fantasmas"?
        
        DOCUMENTO A EVALUAR:
        ${currentVersion.content}
        
        FORMATO DE RESPUESTA:
        Genera un reporte estructurado con:
        1. 🔴 CRÍTICAS MAYORES (Fallas lógicas, ALUCINACIONES, falta de rigor matemático).
        2. 🟡 OBSERVACIONES DE FORMA (Lenguaje poético, relleno bibliográfico, citas incompletas).
        3. 🟢 PUNTOS FUERTES (Contribución real al conocimiento).
        Sé directo, implacable y técnico.
      `;
      
      const response = await state.callGeminiWithRetry({
        model: state.selectedModel,
        contents: prompt,
        config: { temperature: 0.4 }
      });
      
      setJuryFeedback(response.text || 'No se pudo generar el reporte del jurado.');
    } catch (err) {
      console.error(err);
      setJuryFeedback('Error al ejecutar la auditoría del jurado.');
    } finally {
      setIsJuryLoading(false);
    }
  };

  const handleCitationAudit = async () => {
    const currentVersion = state.activeVersions.find(v => v.id === state.activeVersionId);
    if (!currentVersion || !currentVersion.content) return;
    
    state.setIsCitationModalOpen(true);
    setIsCitationLoading(true);
    setCitationReport('');
    
    try {
      const prompt = `
        Actúa como un Auditor Bibliográfico de nivel Doctoral.
        Tu tarea es verificar la integridad de las citas y referencias del siguiente documento, comparándolas con el contexto RAG proporcionado.
        
        CONTEXTO RAG (ÚNICA FUENTE DE VERDAD PARA REFERENCIAS):
        ${state.currentRagContext.substring(0, 20000)}
        
        DOCUMENTO A AUDITAR:
        ${currentVersion.content}
        
        FORMATO DE RESPUESTA:
        Genera un reporte de auditoría de citas identificando:
        1. ⚠️ CITAS HUÉRFANAS: Autores citados en el texto que NO aparecen en la bibliografía.
        2. 👻 REFERENCIAS FANTASMAS: Autores en la bibliografía que NUNCA fueron citados en el texto.
        3. ❌ ERRORES DE FORMATO APA 7: Errores comunes o referencias incompletas (ej. falta revista o editorial).
        4. 🔍 ALUCINACIONES CRÍTICAS: Identifica autores, años (ej. 2025, 2027) o títulos que NO existen en el contexto RAG y parecen inventados.
        
        Si detectas alucinaciones, sé implacable. Si todo está perfecto, indícalo claramente.
      `;
      
      const response = await state.callGeminiWithRetry({
        model: state.selectedModel,
        contents: prompt,
        config: { temperature: 0.2 }
      });
      
      setCitationReport(response.text || 'No se pudo generar el reporte de citas.');
    } catch (err) {
      console.error(err);
      setCitationReport('Error al ejecutar la auditoría de citas.');
    } finally {
      setIsCitationLoading(false);
    }
  };

  const handleRiskAudit = async () => {
    const currentVersion = state.activeVersions.find(v => v.id === state.activeVersionId);
    if (!currentVersion || !currentVersion.content) return;
    
    state.setIsRiskModalOpen(true);
    setIsRiskLoading(true);
    setRiskReport('');
    
    try {
      const prompt = `
        Actúa como un Analista de Riesgos Académicos y Éticos.
        Tu tarea es identificar vulnerabilidades en el documento que podrían llevar a un rechazo por parte de un comité de ética o revisores de pares.
        
        DOCUMENTO A EVALUAR:
        ${currentVersion.content}
        
        CRITERIOS DE RIESGO:
        1. SESGO DE IA: ¿El lenguaje es excesivamente formal, repetitivo o usa muletillas típicas de LLM?
        2. PLAGIO POTENCIAL: ¿Hay párrafos que parecen copiados literalmente sin parafraseo real?
        3. FALTA DE EVIDENCIA: ¿Se hacen afirmaciones audaces sin respaldo de datos o citas?
        4. COHERENCIA: ¿Hay contradicciones entre secciones?
        
        FORMATO DE RESPUESTA:
        Genera un semáforo de riesgo (Bajo, Medio, Alto) y detalla los hallazgos críticos.
      `;
      
      const response = await state.callGeminiWithRetry({
        model: state.selectedModel,
        contents: prompt,
        config: { temperature: 0.3 }
      });
      
      setRiskReport(response.text || 'No se pudo generar el reporte de riesgos.');
    } catch (err) {
      console.error(err);
      setRiskReport('Error al ejecutar la auditoría de riesgos.');
    } finally {
      setIsRiskLoading(false);
    }
  };

  return {
    juryFeedback,
    isJuryLoading,
    handleJuryAudit,
    citationReport,
    isCitationLoading,
    handleCitationAudit,
    riskReport,
    isRiskLoading,
    handleRiskAudit
  };
}
