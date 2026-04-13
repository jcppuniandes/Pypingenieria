import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import katex from 'katex';
import { jsPDF } from 'jspdf';
import { toast } from 'sonner';
import { BookOpen, UploadCloud, FileText, Settings, Download, Loader2, CheckCircle2, AlertCircle, BrainCircuit, UserCheck, Database, Cloud, ShieldCheck, ShieldAlert, Save, History, MessageSquare, Library, X, Trash2, RefreshCw, PlusCircle, Wand2, Snowflake, Search, BookmarkPlus, BookmarkMinus, FileJson, FileType, Briefcase, Copy, Mic } from 'lucide-react';
import { Document, Packer, Paragraph, TextRun, AlignmentType, HeadingLevel, Header, PageNumber } from 'docx';
import { saveAs } from 'file-saver';
import JSZip from 'jszip';
import { GoogleGenAI, ThinkingLevel } from '../lib/gemini-monitor';
import { extractTextFromPDF } from '../services/gemini';
import { indexDocumentForRAG, searchKnowledgeBase, clearKnowledgeBase } from '../services/rag';
import { diffWords } from 'diff';
import { DocVersion, AcademicReference, SavedDoc, FeedbackItem, DocSection, DocBlueprint, QualityReport } from '../types';
import { LibraryModal } from './LibraryModal';
import { FeedbackModal } from './FeedbackModal';
import { PapersLibraryModal } from './PapersLibraryModal';
import { JuryModal } from './JuryModal';
import { CitationModal } from './CitationModal';
import { RiskAuditModal } from './RiskAuditModal';
import { HelpModal } from './HelpModal';
import { CallSummariesModal } from './CallSummariesModal';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut, User } from 'firebase/auth';
import { collection, doc, setDoc, getDoc, getDocs, deleteDoc, onSnapshot, query, writeBatch, where } from 'firebase/firestore';
import { PAGE_SIZES, ACADEMIC_RULES, APA_STRICT_RULES, ZONA_GESTION_RULES, USER_STYLE_PROMPT, DOC_TYPES } from '../lib/academic-constants';

import { useDocumentState } from '../hooks/useDocumentState';
import { useGenerationState } from '../hooks/useGenerationState';
import { useUIState } from '../hooks/useUIState';
import { useExport } from '../hooks/useExport';
import { useAcademicAudit } from '../hooks/useAcademicAudit';
import { useDocumentEditor } from '../hooks/useDocumentEditor';
import { extractCommentsFromDocx } from '../utils/docx';
import { useKnowledgeBase } from '../hooks/useKnowledgeBase';
import { 
  saveDocToFirestore, 
  deleteDocFromFirestore, 
  addToLibrary, 
  removeFromLibrary 
} from '../services/firebase';
import { useDocumentGenerator } from '../hooks/useDocumentGenerator';

