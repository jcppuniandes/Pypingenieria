import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { DocVersion, SavedDoc } from '../types';
import { DOC_TYPES, USER_STYLE_PROMPT, APA_STRICT_RULES, ZONA_GESTION_RULES } from '../lib/academic-constants';
import { calculateOriginality, callGeminiWithRetry } from '../services/ai';
import { saveDocToFirestore } from '../services/firebase';
import { ThinkingLevel } from '../lib/gemini-monitor';

interface ToolsState {
  generatedContent: string;
  setGeneratedContent: (c: string) => void;
  activeVersions: DocVersion[];
  setActiveVersions: (v: DocVersion[]) => void;
  activeVersionId: string | null;
  setActiveVersionId: (id: string | null) => void;
  displayTitle: string;
  activeDocId: string | null;
  savedDocs: SavedDoc[];
  setSavedDocs: (docs: SavedDoc[]) => void;
  currentRagContext: string;
  selectedModel: string;
  docType: keyof typeof DOC_TYPES;
  setOriginalityScore: (s: number | null) => void;
}

export function useDocumentTools(state: ToolsState) {
  const [isGeneratingGlossary, setIsGeneratingGlossary] = useState(false);
  const [isHumanizing, setIsHumanizing] = useState(false);

  const generateGlossary = async () => {
    if (!state.generatedContent || isGeneratingGlossary) return;
    setIsGeneratingGlossary(true);
    try {
      const prompt = `
        Actúa como un Ingeniero Civil senior. 
        Genera un GLOSARIO TÉCNICO de términos clave utilizados en el siguiente documento.
        
        DOCUMENTO:
        ${state.generatedContent.substring(0, 10000)}
        
        REGLAS:
        1. Devuelve una lista alfabética en formato Markdown.
        2. Cada término debe tener una definición técnica precisa de 1-2 líneas.
        3. No incluyas introducciones ni conclusiones.
      `;
      
      const response = await callGeminiWithRetry({
        model: state.selectedModel,
        contents: prompt,
        config: { temperature: 0.3 }
      });
      
      const glossary = response.text || '';
      const currentVersion = state.activeVersions.find(v => v.id === state.activeVersionId);
      if (!currentVersion) return;
      
      const newContent = currentVersion.content + "\n\n## Glosario de Términos\n\n" + glossary;
      
      const newVersion: DocVersion = {
        id: Date.now().toString(),
        date: Date.now(),
        title: state.displayTitle,
        content: newContent,
        originality: currentVersion.originality,
        observationUsed: 'Generación de Glosario'
      };
      
      const updatedVersions = [...state.activeVersions, newVersion];
      state.setActiveVersions(updatedVersions);
      state.setActiveVersionId(newVersion.id);
      state.setGeneratedContent(newContent);
      
      if (state.activeDocId) {
        const updatedDoc = state.savedDocs.find(doc => doc.id === state.activeDocId);
        if (updatedDoc) {
          const newDoc = { ...updatedDoc, versions: updatedVersions, updatedAt: Date.now() };
          const updatedDocs = state.savedDocs.map(doc => doc.id === state.activeDocId ? newDoc : doc);
          state.setSavedDocs(updatedDocs);
          saveDocToFirestore(newDoc);
        }
      }
      
    } catch (err) {
      console.error(err);
      toast.error("Error al generar el glosario.");
    } finally {
      setIsGeneratingGlossary(false);
    }
  };

  const generateTOC = async () => {
    if (!state.generatedContent) return;
    
    const headings = state.generatedContent.match(/^(#{1,3})\s+(.*)$/gm);
    if (!headings) {
      toast.error("No se encontraron encabezados para generar la tabla de contenido.");
      return;
    }
    
    let toc = "## Tabla de Contenido\n\n";
    headings.forEach(heading => {
      const level = heading.match(/^#+/)?.[0].length || 1;
      const title = heading.replace(/^#+\s+/, '');
      const indent = "  ".repeat(level - 1);
      toc += `${indent}- ${title}\n`;
    });
    
    const currentVersion = state.activeVersions.find(v => v.id === state.activeVersionId);
    if (!currentVersion) return;
    
    const newContent = toc + "\n\n" + currentVersion.content;
    
    const newVersion: DocVersion = {
      id: Date.now().toString(),
      date: Date.now(),
      title: state.displayTitle,
      content: newContent,
      originality: currentVersion.originality,
      observationUsed: 'Generación de Tabla de Contenido'
    };
    
    const updatedVersions = [...state.activeVersions, newVersion];
    state.setActiveVersions(updatedVersions);
    state.setActiveVersionId(newVersion.id);
    state.setGeneratedContent(newContent);
    
    if (state.activeDocId) {
      const updatedDoc = state.savedDocs.find(doc => doc.id === state.activeDocId);
      if (updatedDoc) {
        const newDoc = { ...updatedDoc, versions: updatedVersions, updatedAt: Date.now() };
        const updatedDocs = state.savedDocs.map(doc => doc.id === state.activeDocId ? newDoc : doc);
        state.setSavedDocs(updatedDocs);
        saveDocToFirestore(newDoc);
      }
    }
  };

  const runOriginalityScan = () => {
    if (!state.generatedContent) {
      toast.error("No hay contenido para escanear");
      return;
    }
    const score = calculateOriginality(state.generatedContent, state.currentRagContext);
    state.setOriginalityScore(score);
    const similarity = 100 - score;
    toast.success(`Escaneo completado: Índice Turnitin ${similarity}%`);
  };

  const humanizeContent = async () => {
    if (!state.generatedContent || isHumanizing) return;
    setIsHumanizing(true);
    try {
      const sections = state.generatedContent.split(/(?=^## )/m);
      let humanizedText = '';

      for (let i = 0; i < sections.length; i++) {
        const sectionText = sections[i].trim();
        if (!sectionText) continue;

        const prompt = `
          Actúa como un EDITOR SENIOR DE DOCTORADO EN INGENIERÍA CIVIL. 
          Tu tarea es realizar una auditoría técnica y académica profunda a la siguiente SECCIÓN de un documento para elevar su calidad a nivel de publicación JCR/Scopus.
          
          REGLAS DE REVISIÓN Y RIGOR TÉCNICO:
          1. MODELOS MATEMÁTICOS: Asegúrate de que las ecuaciones utilizadas correspondan ÚNICAMENTE a las proporcionadas en los documentos del cliente (RAG). Elimina cualquier integral o ecuación compleja que no esté en el material original.
          2. MANTENER EXTENSIÓN: Es CRÍTICO que mantengas la misma extensión y nivel de detalle del texto original. NO resumas ni recortes.
          3. ASPECTO Y FÓRMULAS LATEX: Formatea el texto para que parezca un documento LaTeX. OBLIGATORIO: Usa doble signo de dólar para ecuaciones en bloque y un solo signo de dólar para variables en línea.
          4. ELIMINAR MULETILLAS DE IA: Elimina frases robóticas como "En resumen", "Es importante destacar", "En conclusión", "En el tejido de la sociedad", etc. Sustitúyelas por transiciones académicas fluidas.
          
          SECCIÓN A PROCESAR:
          ${sectionText}

          CONTEXTO TÉCNICO DE REFERENCIA (RAG - TESIS DOCTORAL):
          ${state.currentRagContext.substring(0, 4000)}
          
          Devuelve ÚNICAMENTE la sección procesada en Markdown, asegurando que el tono sea puramente técnico e ingenieril. NO agregues introducciones ni conclusiones tuyas.
        `;
        
        const response = await callGeminiWithRetry({
          model: state.selectedModel,
          contents: prompt,
          config: { 
            temperature: 0.8,
            thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH }
          }
        });
        
        humanizedText += (response.text || sectionText) + '\n\n';
      }
      
      humanizedText = humanizedText.trim();
      
      const currentVersion = state.activeVersions.find(v => v.id === state.activeVersionId);
      if (!currentVersion) return;
      
      const newVersion: DocVersion = {
        id: Date.now().toString(),
        date: Date.now(),
        title: state.displayTitle,
        content: humanizedText,
        originality: currentVersion.originality,
        observationUsed: 'Humanización Profunda (Anti-IA)'
      };
      
      const updatedVersions = [...state.activeVersions, newVersion];
      state.setActiveVersions(updatedVersions);
      state.setActiveVersionId(newVersion.id);
      state.setGeneratedContent(humanizedText);
      
      const newScore = calculateOriginality(humanizedText, state.currentRagContext);
      state.setOriginalityScore(newScore);
      
      if (state.activeDocId) {
        const updatedDoc = state.savedDocs.find(doc => doc.id === state.activeDocId);
        if (updatedDoc) {
          const newDoc = { ...updatedDoc, versions: updatedVersions, updatedAt: Date.now() };
          const updatedDocs = state.savedDocs.map(doc => doc.id === state.activeDocId ? newDoc : doc);
          state.setSavedDocs(updatedDocs);
          saveDocToFirestore(newDoc);
        }
      }
      
    } catch (err) {
      console.error(err);
      toast.error("Error al humanizar el texto.");
    } finally {
      setIsHumanizing(false);
    }
  };

  return {
    isGeneratingGlossary,
    isHumanizing,
    generateGlossary,
    generateTOC,
    runOriginalityScan,
    humanizeContent
  };
}