declare global {
  interface Window {
    aistudio?: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

const ai = new GoogleGenAI();

import { useDocumentTools } from '../hooks/useDocumentTools';
import { useWorkTasks } from '../hooks/useWorkTasks';

export function AcademicWriter({ isDriveConnected }: { isDriveConnected?: boolean }) {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const handleLogin = async () => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error: any) {
      console.error("Login error:", error);
      if (error.code === 'auth/popup-blocked') {
        toast.error("El navegador bloqueó la ventana de inicio de sesión. Por favor, permite las ventanas emergentes para este sitio.");
      } else if (error.code === 'auth/cancelled-popup-request' || error.code === 'auth/popup-closed-by-user') {
        toast.info("Inicio de sesión cancelado.");
      } else if (error.message && error.message.includes('INTERNAL ASSERTION FAILED')) {
        toast.error("Error interno de autenticación. Por favor, recarga la página e intenta de nuevo.");
      } else {
        toast.error(`Error al iniciar sesión: ${error.message}`);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const {
    topic, setTopic,
    customTitle, setCustomTitle,
    generatedTitle, setGeneratedTitle,
    author, setAuthor,
    country, setCountry,
    wordCount, setWordCount,
    pageCount, setPageCount,
    pageSize, setPageSize,
    docType, setDocType,
    academicLevel, setAcademicLevel,
    blueprint, setBlueprint,
    qualityReport, setQualityReport,
    customRequirements, setCustomRequirements,
    savedDocs, setSavedDocs,
    activeDocId, setActiveDocId,
    activeVersions, setActiveVersions,
    activeVersionId, setActiveVersionId,
    observations, setObservations,
    observationFiles, setObservationFiles,
    library, setLibrary,
    globalFeedback, setGlobalFeedback,
    invoicingData, setInvoicingData
  } = useDocumentState();

  const {
    isGenerating, setIsGenerating,
    isPaused, setIsPaused,
    selectedModel, setSelectedModel,
    generationStep, setGenerationStep,
    generatedContent, setGeneratedContent,
    originalityScore, setOriginalityScore,
    error, setError,
    currentRagContext, setCurrentRagContext,
    isAnalyzing, setIsAnalyzing
  } = useGenerationState();

  const {
    isLibraryOpen, setIsLibraryOpen,
    isPapersLibraryOpen, setIsPapersLibraryOpen,
    isFeedbackOpen, setIsFeedbackOpen,
    isConfirmClearOpen, setIsConfirmClearOpen,
    isJuryModalOpen, setIsJuryModalOpen,
    isCitationModalOpen, setIsCitationModalOpen,
    isRiskModalOpen, setIsRiskModalOpen,
    isHelpModalOpen, setIsHelpModalOpen,
    isCallSummariesModalOpen, setIsCallSummariesModalOpen,
    isSummaryModalOpen, setIsSummaryModalOpen,
    isSourceChatOpen, setIsSourceChatOpen,
    isRewriteModalOpen, setIsRewriteModalOpen,
    showDiff, setShowDiff,
    isAuditMode, setIsAuditMode,
    isEditingContent, setIsEditingContent
  } = useUIState();

  const [files, setFiles] = useState<File[]>([]);
  const [driveFiles, setDriveFiles] = useState<{name: string, content: string}[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const {
    isImportingDrive,
    handleImportFromDrive,
    isSearching,
    searchQuery,
    setSearchQuery,
    searchEngine,
    setSearchEngine,
    searchResults,
    searchError,
    handleSearchPapers
  } = useKnowledgeBase({
    user,
    topic,
    isDriveConnected,
    setDriveFiles,
    setError
  });
  const {
    juryFeedback,
    isJuryLoading,
    handleJuryAudit,
    citationReport,
    isCitationLoading,
    handleCitationAudit,
    riskReport,
    isRiskLoading,
    handleRiskAudit
  } = useAcademicAudit({
    activeVersions,
    activeVersionId,
    selectedModel,
    callGeminiWithRetry,
    currentRagContext,
    setIsJuryModalOpen,
    setIsCitationModalOpen,
    setIsRiskModalOpen
  });

  const {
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
  } = useDocumentEditor({
    user,
    activeDocId,
    activeVersions,
    setActiveVersions,
    activeVersionId,
    setActiveVersionId,
    generatedContent,
    setGeneratedContent,
    generatedTitle,
    setGeneratedTitle,
    observations,
    setObservations,
    observationFiles,
    setObservationFiles,
    currentRagContext,
    setCurrentRagContext,
    selectedModel,
    callGeminiWithRetry,
    calculateOriginality,
    setOriginalityScore,
    setIsGenerating,
    setGenerationStep,
    setError,
    savedDocs,
    setSavedDocs,
    globalFeedback,
    setGlobalFeedback,
    selectedText,
    setSelectedText,
    rewriteInstruction,
    setRewriteInstruction,
    setIsRewriteModalOpen,
    setSelectionCoords,
    docType,
    customRequirements,
    frozenSummary,
    setFrozenSummary,
    expandInstructions,
    setExpandInstructions,
    getRagContext
  });

  // Work Tasks State
  const [activeTasks, setActiveTasks] = useState<any[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);

  const fetchActiveTasks = async () => {
    if (!user) return;
    setIsLoadingTasks(true);
    try {
      const q = query(
        collection(db, `users/${user.uid}/workTasks`),
        where('status', 'in', ['pending', 'in_progress'])
      );
      const querySnapshot = await getDocs(q);
      const tasks = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setActiveTasks(tasks);
    } catch (err) {
      console.error("Error fetching tasks:", err);
    } finally {
      setIsLoadingTasks(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchActiveTasks();
    }
  }, [user]);

  const loadFromTask = (taskId: string) => {
    const task = activeTasks.find(t => t.id === taskId);
    if (!task) return;

    const fullText = `${task.emailSubject}\n${task.emailBody}`;

    // Helper to extract values from structured text
    const extractValue = (text: string, key: string) => {
      // Handle both "Key: Value" and "Key\tValue" formats
      const regex = new RegExp(`${key}\\s*[:\\t]\\s*(.*)`, 'i');
      const match = text.match(regex);
      return match ? match[1].trim() : null;
    };

    if (task.metadata) {
      setTopic(task.metadata.topic + (task.metadata.career ? `\nCarrera/Disciplina: ${task.metadata.career}` : ''));
      if (task.metadata.pages) setPageCount(task.metadata.pages.toString());
      if (task.metadata.format) setCustomRequirements(`Formato/Normativa: ${task.metadata.format}\n\n`);
      
      const matchedDocType = Object.keys(DOC_TYPES).find(key => 
        DOC_TYPES[key as keyof typeof DOC_TYPES].name.toLowerCase().includes(task.metadata.docType?.toLowerCase() || '')
      );
      if (matchedDocType) setDocType(matchedDocType as keyof typeof DOC_TYPES);
    } else {
      // Try to extract from body if metadata is missing
      const extractedTopic = extractValue(fullText, 'Tema del proyecto') || extractValue(fullText, 'Tema');
      const extractedCareer = extractValue(fullText, 'Carrera');
      const extractedPages = extractValue(fullText, 'Número de páginas') || extractValue(fullText, 'Páginas');
      const extractedFormat = extractValue(fullText, 'Tipo de bibliografía') || extractValue(fullText, 'Formato');
      const extractedDocType = extractValue(fullText, 'Tipo de documento');
      const extractedReference = extractValue(fullText, 'REFERENCIA');
      const extractedDeliveryDate = extractValue(fullText, 'Fecha final de entrega');
      const extractedSpecificDates = extractValue(fullText, '¿Cuáles son las fechas específicas?');

      if (extractedTopic) {
        setTopic(extractedTopic + (extractedCareer ? `\nCarrera/Disciplina: ${extractedCareer}` : ''));
      } else {
        setTopic(task.title || task.emailSubject || '');
      }

      if (extractedPages) {
        // Handle cases like "20" or "20 páginas"
        const pages = parseInt(extractedPages);
        if (!isNaN(pages)) setPageCount(pages.toString());
      }

      let requirements = "";
      if (extractedFormat) {
        requirements += `Formato/Normativa: ${extractedFormat}\n`;
      }
      if (extractedReference) {
        requirements += `Referencia del Proyecto: ${extractedReference}\n`;
      }
      if (extractedDeliveryDate) {
        requirements += `Fecha Final de Entrega: ${extractedDeliveryDate}\n`;
      }
      if (extractedSpecificDates) {
        requirements += `Cronograma de Entregas: ${extractedSpecificDates}\n`;
      }

      // Formatting requirements from the prompt
      requirements += `\nREQUISITOS DE FORMATO:\n- Fuente: Times New Roman 12 pts\n- Interlineado: 1.5 líneas\n- Normas: APA 7ª Edición\n`;

      if (requirements) {
        setCustomRequirements(requirements + "\n");
      }

      if (extractedDocType) {
        const matched = Object.keys(DOC_TYPES).find(key => 
          DOC_TYPES[key as keyof typeof DOC_TYPES].name.toLowerCase().includes(extractedDocType.toLowerCase())
        );
        if (matched) setDocType(matched as keyof typeof DOC_TYPES);
      }
    }

    setCustomRequirements(prev => prev + `
>>> ENCARGO DETALLADO <<<
Referencia: ${extractValue(fullText, 'REFERENCIA') || 'N/A'}
Encargo de: ${task.emailFrom}
Asunto: ${task.emailSubject}
Cuerpo del correo: ${task.emailBody}

${task.callSummary ? `RESUMEN DE LA LLAMADA:\n${task.callSummary}` : ''}
    `);
    
    if (task.callSummary) {
      setCurrentRagContext(prev => `${prev}\n\n--- RESUMEN DE LLAMADA VINCULADA ---\n${task.callSummary}`);
    }
    
    toast.success("Datos del encargo cargados con éxito.");
  };

  // Source Chat State
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summary, setSummary] = useState('');
  
  const [sourceChatMessages, setSourceChatMessages] = useState<{role: 'user' | 'ai', text: string}[]>([]);
  const [sourceChatInput, setSourceChatInput] = useState('');
  const [isSourceChatLoading, setIsSourceChatLoading] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isAuthReady) return;
    if (!user) {
      setSavedDocs([]);
      setLibrary([]);
      setGlobalFeedback([]);
      return;
    }

    const docsPath = `users/${user.uid}/savedDocs`;
    const unsubDocs = onSnapshot(collection(db, docsPath), (snapshot) => {
      const docs = snapshot.docs.map(d => d.data() as SavedDoc);
      setSavedDocs(docs.sort((a, b) => b.updatedAt - a.updatedAt));
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, docsPath);
    });

    const libraryPath = `users/${user.uid}/library`;
    const unsubLib = onSnapshot(collection(db, libraryPath), (snapshot) => {
      const lib = snapshot.docs.map(d => d.data() as AcademicReference);
      setLibrary(lib);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, libraryPath);
    });

    const feedbackPath = `users/${user.uid}/feedback`;
    const unsubFeedback = onSnapshot(collection(db, feedbackPath), (snapshot) => {
      const fb = snapshot.docs.map(d => d.data() as FeedbackItem);
      setGlobalFeedback(fb.sort((a, b) => b.date - a.date));
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, feedbackPath);
    });

    return () => {
      unsubDocs();
      unsubLib();
      unsubFeedback();
    };
  }, [user, isAuthReady]);

  const {
    generateOnlyBlueprint,
    generateSingleSection,
    startOrResumeGeneration,
    pauseGeneration,
    callGeminiWithRetry,
    runQualityAudit,
    getRagContext
  } = useDocumentGenerator({
    topic, docType, academicLevel, wordCount, pageCount, customRequirements,
    blueprint, setBlueprint,
    generatedContent, setGeneratedContent,
    generationStep, setGenerationStep,
    setIsGenerating, setIsPaused, setError,
    selectedModel, setSelectedModel,
    currentRagContext, setCurrentRagContext,
    frozenSummary, setFrozenSummary,
    activeDocId, setActiveDocId,
    savedDocs, setSavedDocs,
    activeVersions, setActiveVersions,
    activeVersionId, setActiveVersionId,
    generatedTitle, setGeneratedTitle,
    customTitle, driveFiles, files,
    abortControllerRef,
    setOriginalityScore,
    setQualityReport
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selectedFiles = Array.from(e.target.files);
      let newFiles: File[] = [];
      
      for (const file of selectedFiles) {
        if (file.name.toLowerCase().endsWith('.zip')) {
          try {
            const arrayBuffer = await file.arrayBuffer();
            const zip = await JSZip.loadAsync(arrayBuffer);
            
            for (const [filename, zipEntry] of Object.entries(zip.files)) {
              if (!zipEntry.dir) {
                const lowerName = filename.toLowerCase();
                if (lowerName.endsWith('.pdf') || lowerName.endsWith('.docx') || lowerName.endsWith('.txt')) {
                  const blob = await zipEntry.async('blob');
                  const extractedFile = new File([blob], filename, { type: blob.type });
                  newFiles.push(extractedFile);
                }
              }
            }
          } catch (err) {
            console.error("Error al descomprimir el archivo ZIP", err);
            setError("Hubo un error al extraer los archivos del ZIP.");
          }
        } else {
          newFiles.push(file);
        }
      }
      
      setFiles(prev => [...prev, ...newFiles]);
      // Reset input so the same file can be selected again if needed
      e.target.value = '';
    }
  };

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  };

  const removeDriveFile = (index: number) => {
    setDriveFiles(prev => prev.filter((_, i) => i !== index));
  };

  const generatedWordCount = generatedContent.trim().split(/\s+/).filter(w => w.length > 0).length;
  const generatedPageCount = Math.ceil(generatedWordCount / PAGE_SIZES[pageSize].wordsPerPage);

  const handleImportFromDrive = async () => {
    if (!isDriveConnected) {
      setError("Conecta tu cuenta de Google Drive primero en el panel principal.");
      return;
    }
    
    setIsImportingDrive(true);
    setError(null);
    try {
      let accessToken = '';
      if (user) {
        const drivePath = `users/${user.uid}/config/google_drive`;
        try {
          const driveDoc = await getDoc(doc(db, drivePath));
          if (driveDoc.exists()) {
            const driveData = driveDoc.data();
            const tokens = driveData.tokens;
            if (tokens) {
              accessToken = tokens.access_token || tokens;
            }
          }
        } catch (e) {
          handleFirestoreError(e, OperationType.GET, drivePath);
        }
      }

      if (!accessToken) {
        throw new Error("No se encontraron tokens de acceso. Por favor, reconecta Google Drive.");
      }

      const headers = { 'Authorization': `Bearer ${encodeURIComponent(accessToken)}` };
      
      // Search for files related to the specific topic, fallback to a general term if empty
      const driveSearchQuery = topic.trim() ? topic : 'redaccion de documentos';
      const searchRes = await fetch(`/api/drive/search?q=${encodeURIComponent(driveSearchQuery)}`, { headers });
      if (!searchRes.ok) throw new Error("Error al buscar en Drive");
      
      const searchFiles = await searchRes.json();
      if (!searchFiles || searchFiles.length === 0) {
        setError(`No se encontraron documentos en Drive relacionados con: '${driveSearchQuery}'.`);
        setIsImportingDrive(false);
        return;
      }

      const importedFiles: {name: string, content: string}[] = [];
      
      // Process up to 5 files to avoid timeouts
      for (const file of searchFiles.slice(0, 5)) {
        try {
          const readRes = await fetch(`/api/drive/read/${file.id}`, { headers });
          if (!readRes.ok) continue;
          
          const fileData = await readRes.json();
          let textContent = fileData.content || "";
          
          if (fileData.base64 && fileData.mimeType === 'application/pdf') {
            textContent = await extractTextFromPDF(fileData.base64, file.name);
          }

          if (textContent && textContent.trim()) {
            importedFiles.push({ name: file.name, content: textContent });
          }
        } catch (e) {
          console.error(`Error procesando archivo de Drive ${file.name}:`, e);
        }
      }

      if (importedFiles.length > 0) {
        setDriveFiles(prev => [...prev, ...importedFiles]);
      } else {
        setError("No se pudo extraer texto de los documentos encontrados en Drive.");
      }
    } catch (err) {
      console.error(err);
      setError("Hubo un error al importar desde Drive.");
    } finally {
      setIsImportingDrive(false);
    }
  };

  const handleSearchPapers = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setSearchError('');
    try {
      if (searchEngine === 'openalex') {
        const res = await fetch(`https://api.openalex.org/works?search=${encodeURIComponent(searchQuery)}&per-page=5&sort=cited_by_count:desc`);
        const data = await res.json();
        const results: AcademicReference[] = data.results.map((work: any) => ({
          id: work.id,
          title: work.title,
          authors: work.authorships?.map((a: any) => a.author.display_name).join(', ') || 'Autores desconocidos',
          year: work.publication_year,
          abstract: work.abstract_inverted_index ? reconstructAbstract(work.abstract_inverted_index) : 'Sin resumen disponible.',
          doi: work.doi || work.id
        }));
        setSearchResults(results);
      } else if (searchEngine === 'crossref') {
        const res = await fetch(`https://api.crossref.org/works?query=${encodeURIComponent(searchQuery)}&select=DOI,title,author,abstract,published,URL&rows=5`);
        const data = await res.json();
        if (data.message && data.message.items) {
          const results: AcademicReference[] = data.message.items.map((work: any) => ({
            id: work.DOI || Math.random().toString(),
            title: work.title?.[0] || 'Sin título',
            authors: work.author?.map((a: any) => `${a.given || ''} ${a.family || ''}`.trim()).join(', ') || 'Autores desconocidos',
            year: work.published?.['date-parts']?.[0]?.[0] || new Date().getFullYear(),
            abstract: work.abstract ? work.abstract.replace(/<[^>]*>?/gm, '') : 'Sin resumen disponible en Crossref.',
            doi: work.URL || work.DOI
          }));
          setSearchResults(results);
        } else {
          setSearchResults([]);
        }
      } else if (searchEngine === 'arxiv') {
        const res = await fetch(`https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(searchQuery)}&start=0&max_results=5`);
        const text = await res.text();
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(text, "text/xml");
        const entries = xmlDoc.getElementsByTagName("entry");
        const results: AcademicReference[] = [];
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          const title = entry.getElementsByTagName("title")[0]?.textContent || 'Sin título';
          const authors: string[] = [];
          const authorNodes = entry.getElementsByTagName("author");
          for (let j = 0; j < authorNodes.length; j++) {
            authors.push(authorNodes[j].getElementsByTagName("name")[0]?.textContent || '');
          }
          const published = entry.getElementsByTagName("published")[0]?.textContent || '';
          const year = published ? new Date(published).getFullYear() : new Date().getFullYear();
          const abstract = entry.getElementsByTagName("summary")[0]?.textContent || 'Sin resumen disponible.';
          const id = entry.getElementsByTagName("id")[0]?.textContent || Math.random().toString();
          results.push({
            id,
            title: title.trim(),
            authors: authors.join(', '),
            year,
            abstract: abstract.trim(),
            doi: id
          });
        }
        setSearchResults(results);
      } else if (searchEngine === 'doaj') {
        const res = await fetch(`https://doaj.org/api/v2/search/articles/${encodeURIComponent(searchQuery)}?pageSize=5`);
        const data = await res.json();
        if (data.results) {
          const results: AcademicReference[] = data.results.map((work: any) => ({
            id: work.id || Math.random().toString(),
            title: work.bibjson?.title || 'Sin título',
            authors: work.bibjson?.author?.map((a: any) => a.name).join(', ') || 'Autores desconocidos',
            year: work.bibjson?.year || new Date().getFullYear(),
            abstract: work.bibjson?.abstract || 'Sin resumen disponible en DOAJ.',
            doi: work.bibjson?.link?.find((l: any) => l.type === 'fulltext')?.url || work.id
          }));
          setSearchResults(results);
        } else {
          setSearchResults([]);
        }
      } else if (searchEngine === 'pubmed') {
        const searchRes = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(searchQuery)}&retmax=5&retmode=json`);
        const searchData = await searchRes.json();
        const ids = searchData.esearchresult?.idlist || [];
        if (ids.length > 0) {
          const summaryRes = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(',')}&retmode=json`);
          const summaryData = await summaryRes.json();
          const results: AcademicReference[] = ids.map((id: string) => {
            const work = summaryData.result[id];
            return {
              id: work.uid,
              title: work.title,
              authors: work.authors?.map((a: any) => a.name).join(', ') || 'Autores desconocidos',
              year: work.pubdate ? parseInt(work.pubdate.substring(0, 4)) : new Date().getFullYear(),
              abstract: 'Resumen disponible en el enlace (PubMed no retorna abstract en esummary).',
              doi: `https://pubmed.ncbi.nlm.nih.gov/${work.uid}/`
            };
          });
          setSearchResults(results);
        } else {
          setSearchResults([]);
        }
      } else if (searchEngine === 'europepmc') {
        const res = await fetch(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(searchQuery)}&format=json&resultType=core`);
        const data = await res.json();
        if (data.resultList && data.resultList.result) {
          const results: AcademicReference[] = data.resultList.result.slice(0, 5).map((work: any) => ({
            id: work.id || Math.random().toString(),
            title: work.title || 'Sin título',
            authors: work.authorString || 'Autores desconocidos',
            year: work.pubYear ? parseInt(work.pubYear) : new Date().getFullYear(),
            abstract: work.abstractText ? work.abstractText.replace(/<[^>]*>?/gm, '') : 'Sin resumen disponible.',
            doi: work.doi ? `https://doi.org/${work.doi}` : `https://europepmc.org/article/MED/${work.id}`
          }));
          setSearchResults(results);
        } else {
          setSearchResults([]);
        }
      } else if (searchEngine === 'plos') {
        const res = await fetch(`https://api.plos.org/search?q=title:${encodeURIComponent(searchQuery)}&fl=id,title,author_display,publication_date,abstract&rows=5`);
        const data = await res.json();
        if (data.response && data.response.docs) {
          const results: AcademicReference[] = data.response.docs.map((work: any) => ({
            id: work.id || Math.random().toString(),
            title: work.title_display || work.title || 'Sin título',
            authors: work.author_display?.join(', ') || 'Autores desconocidos',
            year: work.publication_date ? new Date(work.publication_date).getFullYear() : new Date().getFullYear(),
            abstract: work.abstract?.[0] || 'Sin resumen disponible.',
            doi: `https://doi.org/${work.id}`
          }));
          setSearchResults(results);
        } else {
          setSearchResults([]);
        }
      } else if (searchEngine === 'hal') {
        const res = await fetch(`https://api.archives-ouvertes.fr/search/?q=${encodeURIComponent(searchQuery)}&wt=json&fl=docid,title_s,authFullName_s,producedDateY_i,abstract_s,uri_s&rows=5`);
        const data = await res.json();
        if (data.response && data.response.docs) {
          const results: AcademicReference[] = data.response.docs.map((work: any) => ({
            id: work.docid?.toString() || Math.random().toString(),
            title: work.title_s?.[0] || 'Sin título',
            authors: work.authFullName_s?.join(', ') || 'Autores desconocidos',
            year: work.producedDateY_i || new Date().getFullYear(),
            abstract: work.abstract_s?.[0] || 'Sin resumen disponible.',
            doi: work.uri_s || ''
          }));
          setSearchResults(results);
        } else {
          setSearchResults([]);
        }
      } else if (searchEngine === 'dblp') {
        const res = await fetch(`https://dblp.org/search/publ/api?q=${encodeURIComponent(searchQuery)}&format=json&h=5`);
        const data = await res.json();
        if (data.result && data.result.hits && data.result.hits.hit) {
          const results: AcademicReference[] = data.result.hits.hit.map((hit: any) => {
            const work = hit.info;
            let authors = 'Autores desconocidos';
            if (work.authors && work.authors.author) {
              if (Array.isArray(work.authors.author)) {
                authors = work.authors.author.map((a: any) => a.text || a).join(', ');
              } else {
                authors = work.authors.author.text || work.authors.author;
              }
            }
            return {
              id: work.key || Math.random().toString(),
              title: work.title || 'Sin título',
              authors: authors,
              year: work.year ? parseInt(work.year) : new Date().getFullYear(),
              abstract: 'Resumen no disponible en DBLP.',
              doi: work.ee || work.url || ''
            };
          });
          setSearchResults(results);
        } else {
          setSearchResults([]);
        }
      } else {
        // Semantic Scholar (Great for Engineering/CS)
        const res = await fetch(`https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(searchQuery)}&limit=5&fields=title,authors,year,abstract,url`);
        const data = await res.json();
        if (data.data) {
          const results: AcademicReference[] = data.data.map((work: any) => ({
            id: work.paperId,
            title: work.title,
            authors: work.authors?.map((a: any) => a.name).join(', ') || 'Autores desconocidos',
            year: work.year || new Date().getFullYear(),
            abstract: work.abstract || 'Sin resumen disponible.',
            doi: work.url || work.paperId
          }));
          setSearchResults(results);
        } else {
          setSearchResults([]);
        }
      }
    } catch (error) {
      console.error(error);
      setSearchError("Error al buscar papers. Intenta cambiar el buscador en el menú desplegable.");
    } finally {
      setIsSearching(false);
    }
  };

  const reconstructAbstract = (invertedIndex: any) => {
    if (!invertedIndex) return '';
    const words: string[] = [];
    Object.entries(invertedIndex).forEach(([word, positions]: [string, any]) => {
      positions.forEach((pos: number) => {
        words[pos] = word;
      });
    });
    return words.join(' ');
  };

  const handleAddToLibrary = async (ref: AcademicReference) => {
    if (!user) {
      alert("Debes iniciar sesión para guardar en la biblioteca.");
      return;
    }
    if (!library.find(r => r.id === ref.id)) {
      const refWithUid = { ...ref, uid: user.uid };
      setLibrary(prev => [...prev, refWithUid]);
      await addToLibrary(ref, user.uid);
    }
  };

  const handleRemoveFromLibrary = async (id: string) => {
    if (!user) return;
    setLibrary(prev => prev.filter(r => r.id !== id));
    await removeFromLibrary(id, user.uid);
  };

  const handleSaveDoc = async (docData: SavedDoc) => {
    if (!user) return;
    await saveDocToFirestore({ ...docData, uid: user.uid });
  };

  const handleDeleteDoc = async (docId: string) => {
    if (!user) return;
    const updatedDocs = savedDocs.filter(doc => doc.id !== docId);
    setSavedDocs(updatedDocs);
    await deleteDocFromFirestore(docId, user.uid);
    if (activeDocId === docId) {
      handleClear();
    }
  };

  const handleSourceChatSubmit = async (e?: React.FormEvent, retryMessage?: string) => {
    if (e) e.preventDefault();
    
    if (!user) {
      alert("Debes iniciar sesión para generar documentos.");
      return;
    }

    const userMessage = retryMessage || sourceChatInput;
    if (!userMessage.trim() || isSourceChatLoading) return;

    if (!retryMessage) {
      setSourceChatInput('');
      setSourceChatMessages(prev => [...prev, { role: 'user', text: userMessage }]);
    } else {
      setSourceChatMessages(prev => {
        const newMessages = [...prev];
        if (newMessages.length > 0 && newMessages[newMessages.length - 1].role === 'ai' && newMessages[newMessages.length - 1].text.includes('Lo siento, hubo un error')) {
          newMessages.pop();
        }
        return newMessages;
      });
    }
    
    setIsSourceChatLoading(true);

    try {
      let context = currentRagContext;
      if (!context && (files.length > 0 || driveFiles.length > 0)) {
        context = await getRagContext(userMessage);
        setCurrentRagContext(context);
      }

      const prompt = `
        Eres un asistente de investigación académica (estilo NotebookLM).
        El usuario te hará preguntas sobre los documentos que ha subido.
        
        DOCUMENTOS FUENTE:
        ${context || 'No se han subido documentos. Informa al usuario que debe subir archivos en la sección "Base de Conocimiento".'}
        
        HISTORIAL DE CHAT:
        ${sourceChatMessages.map(m => `${m.role === 'user' ? 'Usuario' : 'Asistente'}: ${m.text}`).join('\n')}
        
        PREGUNTA DEL USUARIO:
        ${userMessage}
        
        INSTRUCCIONES:
        1. Responde a la pregunta basándote ÚNICAMENTE en los documentos fuente proporcionados.
        2. Si la respuesta no está en los documentos, dilo claramente. NO INVENTES INFORMACIÓN.
        3. Si hay algo en la web que sea relevante, menciónalo pero aclara que es información externa y CITA LA FUENTE (URL o nombre del sitio) sin alucinar datos que no existan.
        4. Cita tus fuentes mencionando el nombre del documento (ej. "Según el Documento: tesis.pdf...").
        5. Sé conciso, analítico y útil para el proceso de redacción académica.
      `;

      const response = await callGeminiWithRetry({
        model: selectedModel,
        contents: prompt,
        config: { temperature: 0.3, topP: 0.8 }
      });

      if (response && response.text) {
        setSourceChatMessages(prev => [...prev, { role: 'ai', text: response.text || '' }]);
      }
    } catch (err) {
      console.error("Error in source chat", err);
      setSourceChatMessages(prev => [...prev, { role: 'ai', text: "Lo siento, hubo un error al procesar tu consulta. Por favor, intenta de nuevo." }]);
    } finally {
      setIsSourceChatLoading(false);
    }
  };

  const displayTitle = generatedTitle || customTitle || topic || 'Marco Teórico';

  const {
    isGeneratingGlossary,
    isHumanizing,
    generateGlossary,
    generateTOC,
    runOriginalityScan,
    humanizeContent
  } = useDocumentTools({
    generatedContent,
    setGeneratedContent,
    activeVersions,
    setActiveVersions,
    activeVersionId,
    setActiveVersionId,
    displayTitle,
    activeDocId,
    savedDocs,
    setSavedDocs,
    currentRagContext,
    selectedModel,
    docType,
    setOriginalityScore
  });

  const handleTextSelection = () => {
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) {
      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      setSelectedText(selection.toString());
      setSelectionCoords({
        x: rect.left + (rect.width / 2),
        y: rect.top - 10
      });
    } else {
      if (!isRewriteModalOpen) {
        setSelectionCoords(null);
        setSelectedText('');
      }
    }
  };


  const handleImportFromDriveLocal = async () => {
    await handleImportFromDrive();
  };








  const loadDocument = (doc: SavedDoc) => {
    setActiveDocId(doc.id);
    setActiveVersions(doc.versions);
    setTopic(doc.topic);
    setAuthor(doc.author);
    setCurrentRagContext(doc.ragContext || '');
    
    const latestVersion = doc.versions[doc.versions.length - 1];
    setActiveVersionId(latestVersion.id);
    setGeneratedTitle(latestVersion.title);
    setGeneratedContent(latestVersion.content);
    setOriginalityScore(latestVersion.originality);
    setIsLibraryOpen(false);
  };

  const switchVersion = (versionId: string) => {
    const v = activeVersions.find(v => v.id === versionId);
    if (v) {
      setActiveVersionId(v.id);
      setGeneratedTitle(v.title);
      setGeneratedContent(v.content);
      setOriginalityScore(v.originality);
    }
  };

  const handleClear = () => {
    setTopic('');
    setCustomTitle('');
    setGeneratedTitle('');
    setAuthor('');
    setWordCount('');
    setPageCount('');
    setPageSize('A4');
    setCustomRequirements('');
    setFiles([]);
    setDriveFiles([]);
    setGenerationStep(0);
    setGeneratedContent('');
    setOriginalityScore(null);
    setError(null);
    setActiveDocId(null);
    setActiveVersions([]);
    setActiveVersionId(null);
    setObservations('');
    setObservationFiles([]);
    setCurrentRagContext('');
    setSourceChatMessages([]);
    setSourceChatInput('');
    setBlueprint(null);
    setFrozenSummary('');
    setIsPaused(false);
  };

  const handleClearAll = () => {
    setIsConfirmClearOpen(true);
  };

  const executeClearAll = async () => {
    handleClear();
    setSavedDocs([]);
    setGlobalFeedback([]);
    setIsConfirmClearOpen(false);
    
    if (user) {
      const docsPath = `users/${user.uid}/savedDocs`;
      const feedbackPath = `users/${user.uid}/feedback`;
      try {
        const docsQuery = query(collection(db, docsPath));
        const docsSnapshot = await getDocs(docsQuery);
        const batch = writeBatch(db);
        docsSnapshot.forEach((doc) => {
          batch.delete(doc.ref);
        });
        
        const feedbackQuery = query(collection(db, feedbackPath));
        const feedbackSnapshot = await getDocs(feedbackQuery);
        feedbackSnapshot.forEach((doc) => {
          batch.delete(doc.ref);
        });
        
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, "batch_clear_all");
      }
    }
  };

  const deleteFeedback = async (id: string) => {
    const updated = globalFeedback.filter(f => f.id !== id);
    setGlobalFeedback(updated);
    if (user) {
      const fbPath = `users/${user.uid}/feedback/${id}`;
      try {
        await deleteDoc(doc(db, fbPath));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, fbPath);
      }
    }
  };

  const addManualFeedback = async (text: string) => {
    const newFeedback: FeedbackItem = {
      id: Date.now().toString(),
      text: text,
      date: Date.now(),
      source: 'Manual'
    };
    const updatedFeedback = [newFeedback, ...globalFeedback];
    setGlobalFeedback(updatedFeedback);
    if (user) {
      const fbPath = `users/${user.uid}/feedback/${newFeedback.id}`;
      const fbWithUid = { ...newFeedback, uid: user.uid };
      try {
        await setDoc(doc(db, fbPath), fbWithUid);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, fbPath);
      }
    }
  };

  const fixAPAFormatting = () => {
    if (!activeVersions.length) return;
    
    const updatedVersions = activeVersions.map(v => ({
      ...v,
      content: v.content.replace(/\*\*/g, '').replace(/\*/g, '')
    }));

    setActiveVersions(updatedVersions);
    
    // Update active content if it belongs to one of these versions
    const currentV = updatedVersions.find(v => v.id === activeVersionId);
    if (currentV) {
      setGeneratedContent(currentV.content);
    }

    // Update in savedDocs and Firestore
    if (activeDocId) {
      const updatedDoc = savedDocs.find(doc => doc.id === activeDocId);
      if (updatedDoc) {
        const newDoc = { ...updatedDoc, versions: updatedVersions, updatedAt: Date.now() };
        const updatedDocs = savedDocs.map(doc => doc.id === activeDocId ? newDoc : doc);
        setSavedDocs(updatedDocs);
        saveDocToFirestore(newDoc);
      }
    }
  };

  const handleSaveManualEdit = () => {
    if (!activeDocId || !activeVersionId || !generatedContent) return;
    
    const newVersion: DocVersion = {
      id: Date.now().toString(),
      date: Date.now(),
      title: generatedTitle || customTitle || topic || 'Documento Editado',
      content: generatedContent,
      originality: originalityScore,
      changeSummary: "Edición manual del usuario"
    };

    const updatedVersions = [...activeVersions, newVersion];
    setActiveVersions(updatedVersions);
    setActiveVersionId(newVersion.id);
    
    const updatedDoc = savedDocs.find(doc => doc.id === activeDocId);
    if (updatedDoc) {
      const newDoc = { ...updatedDoc, versions: updatedVersions, updatedAt: Date.now() };
      const updatedDocs = savedDocs.map(doc => doc.id === activeDocId ? newDoc : doc);
      setSavedDocs(updatedDocs);
      saveDocToFirestore(newDoc);
    }
    setIsEditingContent(false);
  };

  const renderDiffContent = () => {
    if (!showDiff || activeVersions.length < 2) return null;
    
    const currentIndex = activeVersions.findIndex(v => v.id === activeVersionId);
    if (currentIndex <= 0) return null; // No previous version to compare
    
    const currentText = activeVersions[currentIndex].content;
    const previousText = activeVersions[currentIndex - 1].content;
    
    const diff = diffWords(previousText, currentText);
    
    return (
      <div className="whitespace-pre-wrap text-sm leading-relaxed font-serif text-slate-800">
        {diff.map((part, index) => {
          if (part.added) {
            return <span key={index} className="bg-emerald-200 text-emerald-900 px-1 rounded">{part.value}</span>;
          }
          if (part.removed) {
            return <span key={index} className="bg-rose-200 text-rose-900 line-through px-1 rounded opacity-70">{part.value}</span>;
          }
          return <span key={index}>{part.value}</span>;
        })}
      </div>
    );
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(generatedContent);
    toast.success("Contenido copiado al portapapeles");
  };

  const generateSummary = async () => {
    if (!generatedContent || isSummarizing) return;
    setIsSummarizing(true);
    try {
      const prompt = `
        Genera un resumen ejecutivo de máximo 300 palabras del siguiente marco teórico académico.
        El resumen debe ser formal, técnico y destacar los puntos clave, teorías mencionadas y la relevancia del estudio.
        Utiliza un tono profesional y académico.
        
        CONTENIDO:
        ${generatedContent}
      `;
      
      const response = await callGeminiWithRetry({
        model: selectedModel,
        contents: prompt,
        config: { temperature: 0.3 }
      });
      
      setSummary(response.text || '');
      setIsSummaryModalOpen(true);
    } catch (err) {
      console.error(err);
      alert("Error al generar el resumen.");
    } finally {
      setIsSummarizing(false);
    }
  };


  const getDisplayContent = () => {
    const isLatex = docType === 'ARTICULO_CIENTIFICO';
    
    // Convert markdown to basic HTML with proper <p> tags
    let html = generatedContent
      .split(/\n\n+/)
      .map(block => {
        let text = block.trim();
        if (!text) return '';
        
        // Handle headings with indentation classes
        if (text.startsWith('### ')) {
          const content = text.substring(4);
          return isLatex 
            ? `<h3>${content}</h3>`
            : `<h3 class="ml-12 text-lg font-semibold text-slate-800 mt-6 mb-2 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-indigo-200"></span>${content}</h3>`;
        }
        if (text.startsWith('## ')) {
          const content = text.substring(3);
          return isLatex
            ? `<h2>${content}</h2>`
            : `<h2 class="ml-6 text-xl font-bold text-slate-800 mt-8 mb-3 border-l-4 border-indigo-500 pl-4 py-1 bg-indigo-50/30 rounded-r-lg">${content}</h2>`;
        }
        if (text.startsWith('# ')) {
          const content = text.substring(2);
          return isLatex
            ? `<h1>${content}</h1>`
            : `<h1 class="text-3xl font-black text-slate-900 mt-12 mb-6 text-center uppercase tracking-tight border-b-2 border-slate-900 pb-4">${content}</h1>`;
        }
        
        // Handle bold and italic
        text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        text = text.replace(/\*(.*?)\*/g, '<em>$1</em>');
        
        // Handle LaTeX equations
        // Block equations $$ ... $$
        text = text.replace(/\$\$(.*?)\$\$/gs, (match, formula) => {
          try {
            return `<div class="my-4 flex justify-center overflow-x-auto">${katex.renderToString(formula, { displayMode: true, throwOnError: false })}</div>`;
          } catch (e) {
            return `<code class="bg-slate-100 px-1 rounded text-rose-600 font-mono">${formula}</code>`;
          }
        });
        
        // Inline equations $ ... $
        text = text.replace(/\$(.*?)\$/g, (match, formula) => {
          try {
            return katex.renderToString(formula, { displayMode: false, throwOnError: false });
          } catch (e) {
            return `<code class="bg-slate-100 px-1 rounded text-rose-600 font-mono">${formula}</code>`;
          }
        });
        
        // Handle lists (basic)
        if (text.startsWith('- ') || text.startsWith('* ')) {
          const items = text.split('\n').map(item => {
            const content = item.replace(/^[-*]\s+/, '');
            return isLatex
              ? `<li>${content}</li>`
              : `<li class="ml-6 list-disc mb-1">${content}</li>`;
          }).join('');
          return isLatex ? `<ul>${items}</ul>` : `<ul class="my-4">${items}</ul>`;
        }
        
        // Wrap in <p> and replace single newlines with <br/>
        const pClass = isLatex ? '' : 'mb-4 text-justify leading-relaxed text-slate-700';
        return `<p class="${pClass}">${text.replace(/\n/g, '<br/>')}</p>`;
      })
      .join('\n');
      
    if (isAuditMode) {
      // 1. Detectar muletillas clásicas de IA (Baja Perplejidad)
      const AI_PHRASES = [
        "En resumen", "Es importante destacar", "En conclusión", "En el tejido de la sociedad", 
        "En el mundo actual", "Es crucial", "Juega un papel vital", "Cabe destacar", 
        "Es imperativo", "En última instancia", "Es fundamental", "Hoy en día", "En la actualidad",
        "Ante esta realidad", "Se plantea la necesidad", "A diferencia de", "El propósito de esta",
        "La evolución histórica", "Al contrastar", "La premisa central", "Uno de los ejes críticos",
        "Bajo la óptica", "Adicionalmente", "Existe una percepción", "La adopción de este",
        "En este contexto", "emerge como", "panorama global", "es innegable", "El presente documento"
      ];
      
      AI_PHRASES.forEach(phrase => {
        const escapedPhrase = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`(${escapedPhrase})`, 'gi');
        html = html.replace(regex, `<span class="bg-rose-200 text-rose-900 px-1 rounded cursor-help border-b-2 border-rose-400" title="Baja Perplejidad: Muletilla o conector predecible de IA.">$1</span>`);
      });

      // 2. Simular detección de Turnitin (Baja Ráfaga / Burstiness)
      // Detectar oraciones excesivamente largas y monótonas (más de 30 palabras)
      const sentences = html.split(/(?<=[.?!])\s+/);
      const processedSentences = sentences.map(sentence => {
        // Ignorar etiquetas HTML al contar palabras
        const textOnly = sentence.replace(/<[^>]*>?/gm, '');
        const wordCount = textOnly.split(/\s+/).filter(w => w.length > 0).length;
        
        if (wordCount > 35) {
          // Si la oración es muy larga, la marcamos como "Baja Ráfaga"
          return `<span class="bg-amber-100 text-amber-900 px-1 rounded cursor-help border-b-2 border-amber-400" title="Baja Ráfaga (Burstiness): Oración demasiado larga y monótona. Típico de IA. Divídela en dos.">${sentence}</span>`;
        }
        return sentence;
      });
      
      html = processedSentences.join(' ');
      // 3. Detectar voz pasiva excesiva (común en IA)
      const PASSIVE_INDICATORS = [
        "ha sido", "han sido", "fue realizado", "fueron realizados", "es considerado", 
        "son considerados", "se ha observado", "se han observado", "se puede decir",
        "es necesario mencionar", "se debe tener en cuenta"
      ];

      PASSIVE_INDICATORS.forEach(phrase => {
        const escapedPhrase = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`(${escapedPhrase})`, 'gi');
        html = html.replace(regex, `<span class="bg-blue-100 text-blue-900 px-1 rounded cursor-help border-b-2 border-blue-400" title="Voz Pasiva / Estructura Débil: La IA abusa de estas formas. Intenta usar verbos de acción más directos.">$1</span>`);
      });

    }
    return html;
  };

  return (
    <>
      <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans p-6 lg:p-10">
      <div className="max-w-[1400px] mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200">
              <BookOpen className="w-8 h-8 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight text-slate-900">Z-Gen: Redactor Académico Anti-IA</h1>
              <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">Generador de Marcos Teóricos (RAG + Humanizer)</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button 
              onClick={() => setIsHelpModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-700 rounded-xl font-bold text-xs hover:bg-blue-100 transition-all border border-blue-200 whitespace-nowrap"
              title="Manual de Uso del Módulo"
            >
              <BookOpen size={16} />
              Guía de Uso
            </button>
            {user ? (
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-xl border border-slate-200 shadow-sm">
                  {user.photoURL ? (
                    <img src={user.photoURL} alt="Profile" className="w-6 h-6 rounded-full" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-6 h-6 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-xs">
                      {user.displayName?.charAt(0) || user.email?.charAt(0) || 'U'}
                    </div>
                  )}
                  <span className="text-xs font-medium text-slate-700 max-w-[100px] truncate">
                    {user.displayName || user.email}
                  </span>
                </div>
                <button 
                  onClick={() => signOut(auth)}
                  className="px-3 py-1.5 text-xs font-bold text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Salir
                </button>
              </div>
            ) : (
              <button 
                onClick={handleLogin}
                disabled={isLoggingIn}
                className="flex items-center gap-2 px-4 py-2 bg-white text-slate-700 rounded-xl font-bold text-xs hover:bg-slate-50 transition-all border border-slate-200 shadow-sm disabled:opacity-50"
              >
                <UserCheck size={16} />
                {isLoggingIn ? 'Iniciando...' : 'Iniciar Sesión'}
              </button>
            )}
            <button 
              onClick={() => setIsFeedbackOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-amber-50 text-amber-700 rounded-xl font-bold text-xs hover:bg-amber-100 transition-all border border-amber-200"
            >
              <BrainCircuit size={16} />
              Repositorio de Estilo
              {globalFeedback.length > 0 && (
                <span className="bg-amber-500 text-white w-5 h-5 rounded-full flex items-center justify-center text-[10px]">
                  {globalFeedback.length}
                </span>
              )}
            </button>
            <button 
              onClick={handleClear}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 font-bold text-sm rounded-xl shadow-sm hover:bg-slate-50 transition-colors"
            >
              <RefreshCw size={18} className="text-slate-500" />
              Limpiar Formulario
            </button>
            <button 
              onClick={handleClearAll}
              className="flex items-center gap-2 px-4 py-2 bg-rose-50 border border-rose-200 text-rose-700 font-bold text-sm rounded-xl shadow-sm hover:bg-rose-100 transition-colors"
            >
              <Trash2 size={18} />
              Borrar Todo
            </button>
            <button 
              onClick={() => setIsLibraryOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 font-bold text-sm rounded-xl shadow-sm hover:bg-slate-50 transition-colors"
            >
              <FileText size={18} className="text-indigo-600" />
              Mis Documentos ({savedDocs.length})
            </button>
            <button 
              onClick={() => setIsPapersLibraryOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 font-bold text-sm rounded-xl shadow-sm hover:bg-slate-50 transition-colors"
            >
              <Library size={18} className="text-emerald-600" />
              Papers Guardados ({library.length})
            </button>
          </div>
        </div>

        <div className="grid lg:grid-cols-12 gap-6">
            {/* Editor de Documento - First in DOM for mobile top position */}
            <div className="lg:col-span-8 xl:col-span-6 space-y-6 order-1 xl:order-2">
              <div className="bg-white rounded-3xl shadow-sm border border-slate-200 flex flex-col h-[800px] overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-col gap-3 bg-slate-50/50">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full bg-rose-400" />
                    <div className="w-3 h-3 rounded-full bg-amber-400" />
                    <div className="w-3 h-3 rounded-full bg-emerald-400" />
                    <span className="ml-4 text-xs font-bold text-slate-400 uppercase tracking-widest hidden sm:inline-block">Editor de Documento</span>
                  </div>
                  {generatedContent && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {isEditingContent ? (
                        <div className="flex gap-2">
                          <button 
                            onClick={() => {
                              // Revert to current version content
                              const currentV = activeVersions.find(v => v.id === activeVersionId);
                              if (currentV) setGeneratedContent(currentV.content);
                              setIsEditingContent(false);
                            }}
                            className="flex items-center gap-2 px-3 py-2 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-200 transition-colors"
                          >
                            <X size={14} /> <span className="hidden sm:inline">Cancelar</span>
                          </button>
                          <button 
                            onClick={handleSaveManualEdit}
                            className="flex items-center gap-2 px-3 py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 transition-colors shadow-sm"
                          >
                            <Save size={14} /> <span className="hidden sm:inline">Guardar</span>
                          </button>
                        </div>
                      ) : (
                        <button 
                          onClick={() => setIsEditingContent(true)}
                          className="flex items-center gap-2 px-3 py-2 bg-indigo-50 text-indigo-600 border border-indigo-200 rounded-lg text-xs font-bold hover:bg-indigo-100 transition-colors"
                        >
                          <FileText size={14} /> <span className="hidden sm:inline">Editar Manualmente</span>
                        </button>
                      )}
                      
                      {originalityScore !== null && (
                        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[10px] font-bold ${originalityScore >= 90 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                          {originalityScore >= 90 ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
                          {originalityScore}%
                        </div>
                      )}
                      <div className="hidden sm:flex gap-2 text-[10px] font-bold text-slate-500 bg-white px-3 py-1.5 rounded-lg border border-slate-200">
                        <span>{generatedWordCount} pal.</span>
                        <span className="w-px h-3 bg-slate-200" />
                        <span>~{generatedPageCount} pág.</span>
                      </div>
                    </div>
                  )}
                </div>
                
                {generatedContent && (
                  <div className="flex items-center gap-3 flex-wrap">
                    {activeVersions.length > 1 && !isEditingContent && (
                      <div className="flex items-center gap-2">
                        <select 
                          value={activeVersionId || ''}
                          onChange={(e) => switchVersion(e.target.value)}
                          className="bg-white border border-slate-200 text-xs font-bold text-slate-700 rounded-lg px-3 py-2 outline-none cursor-pointer shadow-sm"
                        >
                          {activeVersions.map((v, i) => {
                            const dateStr = new Date(v.date).toLocaleString('es-CO', { 
                              timeZone: 'America/Bogota',
                              day: '2-digit', month: '2-digit', year: '2-digit', 
                              hour: '2-digit', minute: '2-digit' 
                            });
                            return (
                              <option key={v.id} value={v.id}>
                                V{i + 1} ({dateStr})
                              </option>
                            );
                          })}
                        </select>
                        
                        {activeVersions.find(v => v.id === activeVersionId)?.qualityReport && (
                          <button 
                            onClick={() => {
                              const report = activeVersions.find(v => v.id === activeVersionId)?.qualityReport;
                              if (report) setQualityReport(report);
                            }}
                            className="p-2 bg-emerald-50 text-emerald-600 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                            title="Ver Reporte de Auditoría de esta versión"
                          >
                            <ShieldCheck size={16} />
                          </button>
                        )}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 flex-wrap justify-start max-w-full overflow-x-auto pb-1 no-scrollbar mt-2 w-full">
                      {/* Grupo 1: Auditoría y Vista */}
                      <div className="flex items-center bg-slate-100 rounded-lg p-0.5 gap-0.5">
                        <button
                          onClick={() => setIsAuditMode(!isAuditMode)}
                          className={`p-1.5 rounded-md transition-colors ${isAuditMode ? 'bg-indigo-600 text-white' : 'hover:bg-slate-200 text-slate-600'}`}
                          title="Modo Auditoría (Detectar errores)"
                        >
                          <Search className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setShowDiff(!showDiff)}
                          className={`p-1.5 rounded-md transition-colors ${showDiff ? 'bg-indigo-600 text-white' : 'hover:bg-slate-200 text-slate-600'}`}
                          title="Ver Cambios / Diferencias"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        {activeVersions.find(v => v.id === activeVersionId)?.changeSummary && (
                          <button 
                            onClick={() => {
                              const element = document.getElementById('change-report-section');
                              element?.scrollIntoView({ behavior: 'smooth' });
                            }}
                            className="p-1.5 bg-indigo-50 text-indigo-600 rounded-md hover:bg-indigo-100 transition-colors"
                            title="Ver Reporte de Cambios"
                          >
                            <CheckCircle2 size={14} className="text-emerald-600" />
                          </button>
                        )}
                      </div>

                      <div className="h-6 w-px bg-slate-200 mx-0.5 hidden sm:block"></div>

                      {/* Grupo 2: Herramientas Académicas */}
                      <div className="flex items-center bg-slate-50 rounded-lg p-0.5 gap-1 border border-slate-100">
                        <button 
                          onClick={fixAPAFormatting}
                          className="flex-shrink-0 px-2 py-1.5 bg-white text-amber-700 text-[10px] font-bold rounded-md hover:bg-amber-50 transition-all flex items-center gap-1 border border-amber-100 uppercase tracking-tight shadow-sm"
                          title="Corregir formato APA (Eliminar asteriscos)"
                        >
                          <ShieldCheck size={12} />
                          <span className="hidden sm:inline">APA</span>
                        </button>
                        <button 
                          onClick={handleJuryAudit}
                          disabled={isJuryLoading}
                          className="flex-shrink-0 px-2 py-1.5 bg-white text-purple-700 text-[10px] font-bold rounded-md hover:bg-purple-50 transition-all flex items-center gap-1 border border-purple-100 uppercase tracking-tight disabled:opacity-50 shadow-sm"
                          title="Jurado Implacable (Simulador de Defensa)"
                        >
                          {isJuryLoading ? <Loader2 size={12} className="animate-spin" /> : <UserCheck size={12} />}
                          <span className="hidden sm:inline">Jurado</span>
                        </button>
                        <button 
                          onClick={handleCitationAudit}
                          disabled={isCitationLoading}
                          className="flex-shrink-0 px-2 py-1.5 bg-white text-orange-700 text-[10px] font-bold rounded-md hover:bg-orange-50 transition-all flex items-center gap-1 border border-orange-100 uppercase tracking-tight disabled:opacity-50 shadow-sm"
                          title="Auditor de Citas APA 7"
                        >
                          {isCitationLoading ? <Loader2 size={12} className="animate-spin" /> : <BookOpen size={12} />}
                          <span className="hidden sm:inline">Citas</span>
                        </button>
                        <button 
                          onClick={handleRiskAudit}
                          disabled={isRiskLoading}
                          className="flex-shrink-0 px-2 py-1.5 bg-white text-red-700 text-[10px] font-bold rounded-md hover:bg-red-50 transition-all flex items-center gap-1 border border-red-100 uppercase tracking-tight disabled:opacity-50 shadow-sm"
                          title="Analizar Riesgo de Rechazo"
                        >
                          {isRiskLoading ? <Loader2 size={12} className="animate-spin" /> : <ShieldAlert size={12} />}
                          <span className="hidden sm:inline">Riesgo</span>
                        </button>
                        <button 
                          onClick={runOriginalityScan}
                          className="flex-shrink-0 px-2 py-1.5 bg-white text-emerald-700 text-[10px] font-bold rounded-md hover:bg-emerald-50 transition-all flex items-center gap-1 border border-emerald-100 uppercase tracking-tight shadow-sm"
                          title="Escáner Anti-IA y Originalidad"
                        >
                          <BrainCircuit size={12} />
                          <span className="hidden sm:inline">Escáner</span>
                        </button>
                        <button 
                          onClick={humanizeContent}
                          disabled={isHumanizing}
                          className="flex-shrink-0 px-2 py-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-[10px] font-bold rounded-md hover:from-indigo-700 hover:to-violet-700 transition-all flex items-center gap-1 shadow-md disabled:opacity-50 uppercase tracking-tight"
                          title="Humanización Profunda (Anti-IA)"
                        >
                          <Wand2 size={12} className={isHumanizing ? 'animate-spin' : ''} />
                          <span className="hidden sm:inline">Humanizar</span>
                        </button>
                      </div>

                      <div className="h-6 w-px bg-slate-200 mx-0.5 hidden sm:block"></div>

                      {/* Grupo 3: Estructura */}
                      <div className="flex items-center bg-slate-50 rounded-lg p-0.5 gap-1 border border-slate-100">
                        <button 
                          onClick={generateTOC}
                          className="px-2 py-1.5 bg-white text-slate-700 text-[10px] font-bold rounded-md hover:bg-slate-50 transition-all flex items-center gap-1 border border-slate-200 uppercase tracking-tight shadow-sm"
                          title="Generar Tabla de Contenido"
                        >
                          <FileJson size={12} />
                          <span className="hidden sm:inline">TOC</span>
                        </button>
                        <button 
                          onClick={generateGlossary}
                          disabled={isGeneratingGlossary}
                          className="px-2 py-1.5 bg-white text-slate-700 text-[10px] font-bold rounded-md hover:bg-slate-50 transition-all flex items-center gap-1 border border-slate-200 uppercase tracking-tight disabled:opacity-50 shadow-sm"
                          title="Generar Glosario"
                        >
                          {isGeneratingGlossary ? <Loader2 size={12} className="animate-spin" /> : <BookOpen size={12} />}
                          <span className="hidden sm:inline">Glosario</span>
                        </button>
                        <button 
                          onClick={generateSummary}
                          disabled={isSummarizing}
                          className="px-2 py-1.5 bg-white text-slate-700 text-[10px] font-bold rounded-md hover:bg-slate-50 transition-all flex items-center gap-1 border border-slate-200 uppercase tracking-tight disabled:opacity-50 shadow-sm"
                          title="Generar Resumen"
                        >
                          {isSummarizing ? <Loader2 size={12} className="animate-spin" /> : <FileType size={12} />}
                          <span className="hidden sm:inline">Resumen</span>
                        </button>
                      </div>

                      <div className="h-6 w-px bg-slate-200 mx-0.5 hidden sm:block"></div>

                      {/* Grupo 4: Control y Exportación */}
                      <div className="flex items-center bg-slate-100 rounded-lg p-0.5 gap-1">
                        <button
                          onClick={handleFreeze}
                          disabled={isFreezing}
                          className={`p-1.5 rounded-md transition-colors ${isFreezing ? 'bg-cyan-600 text-white' : 'hover:bg-slate-200 text-cyan-700'}`}
                          title="Congelar Contexto para Coherencia"
                        >
                          {isFreezing ? <Loader2 size={14} className="animate-spin" /> : <Snowflake size={14} />}
                        </button>
                        <button
                          onClick={() => setIsConfirmClearOpen(true)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                          title="Limpiar Documento"
                        >
                          <Trash2 size={14} />
                        </button>
                        <button 
                          onClick={handleExportWord}
                          className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                          title="Exportar a Word"
                        >
                          <Download size={14} />
                        </button>
                        <button 
                          onClick={handleExportPdf}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                          title="Exportar a PDF"
                        >
                          <Download size={14} />
                        </button>
                        <button
                          onClick={handleCopy}
                          className="p-1.5 text-slate-600 hover:bg-slate-200 rounded-md transition-colors"
                          title="Copiar al Portapapeles"
                        >
                          <Copy size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex-1 p-8 overflow-y-auto bg-[#fdfdfc] custom-scrollbar relative" onMouseUp={handleTextSelection}>
                {selectionCoords && !isRewriteModalOpen && (
                  <div 
                    className="fixed z-50 transform -translate-x-1/2 -translate-y-full pb-2"
                    style={{ left: selectionCoords.x, top: selectionCoords.y }}
                  >
                    <div className="flex gap-2">
                      <button 
                        onClick={() => setIsRewriteModalOpen(true)}
                        className="bg-indigo-600 text-white px-3 py-1.5 rounded-lg shadow-xl text-xs font-bold flex items-center gap-2 hover:bg-indigo-500 animate-in fade-in slide-in-from-bottom-2"
                      >
                        <Wand2 size={14} />
                        Reescribir
                      </button>
                      <button 
                        onClick={handleGenerateTable}
                        disabled={isGeneratingTable}
                        className="bg-emerald-600 text-white px-3 py-1.5 rounded-lg shadow-xl text-xs font-bold flex items-center gap-2 hover:bg-emerald-500 animate-in fade-in slide-in-from-bottom-2 disabled:opacity-50"
                      >
                        {isGeneratingTable ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} />}
                        Convertir a Tabla
                      </button>
                    </div>
                  </div>
                )}
                {isRewriteModalOpen && (
                  <div className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
                      <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                          <Wand2 size={16} className="text-indigo-600" />
                          Reescribir Selección
                        </h3>
                        <button onClick={() => { setIsRewriteModalOpen(false); setSelectionCoords(null); }} className="text-slate-400 hover:text-slate-600">
                          <X size={16} />
                        </button>
                      </div>
                      <div className="p-6 space-y-4">
                        <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs text-slate-600 italic max-h-32 overflow-y-auto">
                          "{selectedText}"
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Instrucción de cambio</label>
                          <input 
                            type="text"
                            value={rewriteInstruction}
                            onChange={(e) => setRewriteInstruction(e.target.value)}
                            placeholder="Ej: Hazlo más técnico, resume esto, cambia el tono..."
                            className="w-full bg-white border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none"
                            autoFocus
                          />
                        </div>
                        <button 
                          onClick={handleRewrite}
                          disabled={isRewriting || !rewriteInstruction.trim()}
                          className="w-full py-3 bg-indigo-600 text-white font-bold text-sm rounded-xl hover:bg-indigo-500 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          {isRewriting ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />}
                          Aplicar Cambio
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                {isGenerating && !generatedContent ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 backdrop-blur-sm z-10">
                    <div className="w-16 h-16 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin mb-6" />
                    <div className="space-y-3 w-64">
                      {steps.map((step, idx) => (
                        <div key={idx} className={`flex items-center gap-3 text-xs font-medium transition-all duration-500 ${idx === generationStep ? 'text-indigo-600 scale-105' : idx < generationStep ? 'text-emerald-500' : 'text-slate-300'}`}>
                          {idx < generationStep ? <CheckCircle2 size={16} /> : idx === generationStep ? <Loader2 size={16} className="animate-spin" /> : <div className="w-4 h-4 rounded-full border-2 border-slate-200" />}
                          {step}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : generatedContent ? (
                  <div className="max-w-3xl mx-auto pb-12">
                    {/* Turnitin Score Badge */}
                    {originalityScore > 0 && (
                      <div className="flex justify-center mb-6">
                        <div className={`flex items-center gap-3 px-4 py-2 rounded-full border shadow-sm ${
                          (100 - originalityScore) < 20 ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 
                          (100 - originalityScore) < 40 ? 'bg-amber-50 border-amber-200 text-amber-700' : 
                          'bg-rose-50 border-rose-200 text-rose-700'
                        }`}>
                          <ShieldCheck size={18} />
                          <span className="text-sm font-bold uppercase tracking-wider">
                            Índice de Similitud Turnitin: {100 - originalityScore}%
                          </span>
                        </div>
                      </div>
                    )}
                    
                    {/* Simulated Content Page */}
                    <div className="bg-white shadow-sm border border-slate-200 p-12 min-h-[800px]">
                      <div className={docType === 'ARTICULO_CIENTIFICO' ? 'latex-style' : ''}>
                        <h1 className={docType === 'ARTICULO_CIENTIFICO' ? '' : 'text-2xl font-bold text-slate-900 text-center mb-4 leading-snug'}>
                          {displayTitle}
                        </h1>
                        {author && (
                          <p className={docType === 'ARTICULO_CIENTIFICO' ? 'text-center mb-8' : 'text-md text-slate-600 text-center mb-8'}>
                            {author}
                          </p>
                        )}
                        <div className={docType === 'ARTICULO_CIENTIFICO' ? '' : 'prose prose-slate prose-p:leading-relaxed prose-p:text-justify prose-headings:font-bold prose-a:text-indigo-600 max-w-none'}>
                          {isEditingContent ? (
                            <textarea
                              value={generatedContent}
                              onChange={(e) => setGeneratedContent(e.target.value)}
                              className="w-full h-[600px] p-4 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none resize-y"
                              placeholder="Edita el contenido en formato Markdown aquí..."
                            />
                          ) : showDiff ? (
                            renderDiffContent()
                          ) : (
                            <div dangerouslySetInnerHTML={{ __html: getDisplayContent() }} />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400">
                    <BookOpen size={48} className="mb-4 opacity-20" />
                    <p className="text-sm font-medium">El documento generado aparecerá aquí.</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 xl:col-span-3 space-y-6 order-2 xl:order-1">
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest mb-4 flex items-center gap-2">
                <Settings size={16} className="text-indigo-500" />
                Configuración del Documento
              </h3>

              <div className="mb-6 p-4 bg-emerald-50 rounded-2xl border border-emerald-100 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-[10px] font-black text-emerald-700 uppercase tracking-widest flex items-center gap-2">
                    <Briefcase size={14} />
                    Cargar desde Trabajo Activo
                  </h4>
                  <button 
                    onClick={fetchActiveTasks}
                    disabled={isLoadingTasks}
                    className="p-1 text-emerald-600 hover:bg-emerald-100 rounded-lg transition-all"
                    title="Actualizar trabajos"
                  >
                    <RefreshCw size={12} className={isLoadingTasks ? 'animate-spin' : ''} />
                  </button>
                </div>
                <select
                  value={selectedTaskId}
                  onChange={(e) => {
                    setSelectedTaskId(e.target.value);
                    if (e.target.value) loadFromTask(e.target.value);
                  }}
                  className="w-full bg-white border border-emerald-200 rounded-xl p-2 text-xs text-slate-700 outline-none focus:ring-2 ring-emerald-500"
                >
                  <option value="">-- Seleccionar Trabajo --</option>
                  {activeTasks.map(task => (
                    <option key={task.id} value={task.id}>
                      {task.title || task.emailSubject || 'Sin título'} ({new Date(task.createdAt).toLocaleDateString()})
                    </option>
                  ))}
                </select>
              </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Tipo de Documento</label>
                  <select 
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as keyof typeof DOC_TYPES)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none"
                  >
                    {Object.entries(DOC_TYPES).map(([key, value]) => (
                      <option key={key} value={key}>{value.name}</option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-slate-400 italic">{DOC_TYPES[docType].description}</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Nivel Académico</label>
                  <select 
                    value={academicLevel}
                    onChange={(e) => setAcademicLevel(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none"
                  >
                    <option value="Pregrado">Pregrado</option>
                    <option value="Maestría">Maestría</option>
                    <option value="Doctorado">Doctorado</option>
                    <option value="Postdoctorado">Postdoctorado</option>
                  </select>
                </div>

                {docType === 'CUENTA_COBRO' && (
                  <div className="bg-indigo-50 p-4 rounded-2xl border border-indigo-100 space-y-3">
                    <h4 className="text-[10px] font-black text-indigo-700 uppercase tracking-widest flex items-center gap-2">
                      <FileJson size={14} />
                      Datos de Facturación (Anexo Colombia)
                    </h4>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-indigo-600 uppercase mb-1">Monto USD</label>
                        <input 
                          type="number" 
                          value={invoicingData.usdAmount}
                          onChange={(e) => setInvoicingData({...invoicingData, usdAmount: e.target.value})}
                          placeholder="Ej: 500"
                          className="w-full bg-white border border-indigo-200 rounded-lg p-2 text-xs text-slate-700 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-indigo-600 uppercase mb-1">TRM (COP)</label>
                        <input 
                          type="number" 
                          value={invoicingData.trm}
                          onChange={(e) => setInvoicingData({...invoicingData, trm: e.target.value})}
                          placeholder="Ej: 3950"
                          className="w-full bg-white border border-indigo-200 rounded-lg p-2 text-xs text-slate-700 outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-indigo-600 uppercase mb-1">Concepto / OT</label>
                      <input 
                        type="text" 
                        value={invoicingData.concept}
                        onChange={(e) => setInvoicingData({...invoicingData, concept: e.target.value})}
                        placeholder="Ej: OT #12345 - Entrega 1"
                        className="w-full bg-white border border-indigo-200 rounded-lg p-2 text-xs text-slate-700 outline-none"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Tema de Investigación / Contexto</label>
                    <textarea 
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="Ej: Impacto de la Inteligencia Artificial en la Gestión de Proyectos..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none resize-none h-20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Título Exacto (Opcional)</label>
                    <textarea 
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="Si lo dejas en blanco, la IA creará uno adecuado"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none resize-none h-20"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Autor (Opcional)</label>
                    <input 
                      type="text" 
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="Ej: Juan Pérez"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-2">País (Opcional)</label>
                    <input 
                      type="text" 
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder="Ej: Colombia"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Nº Palabras (Opc.)</label>
                    <input 
                      type="number" 
                      value={wordCount}
                      onChange={(e) => setWordCount(e.target.value)}
                      placeholder="Ej: 1200"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Nº Páginas (Opc.)</label>
                    <input 
                      type="number" 
                      min="1"
                      max="500"
                      value={pageCount}
                      onChange={(e) => setPageCount(e.target.value)}
                      placeholder="Ej: 500"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none"
                    />
                  </div>
                </div>

                {parseInt(pageCount) > 20 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                    <p className="text-xs text-amber-700 font-medium leading-relaxed">
                      <strong>Aviso para documentos extensos:</strong> La IA tiene un límite máximo de palabras por respuesta (aprox. 15-20 páginas de un tirón). Para un documento de {pageCount} páginas, la IA generará una <strong>estructura maestra exhaustiva</strong> y los primeros capítulos. Usa el panel de "Observaciones" para pedirle a la IA que expanda los siguientes capítulos uno por uno.
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Tamaño de Impresión</label>
                  <select 
                    value={pageSize}
                    onChange={(e) => setPageSize(e.target.value as keyof typeof PAGE_SIZES)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none"
                  >
                    {Object.entries(PAGE_SIZES).map(([key, data]) => (
                      <option key={key} value={key}>{data.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Requisitos Específicos (Opcional)</label>
                  <textarea 
                    value={customRequirements}
                    onChange={(e) => setCustomRequirements(e.target.value)}
                    placeholder="Ej: Redactar en primera persona plural, usar fuente Arial 12, citar a Foucault, etc..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-indigo-500 outline-none resize-none h-24"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Base de Conocimiento (RAG)</label>
                  <div className="flex flex-col gap-3">
                    <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center hover:bg-slate-50 transition-colors relative">
                      <input 
                        type="file" 
                        multiple 
                        onChange={handleFileUpload}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        accept=".pdf,.doc,.docx,.txt,.zip"
                        title="Haz clic para subir archivos"
                      />
                      <UploadCloud className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                      <p className="text-xs font-medium text-slate-600">
                        Sube tus PDFs o TXT locales
                      </p>
                    </div>

                    <button
                      onClick={() => setIsCallSummariesModalOpen(true)}
                      className="w-full border border-rose-200 bg-rose-50 rounded-xl p-4 flex flex-col items-center justify-center text-center hover:bg-rose-100 transition-colors"
                    >
                      <Mic className="text-rose-500 mb-2" size={24} />
                      <p className="text-xs font-bold text-rose-700">
                        Importar Resumen de Reunión
                      </p>
                    </button>

                    {isDriveConnected && (
                      <button
                        onClick={handleImportFromDrive}
                        disabled={isImportingDrive}
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl p-4 flex flex-col items-center justify-center text-center hover:bg-slate-100 transition-colors disabled:opacity-50"
                      >
                        {isImportingDrive ? (
                          <Loader2 className="text-indigo-600 animate-spin mb-2" size={24} />
                        ) : (
                          <Cloud className="text-indigo-600 mb-2" size={24} />
                        )}
                        <p className="text-xs font-medium text-slate-700">
                          {isImportingDrive ? 'Importando...' : 'Importar de Google Drive'}
                        </p>
                        <p className="text-[10px] text-slate-500 mt-1">Carpeta "redaccion de documentos"</p>
                      </button>
                    )}

                    {(files.length > 0 || driveFiles.length > 0) && (
                      <div className="mt-3 text-left bg-indigo-50 p-3 rounded-lg flex flex-col gap-1">
                        <p className="text-[10px] font-bold text-indigo-700 uppercase">Archivos RAG en memoria:</p>
                        {files.map((f, i) => (
                          <div key={`local-${i}`} className="text-xs text-indigo-900 flex items-center justify-between gap-1 bg-white/50 p-1 rounded">
                            <div className="flex items-center gap-1 truncate">
                              <FileText size={12} className="shrink-0" /> 
                              <span className="truncate">{f.name}</span>
                            </div>
                            <button onClick={() => removeFile(i)} className="text-red-500 hover:text-red-700 shrink-0 p-1">✕</button>
                          </div>
                        ))}
                        {driveFiles.map((f, i) => (
                          <div key={`drive-${i}`} className="text-xs text-blue-900 flex items-center justify-between gap-1 bg-white/50 p-1 rounded">
                            <div className="flex items-center gap-1 truncate">
                              <Cloud size={12} className="shrink-0" /> 
                              <span className="truncate">{f.name}</span>
                            </div>
                            <button onClick={() => removeDriveFile(i)} className="text-red-500 hover:text-red-700 shrink-0 p-1">✕</button>
                          </div>
                        ))}
                        
                        <button
                          onClick={() => setIsSourceChatOpen(true)}
                          className="mt-2 w-full py-2 bg-indigo-100 text-indigo-700 rounded-lg font-bold text-xs hover:bg-indigo-200 transition-colors flex items-center justify-center gap-2"
                        >
                          <MessageSquare size={14} /> Chatear con mis fuentes
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Search & Library */}
                <div className="bg-indigo-50/50 p-4 rounded-xl border border-indigo-100">
                  <label className="block text-xs font-bold text-indigo-800 uppercase mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Search size={14} /> Buscador de Papers
                    </div>
                    <select 
                      value={searchEngine}
                      onChange={(e) => setSearchEngine(e.target.value as any)}
                      className="text-[10px] bg-white border border-indigo-200 rounded px-1 py-0.5 outline-none text-indigo-700"
                    >
                      <option value="openalex">OpenAlex (General / Más estable)</option>
                      <option value="semanticscholar">Semantic Scholar (Ingeniería/CS)</option>
                      <option value="arxiv">arXiv (Preprints / Técnica / Física)</option>
                      <option value="crossref">Crossref (Multidisciplinario)</option>
                      <option value="doaj">DOAJ (Open Access Journals)</option>
                      <option value="pubmed">PubMed (Medicina/Ciencias de la Vida)</option>
                      <option value="europepmc">Europe PMC (Ciencias de la Vida)</option>
                      <option value="plos">PLOS (Ciencia Abierta)</option>
                      <option value="hal">HAL (Archivo Abierto Multidisciplinario)</option>
                      <option value="dblp">DBLP (Ciencias de la Computación)</option>
                    </select>
                  </label>
                  <div className="flex gap-2 mb-3">
                    <input 
                      type="text" 
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Ej. Advanced Work Packaging"
                      className="flex-1 bg-white border border-indigo-200 rounded-lg px-3 py-2 text-xs focus:ring-2 ring-indigo-500 outline-none"
                      onKeyDown={(e) => e.key === 'Enter' && handleSearchPapers()}
                    />
                    <button 
                      onClick={handleSearchPapers}
                      disabled={isSearching || !searchQuery.trim()}
                      className="bg-indigo-600 text-white px-3 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
                      title="Buscar Papers"
                    >
                      {isSearching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                    </button>
                    {searchQuery && (
                      <button 
                        onClick={() => { setSearchQuery(''); setSearchResults([]); }}
                        className="bg-slate-200 text-slate-600 px-3 py-2 rounded-lg hover:bg-slate-300 transition-colors"
                        title="Limpiar Búsqueda"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  
                  {searchError && (
                    <div className="bg-red-50 text-red-600 p-2 rounded text-xs mb-3 border border-red-100 flex items-start gap-2">
                      <AlertCircle size={14} className="shrink-0 mt-0.5" />
                      <p>{searchError}</p>
                    </div>
                  )}
                  
                  {searchResults.length > 0 ? (
                    <div className="space-y-2 mb-4 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                      {searchResults.map((res) => {
                        const inLibrary = library.some(r => r.id === res.id);
                        return (
                          <div key={res.id} className="bg-white p-2 rounded border border-indigo-100 text-xs relative group">
                            <p className="font-bold text-indigo-900 pr-6 leading-tight">{res.title}</p>
                            <p className="text-slate-500 mt-1 truncate">{res.authors} ({res.year})</p>
                            <button 
                              onClick={() => inLibrary ? removeFromLibrary(res.id) : addToLibrary(res)}
                              className={`absolute top-2 right-2 p-1 rounded ${inLibrary ? 'text-emerald-600 hover:bg-emerald-50' : 'text-slate-400 hover:bg-slate-100 hover:text-indigo-600'}`}
                              title={inLibrary ? "Quitar de mi biblioteca" : "Añadir a mi biblioteca"}
                            >
                              {inLibrary ? <BookmarkMinus size={14} /> : <BookmarkPlus size={14} />}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : searchQuery && !isSearching && (
                    <div className="bg-white/50 border border-indigo-100 p-3 rounded-lg text-center mb-3">
                      <p className="text-[10px] text-indigo-600 italic">
                        No se encontraron resultados para tu búsqueda. Prueba con otros términos o cambia el buscador.
                      </p>
                    </div>
                  )}

                  <div className="mt-4 pt-4 border-t border-indigo-200 flex items-center justify-between">
                    <label className="text-[10px] font-bold text-emerald-700 uppercase flex items-center gap-1">
                      <Library size={12} /> Papers Guardados ({library.length})
                    </label>
                    <button 
                      onClick={() => setIsPapersLibraryOpen(true)}
                      className="text-[10px] text-indigo-600 font-bold hover:underline"
                    >
                      Ver Biblioteca Completa
                    </button>
                  </div>
                    
                    {library.length > 0 ? (
                      <div className="space-y-1 max-h-32 overflow-y-auto custom-scrollbar pr-1">
                        {library.map((ref) => (
                          <div key={ref.id} className="flex items-center justify-between bg-white p-1.5 rounded border border-emerald-100 text-[10px]">
                            <span className="truncate flex-1 font-medium text-emerald-900">{ref.title}</span>
                            <button onClick={() => removeFromLibrary(ref.id)} className="text-red-400 hover:text-red-600 ml-2">✕</button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="bg-white/50 border border-emerald-100 p-3 rounded-lg text-center">
                        <p className="text-[10px] text-emerald-600 italic">
                          Aún no has guardado ningún paper. Busca arriba y haz clic en el ícono "+" para añadirlos aquí.
                        </p>
                      </div>
                    )}
                    
                    <p className="text-[10px] text-emerald-600 mt-2 italic">
                      * Estos papers se incluirán automáticamente en el contexto de la IA.
                    </p>
                  </div>
                </div>

                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <CheckCircle2 size={14} className="text-emerald-500" /> Análisis Profundo (Investigador Humano)
                  </div>
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <CheckCircle2 size={14} className="text-emerald-500" /> Normas APA 7ª Edición
                  </div>
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <UserCheck size={14} className="text-emerald-500" /> Redacción en 3ra persona
                  </div>
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <BrainCircuit size={14} className="text-emerald-500" /> Filtro Anti-IA y Anti-Plagio
                  </div>
                </div>

                {blueprint && (
                  <div className="bg-slate-900 rounded-2xl p-5 border border-slate-800 shadow-2xl space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
                    <div className="flex items-center justify-between">
                      <h4 className="text-[10px] font-black text-indigo-400 uppercase tracking-widest flex items-center gap-2">
                        <BrainCircuit size={14} />
                        Pipeline de Producción Atómica
                      </h4>
                      <span className="text-[10px] font-bold text-slate-500">
                        {blueprint.sections.filter(s => s.status === 'completed').length} / {blueprint.sections.length} Secciones
                      </span>
                    </div>
                    
                    <div className="space-y-2">
                      {blueprint.sections.map((section, idx) => (
                        <div key={section.id} className="flex items-center gap-3 bg-slate-800/50 p-2 rounded-lg border border-slate-700/50 group">
                          <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                            section.status === 'completed' ? 'bg-emerald-500 text-white' : 
                            section.status === 'drafting' ? 'bg-indigo-500 text-white animate-pulse' : 
                            'bg-slate-700 text-slate-400'
                          }`}>
                            {section.status === 'completed' ? '✓' : idx + 1}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className={`text-[11px] font-bold truncate ${
                              section.status === 'completed' ? 'text-slate-300' : 
                              section.status === 'drafting' ? 'text-indigo-300' : 
                              'text-slate-500'
                            }`}>
                              {section.title}
                            </p>
                            {section.status === 'drafting' && (
                              <div className="h-1 bg-slate-700 rounded-full mt-1 overflow-hidden">
                                <div className="h-full bg-indigo-500 animate-progress-indeterminate"></div>
                              </div>
                            )}
                          </div>
                          
                          {section.status === 'pending' && !isGenerating && (
                            <button 
                              onClick={() => generateSingleSection(section.id)}
                              className="opacity-0 group-hover:opacity-100 p-1 bg-indigo-600 text-white rounded hover:bg-indigo-500 transition-all"
                              title="Generar esta sección"
                            >
                              <Wand2 size={10} />
                            </button>
                          )}

                          <span className="text-[9px] font-mono text-slate-500 uppercase tracking-tighter">
                            {section.minWords}w
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {error && (
                  <div className="p-3 bg-red-50 text-red-600 text-xs font-medium rounded-lg flex flex-col gap-2 border border-red-100">
                    <div className="flex items-start gap-2">
                      <AlertCircle size={14} className="shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                    {error.includes('Cuota') && (
                      <div className="flex flex-col gap-2 mt-1">
                        <button 
                          onClick={() => { setError(null); startOrResumeGeneration(); }}
                          className="text-[10px] font-bold uppercase tracking-widest text-red-700 hover:text-red-900 flex items-center gap-1 self-start"
                        >
                          <RefreshCw size={10} /> Reintentar ahora
                        </button>
                        <button 
                          onClick={async () => { 
                            if (window.aistudio?.openSelectKey) {
                              await window.aistudio.openSelectKey();
                              setError(null);
                            }
                          }}
                          className="text-[10px] font-bold uppercase tracking-widest text-indigo-700 hover:text-indigo-900 flex items-center gap-1 self-start"
                        >
                          <Settings size={10} /> Usar mi propia API Key (Sin límites)
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {qualityReport && (
                  <div className={`rounded-2xl p-5 border shadow-sm space-y-4 ${
                    qualityReport.riskLevel === 'low' ? 'bg-emerald-50 border-emerald-100' :
                    qualityReport.riskLevel === 'medium' ? 'bg-amber-50 border-amber-100' :
                    'bg-red-50 border-red-100'
                  }`}>
                    <div className="flex items-center justify-between">
                      <h4 className={`text-[10px] font-black uppercase tracking-widest flex items-center gap-2 ${
                        qualityReport.riskLevel === 'low' ? 'text-emerald-700' :
                        qualityReport.riskLevel === 'medium' ? 'text-amber-700' :
                        'text-red-700'
                      }`}>
                        <ShieldCheck size={14} />
                        Auditoría de Calidad Pre-Entrega
                      </h4>
                      <div className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        qualityReport.riskLevel === 'low' ? 'bg-emerald-200 text-emerald-800' :
                        qualityReport.riskLevel === 'medium' ? 'bg-amber-200 text-amber-800' :
                        'bg-red-200 text-red-800'
                      }`}>
                        Riesgo {qualityReport.riskLevel === 'low' ? 'Bajo' : qualityReport.riskLevel === 'medium' ? 'Medio' : 'Alto'}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div className="bg-white/50 p-2 rounded-lg text-center">
                        <p className="text-[9px] font-bold text-slate-500 uppercase">Score Global</p>
                        <p className="text-lg font-black text-slate-800">{qualityReport.score}/100</p>
                      </div>
                      <div className="bg-white/50 p-2 rounded-lg text-center">
                        <p className="text-[9px] font-bold text-slate-500 uppercase">Densidad APA</p>
                        <p className="text-xs font-bold text-slate-700 mt-1">{qualityReport.apaDensity}</p>
                      </div>
                      <div className="bg-white/50 p-2 rounded-lg text-center">
                        <p className="text-[9px] font-bold text-slate-500 uppercase">Originalidad</p>
                        <p className="text-lg font-black text-slate-800">{qualityReport.originalityScore}%</p>
                      </div>
                    </div>

                    {qualityReport.forbiddenTermsFound.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-[9px] font-bold text-red-600 uppercase">AI-isms Detectados:</p>
                        <div className="flex flex-wrap gap-1">
                          {qualityReport.forbiddenTermsFound.map((term, i) => (
                            <span key={i} className="bg-red-100 text-red-700 text-[9px] px-1.5 py-0.5 rounded border border-red-200">
                              {term}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1">
                      <p className="text-[9px] font-bold text-slate-600 uppercase">Sugerencias de Mejora:</p>
                      <ul className="space-y-0.5">
                        {qualityReport.improvementSuggestions.map((sug, i) => (
                          <li key={i} className="text-[10px] text-slate-700 flex items-start gap-2">
                            <span className="text-indigo-500 mt-0.5">•</span> {sug}
                          </li>
                        ))}
                      </ul>
                    </div>

                    {qualityReport.requirementsValidation && (
                      <div className="pt-3 border-t border-slate-200/50 space-y-2">
                        <p className="text-[9px] font-bold text-slate-600 uppercase flex items-center gap-2">
                          <CheckCircle2 size={10} className="text-indigo-500" />
                          Validación de Requisitos Iniciales:
                        </p>
                        <div className="grid grid-cols-1 gap-2">
                          <div className="flex items-center justify-between bg-white/40 p-2 rounded-lg border border-slate-200/30">
                            <span className="text-[10px] text-slate-600">Extensión (10 páginas)</span>
                            <span className={`text-[10px] font-bold ${qualityReport.requirementsValidation.initialRequirementsStatus === 'passed' ? 'text-emerald-600' : 'text-amber-600'}`}>
                              {qualityReport.requirementsValidation.lengthCheck}
                            </span>
                          </div>
                          <div className="flex items-center justify-between bg-white/40 p-2 rounded-lg border border-slate-200/30">
                            <span className="text-[10px] text-slate-600">Estructura IMRyD</span>
                            <span className="text-[10px] font-bold text-indigo-600">
                              {qualityReport.requirementsValidation.structureCheck}
                            </span>
                          </div>
                          <div className="flex items-center justify-between bg-white/40 p-2 rounded-lg border border-slate-200/30">
                            <span className="text-[10px] text-slate-600">Aspecto LaTeX</span>
                            <span className="text-[10px] font-bold text-indigo-600">
                              {qualityReport.requirementsValidation.latexCheck}
                            </span>
                          </div>
                          <div className="flex items-center justify-between bg-white/40 p-2 rounded-lg border border-slate-200/30">
                            <span className="text-[10px] text-slate-600">Uso de RAG (Documentos Base)</span>
                            <span className="text-[10px] font-bold text-indigo-600">
                              {qualityReport.requirementsValidation.ragUsage}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="mb-4">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2">
                    Modelo de Inteligencia Artificial
                  </label>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value as any)}
                    className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                  >
                    <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro (Mayor calidad, límite estricto)</option>
                    <option value="gemini-3-flash-preview">Gemini 3 Flash (Más rápido, límite amplio)</option>
                  </select>
                </div>

                <div className="flex gap-2">
                  <button 
                    onClick={startOrResumeGeneration}
                    disabled={isGenerating}
                    className="flex-1 py-4 bg-indigo-600 text-white rounded-xl font-black text-sm hover:bg-indigo-500 transition-all shadow-lg shadow-indigo-900/20 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isGenerating ? <Loader2 size={18} className="animate-spin" /> : (isPaused || (blueprint && blueprint.sections.some(s => s.status !== 'completed'))) ? <RefreshCw size={18} /> : <ShieldCheck size={18} />}
                    {isGenerating ? 'PROCESANDO...' : (isPaused || (blueprint && blueprint.sections.some(s => s.status !== 'completed'))) ? 'CONTINUAR GENERACIÓN' : 'GENERAR DOCUMENTO BASE'}
                  </button>
                  {isGenerating && (
                    <button
                      onClick={cancelGeneration}
                      className="px-6 py-4 bg-red-100 text-red-600 rounded-xl font-black text-sm hover:bg-red-200 transition-all shadow-sm flex items-center justify-center gap-2"
                      title="Cancelar generación"
                    >
                      <X size={18} />
                    </button>
                  )}
                </div>
              </div>


              </div>
            </div>

            {/* Change Report Section moved here */}
            {activeVersions.find(v => v.id === activeVersionId)?.observationUsed && (
              <div id="change-report-section" className="mt-6 pt-6 border-t border-slate-100 scroll-mt-20">
                <div className="bg-slate-50 rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                  <div className="p-4 border-b border-slate-200/50">
                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-2">
                      <MessageSquare size={12} /> Comentario de la Revisión
                    </h4>
                    <p className="text-xs text-slate-600 italic leading-relaxed">
                      "{activeVersions.find(v => v.id === activeVersionId)?.observationUsed}"
                    </p>
                  </div>

                  {activeVersions.find(v => v.id === activeVersionId)?.changeSummary && (
                    <div className="p-4 bg-indigo-50/50">
                      <h4 className="text-[10px] font-black text-indigo-700 uppercase tracking-widest mb-2 flex items-center gap-2">
                        <CheckCircle2 size={12} className="text-emerald-600" /> Respuesta: Cómo se atendió
                      </h4>
                      <div className="text-xs text-indigo-900 leading-relaxed whitespace-pre-wrap font-medium">
                        {activeVersions.find(v => v.id === activeVersionId)?.changeSummary}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Continuar / Expandir */}
          {activeDocId && (
            <div className="lg:col-span-12 xl:col-span-3 space-y-6 order-3 xl:order-3">
              {/* Observaciones y Correcciones as a separate card */}
              <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
                  <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest mb-4 flex items-center gap-2">
                    <MessageSquare size={16} className="text-indigo-600" />
                    Observaciones y Correcciones
                  </h3>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-2">Comentarios del Tutor / Cliente</label>
                      <textarea 
                        value={observations}
                        onChange={(e) => setObservations(e.target.value)}
                        placeholder="Ej: Ampliar la sección de IA..."
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 focus:ring-2 ring-indigo-500 outline-none resize-none h-24"
                      />
                    </div>

                    {observationFiles.length > 0 && (
                      <div className="p-3 bg-amber-50 border border-amber-100 rounded-xl">
                        <p className="text-[9px] font-bold text-amber-700 uppercase mb-1">Archivos Cargados:</p>
                        <ul className="space-y-1">
                          {observationFiles.map((f, i) => (
                            <li key={i} className="text-[9px] text-amber-800 flex items-center gap-2 truncate">
                              <FileText size={10} className="shrink-0" /> <span className="truncate">{f.name}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="space-y-2">
                      <label className="block text-[10px] font-bold text-slate-500 uppercase">Subir archivo (Word/Texto)</label>
                      <label className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-dashed border-slate-300 text-slate-500 rounded-lg text-[10px] font-bold hover:border-indigo-400 hover:text-indigo-600 cursor-pointer transition-all">
                        <UploadCloud size={14} />
                        Adjuntar Revisión
                        <input 
                          type="file" 
                          style={{ display: 'none' }}
                          accept=".docx,.txt,.zip"
                          onChange={async (e) => {
                            if (e.target.files && e.target.files.length > 0) {
                              const selectedFiles = Array.from(e.target.files);
                              let newFiles: File[] = [];
                              let allExtractedComments = "";
                              for (const file of selectedFiles) {
                                if (file.name.toLowerCase().endsWith('.zip')) {
                                  try {
                                    const arrayBuffer = await file.arrayBuffer();
                                    const zip = await JSZip.loadAsync(arrayBuffer);
                                    for (const [filename, zipEntry] of Object.entries(zip.files)) {
                                      if (!zipEntry.dir) {
                                        const lowerName = filename.toLowerCase();
                                        if (lowerName.endsWith('.docx') || lowerName.endsWith('.txt')) {
                                          const blob = await zipEntry.async('blob');
                                          const extractedFile = new File([blob], filename, { type: blob.type });
                                          newFiles.push(extractedFile);
                                          if (lowerName.endsWith('.docx')) {
                                            const comments = await extractCommentsFromDocx(extractedFile);
                                            if (comments) allExtractedComments += `\n[DE: ${filename}]${comments}`;
                                          } else if (lowerName.endsWith('.txt')) {
                                            const text = await extractedFile.text();
                                            allExtractedComments += `\n[DE: ${filename}]\n${text}`;
                                          }
                                        }
                                      }
                                    }
                                  } catch (err) {
                                    setError("Error al extraer ZIP.");
                                  }
                                } else {
                                  newFiles.push(file);
                                  if (file.name.toLowerCase().endsWith('.docx')) {
                                    const comments = await extractCommentsFromDocx(file);
                                    if (comments) allExtractedComments += `\n[DE: ${file.name}]${comments}`;
                                  } else if (file.name.toLowerCase().endsWith('.txt')) {
                                    const text = await file.text();
                                    allExtractedComments += `\n[DE: ${file.name}]\n${text}`;
                                  }
                                }
                              }
                              setObservationFiles(prev => [...prev, ...newFiles]);
                              if (allExtractedComments) setObservations(prev => (prev ? prev + "\n" + allExtractedComments : allExtractedComments));
                              e.target.value = '';
                            }
                          }}
                          multiple
                        />
                      </label>
                    </div>

                    <button 
                      onClick={applyObservations}
                      disabled={isGenerating || (!observations.trim() && observationFiles.length === 0)}
                      className="w-full py-3 bg-slate-900 text-white rounded-xl font-bold text-xs hover:bg-slate-800 transition-all shadow-lg disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                      Aplicar Revisión
                    </button>
                  </div>
                </div>

              <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
                <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest mb-4 flex items-center gap-2">
                  <PlusCircle size={18} className="text-emerald-600" />
                  Continuar / Expandir Documento
                </h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Instrucciones para la nueva sección</label>
                    <textarea 
                      value={expandInstructions}
                      onChange={(e) => setExpandInstructions(e.target.value)}
                      placeholder="Ej: Ahora, redacta el Capítulo 2 sobre el marco legal, basándote en los documentos adjuntos..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-700 focus:ring-2 ring-emerald-500 outline-none resize-none h-28"
                    />
                  </div>
                  <button 
                    onClick={handleExpand}
                    disabled={isExpanding || !expandInstructions.trim()}
                    className="w-full py-3 bg-emerald-600 text-white rounded-xl font-bold text-sm hover:bg-emerald-500 transition-all shadow-lg shadow-emerald-900/20 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isExpanding ? <Loader2 size={16} className="animate-spin" /> : <PlusCircle size={16} />}
                    Generar Siguiente Sección
                  </button>
                </div>
              </div>
            </div>
          )}
      

      {isConfirmClearOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-rose-50">
              <h2 className="text-lg font-black text-rose-700 flex items-center gap-2">
                <AlertCircle size={20} /> Confirmar Borrado
              </h2>
              <button onClick={() => setIsConfirmClearOpen(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200 transition-colors">
                <X size={20} />
              </button>
            </div>
            <div className="p-6 bg-slate-50/50">
              <p className="text-sm text-slate-700 font-medium mb-6">
                ¿Estás seguro de que quieres borrar TODO el historial? Esto eliminará todos los documentos guardados, el contexto de investigación y el aprendizaje de estilo. Esta acción no se puede deshacer.
              </p>
              <div className="flex justify-end gap-3">
                <button 
                  onClick={() => setIsConfirmClearOpen(false)}
                  className="px-4 py-2 bg-white border border-slate-200 text-slate-700 font-bold text-sm rounded-xl hover:bg-slate-50 transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  onClick={executeClearAll}
                  className="px-4 py-2 bg-rose-600 text-white font-bold text-sm rounded-xl hover:bg-rose-500 transition-colors flex items-center gap-2 shadow-md shadow-rose-600/20"
                >
                  <Trash2 size={16} />
                  Sí, Borrar Todo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Summary Modal */}
      {isSummaryModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[80vh]">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-indigo-600 text-white">
              <h2 className="text-lg font-black flex items-center gap-2">
                <FileType /> Resumen Ejecutivo
              </h2>
              <button onClick={() => setIsSummaryModalOpen(false)} className="p-2 hover:bg-white/20 rounded-full transition-colors">
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-8 bg-slate-50">
              <div className="prose prose-slate max-w-none">
                <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm font-serif leading-relaxed text-slate-800 whitespace-pre-wrap">
                  {summary}
                </div>
              </div>
            </div>
            <div className="p-4 border-t border-slate-100 bg-white flex justify-end gap-3">
              <button 
                onClick={() => {
                  const blob = new Blob([summary], { type: 'text/plain' });
                  saveAs(blob, `Resumen_${displayTitle.substring(0, 20)}.txt`);
                }}
                className="px-4 py-2 bg-slate-100 text-slate-700 font-bold text-xs rounded-xl hover:bg-slate-200 transition-colors flex items-center gap-2"
              >
                <Download size={14} /> Descargar TXT
              </button>
              <button 
                onClick={() => setIsSummaryModalOpen(false)}
                className="px-6 py-2 bg-indigo-600 text-white font-bold text-xs rounded-xl hover:bg-indigo-500 transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Library Modal */}
      <LibraryModal 
        isOpen={isLibraryOpen}
        onClose={() => setIsLibraryOpen(false)}
        savedDocs={savedDocs}
        onLoadDocument={loadDocument}
        onDeleteDocument={handleDeleteDoc}
      />

      {/* Feedback Repository Modal */}
      <FeedbackModal 
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
        globalFeedback={globalFeedback}
        onDeleteFeedback={deleteFeedback}
        onAddFeedback={addManualFeedback}
      />

      {/* Source Chat Modal */}
      {isSourceChatOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col h-[80vh]">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-indigo-50">
              <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <MessageSquare className="text-indigo-600" /> Chat con Fuentes (NotebookLM)
              </h2>
              <button onClick={() => setIsSourceChatOpen(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200 transition-colors">
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50">
              {error && (
                <div className="p-3 bg-red-50 text-red-600 text-xs font-medium rounded-lg flex flex-col gap-2 border border-red-100 mb-4">
                  <div className="flex items-start gap-2">
                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                  {error.includes('Cuota') && (
                    <div className="flex flex-col gap-2 mt-1">
                      <button 
                        onClick={() => { 
                          setError(null); 
                          const lastUserMsg = sourceChatMessages.filter(m => m.role === 'user').pop();
                          if (lastUserMsg) handleSourceChatSubmit(undefined, lastUserMsg.text); 
                        }}
                        className="text-[10px] font-bold uppercase tracking-widest text-red-700 hover:text-red-900 flex items-center gap-1 self-start"
                      >
                        <RefreshCw size={12} /> Reintentar ahora
                      </button>
                      <button 
                        onClick={async () => {
                          if (window.aistudio?.openSelectKey) {
                            await window.aistudio.openSelectKey();
                            setError(null);
                            const lastUserMsg = sourceChatMessages.filter(m => m.role === 'user').pop();
                            if (lastUserMsg) handleSourceChatSubmit(undefined, lastUserMsg.text);
                          }
                        }}
                        className="text-[10px] font-bold uppercase tracking-widest text-indigo-700 hover:text-indigo-900 flex items-center gap-1 self-start"
                      >
                        <Settings size={12} /> Usar mi propia API Key (Sin límites)
                      </button>
                    </div>
                  )}
                </div>
              )}
              {sourceChatMessages.length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <BrainCircuit size={48} className="mx-auto mb-4 opacity-20" />
                  <p className="text-sm font-medium">Hazme preguntas sobre los documentos que has subido.</p>
                  <p className="text-xs mt-2 opacity-70">Ej: "¿Cuáles son los conceptos clave mencionados por los autores?"</p>
                </div>
              ) : (
                sourceChatMessages.map((msg, idx) => (
                  <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[80%] rounded-2xl p-4 text-sm ${msg.role === 'user' ? 'bg-indigo-600 text-white rounded-tr-sm' : 'bg-white border border-slate-200 text-slate-700 rounded-tl-sm shadow-sm'}`}>
                      <div className="whitespace-pre-wrap leading-relaxed">{msg.text}</div>
                    </div>
                  </div>
                ))
              )}
              {isSourceChatLoading && (
                <div className="flex justify-start">
                  <div className="bg-white border border-slate-200 text-slate-700 rounded-2xl rounded-tl-sm p-4 shadow-sm flex items-center gap-2">
                    <Loader2 size={16} className="animate-spin text-indigo-600" />
                    <span className="text-xs font-medium">Analizando fuentes...</span>
                  </div>
                </div>
              )}
            </div>
            <div className="p-4 bg-white border-t border-slate-100">
              <form onSubmit={handleSourceChatSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={sourceChatInput}
                  onChange={(e) => setSourceChatInput(e.target.value)}
                  placeholder="Pregunta algo sobre tus documentos..."
                  className="flex-1 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                  disabled={isSourceChatLoading}
                />
                <button
                  type="submit"
                  disabled={!sourceChatInput.trim() || isSourceChatLoading}
                  className="px-6 py-3 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-500 transition-colors disabled:opacity-50"
                >
                  Enviar
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Papers Library Modal */}
      <PapersLibraryModal 
        isOpen={isPapersLibraryOpen}
        onClose={() => setIsPapersLibraryOpen(false)}
        library={library}
        onRemoveFromLibrary={removeFromLibrary}
      />

      {/* Jury Audit Modal */}
      <JuryModal 
        isOpen={isJuryModalOpen}
        onClose={() => setIsJuryModalOpen(false)}
        feedback={juryFeedback}
      />

      {/* Citation Audit Modal */}
      <CitationModal 
        isOpen={isCitationModalOpen}
        onClose={() => setIsCitationModalOpen(false)}
        report={citationReport}
      />

      {/* Risk Audit Modal */}
      <RiskAuditModal
        isOpen={isRiskModalOpen}
        onClose={() => setIsRiskModalOpen(false)}
        report={riskReport}
      />

      <HelpModal
        isOpen={isHelpModalOpen}
        onClose={() => setIsHelpModalOpen(false)}
      />

      <CallSummariesModal 
        isOpen={isCallSummariesModalOpen}
        onClose={() => setIsCallSummariesModalOpen(false)}
        onInsert={(summary) => {
          setCustomRequirements(prev => {
            const newReq = prev ? prev + '\n\n' : '';
            return newReq + `--- RESUMEN DE REUNIÓN CON EL CLIENTE ---\n${summary}`;
          });
          toast.success("Resumen de reunión añadido a los requisitos específicos.");
        }}
      />

      </>
    );
  }
