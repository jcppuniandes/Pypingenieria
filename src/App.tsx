import React, { useState, useMemo, useEffect, Suspense, lazy } from 'react';
import { Toaster, toast } from 'sonner';
import { getKnowledgeBase, KnowledgeBaseEntry } from './data/knowledgeBase';
import { Search, FileText, BarChart2, BarChart3, BookOpen, Calendar, Tag, ArrowLeft, Shield, Save, Trash2, History, RefreshCw, Cloud, LogOut, Info, X, ShieldCheck, FileSearch, Layers, MessageSquare, Database, Mail, Activity, Loader2 } from 'lucide-react';
import { FileUpload } from './components/FileUpload';
import { DualFileUpload } from './components/DualFileUpload';
import { analyzeClaimsDocument, extractTextFromPDF } from './services/gemini';
import { AnalysisResult } from './types';
import * as htmlToImage from 'html-to-image';
import { jsPDF } from 'jspdf';
import { cn } from './lib/utils';

import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { onAuthStateChanged, User, signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';
import { collection, query, onSnapshot, setDoc, doc, deleteDoc, getDoc } from 'firebase/firestore';

import { RagChat } from './components/RagChat';
import { indexDocumentForRAG } from './services/rag';
import { EmailMonitor } from './components/EmailMonitor';
import { HistoryView } from './components/HistoryView';
import { ClientEventsInput } from './components/ClientEventsInput';
import { ReportView } from './components/ReportView';

// Lazy loaded heavy components
const Dashboard = lazy(() => import('./components/Dashboard').then(module => ({ default: module.Dashboard })));
const DelayAnalysis = lazy(() => import('./components/DelayAnalysis').then(module => ({ default: module.DelayAnalysis })));
const BIMToSchedule = lazy(() => import('./components/BIMToSchedule').then(module => ({ default: module.BIMToSchedule })));
const AcademicWriter = lazy(() => import('./components/AcademicWriter').then(module => ({ default: module.AcademicWriter })));
const ProductivityLoss = lazy(() => import('./components/ProductivityLoss').then(module => ({ default: module.ProductivityLoss })));
const UsageDashboard = lazy(() => import('./components/UsageDashboard').then(module => ({ default: module.UsageDashboard })));

const LoadingFallback = () => (
  <div className="flex flex-col items-center justify-center h-64 space-y-4">
    <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
    <p className="text-gray-500 font-medium">Cargando módulo...</p>
  </div>
);

type Tab = 'review' | 'discovery' | 'rebuttal' | 'shielding' | 'knowledge' | 'history' | 'delay' | 'rag' | 'bim' | 'academic' | 'email' | 'usage' | 'productivity' | 'report';

interface SavedAnalysis {
  id: string;
  date: string;
  title: string;
  mode: 'review' | 'discovery' | 'rebuttal' | 'shielding';
  result: AnalysisResult;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('review');
  const [searchTerm, setSearchTerm] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [knowledgeBase, setKnowledgeBase] = useState<KnowledgeBaseEntry[]>([]);

  useEffect(() => {
    getKnowledgeBase().then(setKnowledgeBase);
  }, []);

  // State for Analysis
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [clientEvents, setClientEvents] = useState('');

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

  const [analysisStep, setAnalysisStep] = useState('');
  const [reviewResult, setReviewResult] = useState<AnalysisResult | null>(null);
  const [discoveryResult, setDiscoveryResult] = useState<AnalysisResult | null>(null);
  const [rebuttalResult, setRebuttalResult] = useState<AnalysisResult | null>(null);
  const [shieldingResult, setShieldingResult] = useState<AnalysisResult | null>(null);
  const [savedAnalyses, setSavedAnalyses] = useState<SavedAnalysis[]>([]);

  const [isDriveConnected, setIsDriveConnected] = useState(false);
  const [connectedEmail, setConnectedEmail] = useState<string | null>(null);

  const [showMigrationInfo, setShowMigrationInfo] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
      
      if (currentUser) {
        // Ensure user document exists in Firestore
        const userDocRef = doc(db, 'users', currentUser.uid);
        try {
          const userDoc = await getDoc(userDocRef);
          if (!userDoc.exists()) {
            await setDoc(userDocRef, {
              uid: currentUser.uid,
              email: currentUser.email,
              role: 'user',
              createdAt: Date.now()
            });
          }
        } catch (e) {
          handleFirestoreError(e, OperationType.WRITE, `users/${currentUser.uid}`);
        }
      }
    });

    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!user) {
      setSavedAnalyses([]);
      setIsDriveConnected(false);
      setConnectedEmail(null);
      return;
    }

    // Sync saved analyses
    const analysesPath = `users/${user.uid}/savedAnalyses`;
    const q = query(collection(db, analysesPath));
    const unsubAnalyses = onSnapshot(q, (snapshot) => {
      const analyses = snapshot.docs.map(d => d.data() as SavedAnalysis);
      setSavedAnalyses(analyses);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, analysesPath);
    });

    // Sync Drive status
    const driveConfigPath = `users/${user.uid}/config/google_drive`;
    const unsubDrive = onSnapshot(doc(db, driveConfigPath), (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        setIsDriveConnected(!!data.tokens);
        setConnectedEmail(data.email || null);
      } else {
        setIsDriveConnected(false);
        setConnectedEmail(null);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, driveConfigPath);
    });

    return () => {
      unsubAnalyses();
      unsubDrive();
    };
  }, [user]);

  useEffect(() => {
    // Production readiness check
    console.log("🚀 P&P AI Claims MVP - Production Readiness Check:");
    console.log("- Gemini API Key:", process.env.GEMINI_API_KEY ? "✅ Configured" : "❌ MISSING");
    console.log("- Environment:", process.env.NODE_ENV);
    console.log("- Browser Support:", typeof window.atob === 'function' ? "✅ OK" : "❌ Limited");

    const handleMessage = async (event: MessageEvent) => {
      // Security: verify origin
      if (event.origin !== window.location.origin) {
        return;
      }
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        await processAuthData(event.data);
      }
    };

    const handleStorage = async (event: StorageEvent) => {
      if (event.key === 'oauth_auth_success' && event.newValue) {
        try {
          const data = JSON.parse(event.newValue);
          if (data && data.type === 'OAUTH_AUTH_SUCCESS') {
            await processAuthData(data);
            localStorage.removeItem('oauth_auth_success'); // Clean up
          }
        } catch (e) {
          console.error("Error parsing auth data from storage", e);
        }
      }
    };

    const processAuthData = async (data: any) => {
      if (!user) return;
      const service = data.service || 'drive';
      const path = service === 'gmail' 
        ? `users/${user.uid}/config/gmail`
        : `users/${user.uid}/config/google_drive`;
        
      try {
        await setDoc(doc(db, path), {
          tokens: data.tokens,
          email: data.email || '',
          updatedAt: Date.now()
        });
        
        if (service === 'gmail') {
          toast.success('Gmail conectado con éxito. Ahora puedes monitorear y responder correos.');
        } else {
          toast.success('Google Drive conectado con éxito. Ahora la IA puede buscar información adicional en tus archivos de Drive durante el análisis.');
        }
      } catch (e: any) {
        toast.error(`Error al guardar la configuración de Google: ${e.message}`);
        handleFirestoreError(e, OperationType.WRITE, path);
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('storage', handleStorage);
    };
  }, [user]);

  const handleConnectGoogle = async (service: 'drive' | 'gmail' = 'drive') => {
    if (!user) {
      toast.error("Debes iniciar sesión para conectar con Google.");
      return;
    }
    
    try {
      const origin = encodeURIComponent(window.location.origin);
      const res = await fetch(`/api/auth/google/url?origin=${origin}&service=${service}`);
      if (!res.ok) {
        throw new Error("Error del servidor al obtener URL de autenticación");
      }
      const data = await res.json();
      if (data.error) {
        toast.error(data.error);
        return;
      }
      
      const popup = window.open(data.url, `google_auth_${service}`, 'width=600,height=700');
      if (!popup) {
        toast.error("El navegador bloqueó la ventana emergente. Por favor, permite las ventanas emergentes para este sitio (busca un ícono rojo en la barra de direcciones).");
        return;
      }
      
      // Fallback: poll for connection status in case postMessage is blocked
      const pollTimer = setInterval(async () => {
        try {
          const statusRes = await fetch('/api/auth/google/status');
          if (statusRes.ok) {
            const statusData = await statusRes.json();
            if (statusData.connected && user) {
              clearInterval(pollTimer);
              if (popup && !popup.closed) {
                popup.close();
              }
              
              // Save to Firestore if tokens are present
              if (statusData.tokens) {
                const path = service === 'gmail' 
                  ? `users/${user.uid}/config/gmail`
                  : `users/${user.uid}/config/google_drive`;
                
                try {
                  await setDoc(doc(db, path), {
                    tokens: statusData.tokens,
                    email: statusData.email || '',
                    updatedAt: Date.now()
                  });
                } catch (e) {
                  console.error("Error saving tokens from polling:", e);
                }
              }
              
              setIsDriveConnected(true);
              setConnectedEmail(statusData.email);
              toast.success('Cuenta de Google conectada con éxito. Ahora la IA puede acceder a tu Drive y Gmail para ayudarte con tus tareas.');
            } else if (popup && popup.closed) {
              clearInterval(pollTimer);
            }
          }
        } catch (e) {
          // Ignore polling errors
        }
      }, 5000);
      
    } catch (e: any) {
      console.error("Error getting auth URL:", e);
      const errorMessage = e.message || "Error desconocido";
      toast.error(`Error al conectar con Google: ${errorMessage}\n\nVerifica que:\n1. Las credenciales GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET estén configuradas en los Secretos de la App.\n2. El popup no haya sido bloqueado por el navegador.\n3. La URL de redirección esté configurada en tu Consola de Google Cloud.`);
    }
  };

  const handleLogoutGoogle = async () => {
    if (user) {
      const drivePath = `users/${user.uid}/config/google_drive`;
      try {
        await setDoc(doc(db, drivePath), {
          tokens: null,
          email: null,
          updatedAt: Date.now()
        });
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, drivePath);
      }
    }
    await fetch('/api/auth/google/logout');
    setIsDriveConnected(false);
    setConnectedEmail(null);
  };

  const handleExportPDF = async () => {
    const element = document.getElementById('dashboard-export-area');
    if (!element) return;

    setIsExporting(true);

    // Pequeña pausa para permitir que React renderice el overlay de carga
    setTimeout(async () => {
      try {
        element.classList.add('pdf-exporting');
        
        // Esperar un momento a que se apliquen las clases CSS
        await new Promise(resolve => setTimeout(resolve, 300));

        // Create a promise that rejects after 30 seconds
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("El proceso de exportación ha tardado demasiado tiempo (timeout).")), 30000);
        });

        // Race the htmlToImage promise against the timeout
        const imgData = await Promise.race([
          htmlToImage.toJpeg(element, {
            quality: 0.95,
            backgroundColor: '#ffffff',
            pixelRatio: 2,
            style: {
              transform: 'scale(1)',
              transformOrigin: 'top left'
            }
          }),
          timeoutPromise
        ]);

        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
        });

        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        
        // Obtener dimensiones reales de la imagen
        const img = new Image();
        img.src = imgData;
        await new Promise(resolve => { img.onload = resolve; });
        
        const pdfHeight = (img.height * pdfWidth) / img.width;

        let heightLeft = pdfHeight;
        let position = 0;

        pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, pdfHeight);
        heightLeft -= pageHeight;

        while (heightLeft >= 0) {
          position = position - pageHeight;
          pdf.addPage();
          pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, pdfHeight);
          heightLeft -= pageHeight;
        }

        pdf.save(`analisis-forense-${new Date().toISOString().split('T')[0]}.pdf`);
      } catch (error) {
        console.error("Error exporting PDF:", error);
        toast.error("Hubo un error al generar el PDF. El documento podría ser demasiado grande o complejo.");
      } finally {
        element.classList.remove('pdf-exporting');
        setIsExporting(false);
      }
    }, 100);
  };

  const handleSaveAnalysis = async (result: AnalysisResult, mode: 'review' | 'discovery' | 'rebuttal' | 'shielding') => {
    const newAnalysis: SavedAnalysis = {
      id: crypto.randomUUID(),
      date: new Date().toLocaleString(),
      title: result.summary.substring(0, 50) + '...',
      mode,
      result
    };
    
    if (user) {
      const analysisPath = `users/${user.uid}/savedAnalyses/${newAnalysis.id}`;
      try {
        await setDoc(doc(db, analysisPath), newAnalysis);
        toast.success('Análisis guardado con éxito en el historial.');
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, analysisPath);
      }
    } else {
      toast.error('Debes iniciar sesión para guardar análisis.');
    }
  };

  const handleDeleteSaved = async (id: string) => {
    if (user) {
      const analysisPath = `users/${user.uid}/savedAnalyses/${id}`;
      try {
        await deleteDoc(doc(db, analysisPath));
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, analysisPath);
      }
    }
  };

  const handleLoadSaved = (analysis: SavedAnalysis) => {
    if (analysis.mode === 'review') {
      setReviewResult(analysis.result);
      setActiveTab('review');
    } else if (analysis.mode === 'discovery') {
      setDiscoveryResult(analysis.result);
      setActiveTab('discovery');
    } else if (analysis.mode === 'rebuttal') {
      setRebuttalResult(analysis.result);
      setActiveTab('rebuttal');
    } else if (analysis.mode === 'shielding') {
      setShieldingResult(analysis.result);
      setActiveTab('shielding');
    }
  };

  const handleClear = (mode: 'review' | 'discovery' | 'rebuttal' | 'shielding') => {
    if (mode === 'review') setReviewResult(null);
    else if (mode === 'discovery') setDiscoveryResult(null);
    else if (mode === 'rebuttal') setRebuttalResult(null);
    else if (mode === 'shielding') setShieldingResult(null);
  };

  const handleFileAnalyzed = async (fileData: any, mode: 'review' | 'discovery' | 'rebuttal' | 'shielding') => {
    setIsAnalyzing(true);
    setAnalysisStep('Iniciando análisis...');
    
    try {
      // Start RAG indexing in the background if requested
      if (fileData.useRag) {
        const filesToProcess = fileData.multipleFiles || [{
          name: fileData.fileName,
          mimeType: fileData.mimeType,
          base64: fileData.base64
        }];
        
        // Delay indexing for RAG so it doesn't compete for API quota with the main analysis
        // We wait 60 seconds before starting background indexing sequentially
        setTimeout(async () => {
          console.log(`Starting background RAG indexing for ${filesToProcess.length} files...`);
          for (let i = 0; i < filesToProcess.length; i++) {
            const file = filesToProcess[i];
            try {
               console.log(`Indexing file ${i + 1}/${filesToProcess.length}: ${file.name}`);
               const base64Data = file.base64.split(",")[1] || file.base64;
               let textContent = '';
               
               if (file.mimeType === 'application/pdf') {
                 textContent = await extractTextFromPDF(base64Data, file.name);
               } else {
                 const binaryString = window.atob(base64Data);
                 const bytes = new Uint8Array(binaryString.length);
                 for (let j = 0; j < binaryString.length; j++) {
                     bytes[j] = binaryString.charCodeAt(j);
                 }
                 textContent = new TextDecoder().decode(bytes);
               }
               
               if (textContent.trim()) {
                 // Limit text content to avoid overwhelming the indexing service if necessary
                 // For now, we just index it.
                 await indexDocumentForRAG(textContent, file.name);
                 console.log(`Successfully indexed ${file.name}`);
               }
               
               // Increased delay between indexing files to 10s to avoid rate limits
               await new Promise(resolve => setTimeout(resolve, 10000));
            } catch (e) {
              console.error(`Error indexing ${file.name} for RAG:`, e);
            }
          }
          console.log("Background RAG indexing completed successfully.");
        }, 60000); // 60s delay to let the first few chunks of analysis pass
      }

      setAnalysisStep('Analizando con Gemini...');
      const result = await analyzeClaimsDocument(
        fileData.multipleFiles || fileData.base64,
        fileData.mimeType || 'application/pdf',
        mode,
        (step) => setAnalysisStep(step),
        isDriveConnected,
        user?.uid,
        clientEvents
      );
      
      if (mode === 'review') {
        setReviewResult(result);
      } else if (mode === 'discovery') {
        setDiscoveryResult(result);
      } else if (mode === 'rebuttal') {
        setRebuttalResult(result);
      } else if (mode === 'shielding') {
        setShieldingResult(result);
      }
    } catch (error: any) {
      console.error("Analysis failed:", error);
      setAnalysisStep(`ERROR: ${error.message}`);
    } finally {
      setIsAnalyzing(false);
      // Clear step after a delay if it's not an error
      setTimeout(() => {
        setAnalysisStep(prev => prev.startsWith('ERROR') ? prev : '');
      }, 3000);
    }
  };

  // --- LÓGICA PARA BASE DE CONOCIMIENTO ---
  const searchResults = useMemo(() => {
    if (!searchTerm.trim()) return knowledgeBase;
    const lowerQuery = searchTerm.toLowerCase();
    return knowledgeBase.filter(
      (item) =>
        item.title.toLowerCase().includes(lowerQuery) ||
        item.content.toLowerCase().includes(lowerQuery) ||
        item.source.toLowerCase().includes(lowerQuery)
    );
  }, [searchTerm]);

  const reportStats = useMemo(() => {
    const total = knowledgeBase.length;
    const topics = { weather: 0, concurrent: 0, windows: 0, tia: 0, productivity: 0 };
    const timeline: Record<string, number> = {};

    knowledgeBase.forEach((item) => {
      const text = (item.title + " " + item.content).toLowerCase();
      if (text.includes('weather') || text.includes('rain') || text.includes('climatic')) topics.weather++;
      if (text.includes('concurrent') || text.includes('concurrency')) topics.concurrent++;
      if (text.includes('window') || text.includes('contemporaneous')) topics.windows++;
      if (text.includes('time impact') || text.includes('tia') || text.includes('impacted as-planned')) topics.tia++;
      if (text.includes('productivity') || text.includes('acceleration') || text.includes('pacing')) topics.productivity++;

      const yearMatch = item.source.match(/\b(19|20)\d{2}\b/);
      const year = yearMatch ? yearMatch[0] : 'Desconocido';
      timeline[year] = (timeline[year] || 0) + 1;
    });

    const sortedTimeline = Object.entries(timeline).sort(([a], [b]) => a.localeCompare(b));
    return { total, topics, sortedTimeline };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      <Toaster position="top-right" richColors />
      
      {/* Migration Info Modal */}
      {showMigrationInfo && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-8 shadow-2xl">
            <div className="flex justify-between items-start mb-6">
              <h3 className="text-xl font-bold text-slate-900">Configuración de Migración</h3>
              <button onClick={() => setShowMigrationInfo(false)} className="text-slate-400 hover:text-slate-600">
                <X size={24} />
              </button>
            </div>
            <div className="space-y-4">
              <p className="text-slate-600 text-sm">
                Si vas a migrar este proyecto a otra cuenta, recuerda configurar la URL de redireccionamiento en tu Consola de Google Cloud:
              </p>
              <div className="bg-slate-100 p-4 rounded-xl border border-slate-200">
                <p className="text-xs font-mono text-slate-500 mb-1 uppercase tracking-wider">URL de Callback (Redirección):</p>
                <code className="text-sm text-blue-600 break-all">
                  {window.location.origin}/auth/google/callback
                </code>
              </div>
              <p className="text-slate-600 text-sm">
                También asegúrate de copiar las variables <code className="bg-slate-100 px-1 rounded">GOOGLE_CLIENT_ID</code> y <code className="bg-slate-100 px-1 rounded">GOOGLE_CLIENT_SECRET</code> a la nueva cuenta.
              </p>
              <button 
                onClick={() => setShowMigrationInfo(false)}
                className="w-full py-3 bg-slate-900 text-white rounded-xl font-bold hover:bg-slate-800 transition-all"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="bg-slate-900 text-white shadow-md print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="bg-white p-1 rounded-lg">
                <svg width="40" height="40" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <rect width="100" height="100" rx="12" fill="#003399"/>
                  <circle cx="50" cy="45" r="30" stroke="white" strokeWidth="6"/>
                  <path d="M40 35V65M40 45H60C65 45 65 35 60 35H40" stroke="white" strokeWidth="6" strokeLinecap="round"/>
                  <path d="M55 45V65" stroke="white" strokeWidth="6" strokeLinecap="round"/>
                  <text x="50" y="88" fontSize="10" fill="white" textAnchor="middle" fontWeight="bold" fontFamily="Arial">INGENIERÍA & PROYECTOS</text>
                </svg>
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight">
                  P&P Ingeniería y Proyectos SAS
                </h1>
                <p className="text-slate-400 text-sm">
                  Sistema Experto de Análisis Forense y Búsqueda de Eventos
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowMigrationInfo(!showMigrationInfo)}
                className="p-2 text-slate-400 hover:text-white transition-colors rounded-full hover:bg-white/10"
                title="Información de Migración y Callback"
              >
                <Info size={20} />
              </button>
              
              {!user ? (
                <button 
                  onClick={handleLogin}
                  disabled={isLoggingIn}
                  className="flex items-center gap-2 px-4 py-2 bg-white text-slate-900 hover:bg-slate-100 rounded-xl text-xs font-bold transition-all shadow-lg disabled:opacity-50"
                >
                  <ShieldCheck size={16} />
                  {isLoggingIn ? 'INICIANDO...' : 'INICIAR SESIÓN'}
                </button>
              ) : (
                <>
                  <div className="flex items-center gap-2 mr-2">
                    <img src={user.photoURL || ''} alt="User" className="w-8 h-8 rounded-full border border-slate-700" />
                    <button onClick={() => signOut(auth)} className="text-xs text-slate-400 hover:text-white" title="Cerrar sesión">
                      <LogOut size={14} />
                    </button>
                  </div>
                  {isDriveConnected ? (
                    <div className="flex items-center gap-3 bg-emerald-500/10 border border-emerald-500/20 px-4 py-2 rounded-xl">
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2 text-emerald-400 text-[10px] font-bold uppercase tracking-wider">
                          <Cloud size={14} />
                          GOOGLE CONECTADO
                        </div>
                      </div>
                      <button 
                        onClick={handleLogoutGoogle}
                        className="text-slate-400 hover:text-white transition-colors ml-1"
                        title="Desconectar Google"
                      >
                        <LogOut size={16} />
                      </button>
                    </div>
                  ) : (
                    <button 
                      onClick={() => handleConnectGoogle('drive')}
                      className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-lg"
                    >
                      <Cloud size={16} />
                      CONECTAR GOOGLE
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Navigation */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-30 print:hidden shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center py-4 space-y-4">
            
            {/* ROW 1: CORE ANALYSIS TOOLS */}
            <div className="flex items-center justify-center w-full">
              <div className="inline-flex p-1 bg-slate-100 rounded-2xl border border-slate-200 shadow-inner">
                {[
                  { id: 'review', label: 'Informes de Reclamación', icon: BarChart2, color: 'blue' },
                  { id: 'discovery', label: 'Identificación de Eventos', icon: Search, color: 'emerald' },
                  { id: 'rebuttal', label: 'Contradicción Pericial', icon: Shield, color: 'rose' },
                  { id: 'shielding', label: 'Blindaje y Cruce', icon: Layers, color: 'indigo' },
                  { id: 'email', label: 'Monitor de Encargos', icon: Mail, color: 'amber' },
                ].map((tab) => {
                  const isActive = activeTab === tab.id;
                  const colorClasses = {
                    blue: isActive ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-600 hover:bg-white hover:text-blue-600',
                    emerald: isActive ? 'bg-emerald-600 text-white shadow-lg' : 'text-slate-600 hover:bg-white hover:text-emerald-600',
                    rose: isActive ? 'bg-rose-600 text-white shadow-lg' : 'text-slate-600 hover:bg-white hover:text-rose-600',
                    indigo: isActive ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-600 hover:bg-white hover:text-indigo-600',
                    amber: isActive ? 'bg-amber-600 text-white shadow-lg' : 'text-slate-600 hover:bg-white hover:text-amber-600',
                  }[tab.color as 'blue' | 'emerald' | 'rose' | 'indigo' | 'amber'];

                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as any)}
                      className={cn(
                        "flex items-center gap-2.5 px-6 py-2.5 rounded-xl text-sm font-bold transition-all duration-200",
                        colorClasses
                      )}
                    >
                      <tab.icon size={18} className={cn(isActive ? "text-white" : "")} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ROW 2: SUPPORT & SPECIALIZED TOOLS */}
            <div className="flex items-center justify-center w-full">
              <div className="flex items-center gap-2 px-4 py-1.5 bg-slate-50 rounded-full border border-slate-200">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-2">Recursos:</span>
                {[
                  { id: 'report', label: 'Informe Pericial', icon: FileText },
                  { id: 'knowledge', label: 'Base Técnica', icon: BookOpen },
                  { id: 'history', label: 'Historial', icon: History },
                  { id: 'delay', label: 'Análisis Delay', icon: Calendar },
                  { id: 'productivity', label: 'Productividad', icon: BarChart3 },
                  { id: 'bim', label: 'BIM AWP', icon: Database },
                  { id: 'rag', label: 'Asistente RAG', icon: MessageSquare },
                  { id: 'academic', label: 'Redacción Académica', icon: FileText },
                  { id: 'usage', label: 'Uso AI', icon: Activity },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={cn(
                      "flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold transition-all",
                      activeTab === tab.id 
                        ? "bg-slate-900 text-white shadow-md scale-105"
                        : "text-slate-500 hover:text-slate-900 hover:bg-white"
                    )}
                  >
                    <tab.icon size={14} />
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* VISTA: MONITOR DE CORREOS (EMAIL) */}
        {activeTab === 'email' && (
          <div className="h-[calc(100vh-280px)] animate-in slide-in-from-bottom-4 duration-500">
            <EmailMonitor />
          </div>
        )}

        {/* VISTA: PRODUCTIVIDAD */}
        {activeTab === 'productivity' && (
          <div className="animate-in fade-in duration-300">
            <Suspense fallback={<LoadingFallback />}>
              <ProductivityLoss />
            </Suspense>
          </div>
        )}

        {/* VISTA: HISTORIAL (HISTORY) */}
        {activeTab === 'history' && (
          <div className="animate-in fade-in duration-300">
            <HistoryView />
          </div>
        )}

        {/* VISTA: ANÁLISIS DE INFORMES (REVIEW) */}
        {activeTab === 'review' && (
          <div className="space-y-8 animate-in fade-in duration-300">
            {!reviewResult ? (
              <>
                <div className="relative overflow-hidden bg-zinc-900 rounded-3xl p-8 md:p-12 text-white shadow-2xl mb-8">
                  <div className="absolute top-0 right-0 -mt-16 -mr-16 text-zinc-800 opacity-50">
                    <BarChart2 size={300} strokeWidth={0.5} />
                  </div>
                  <div className="relative z-10 max-w-3xl">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 text-xs font-bold tracking-widest uppercase mb-6 border border-blue-500/30">
                      <ShieldCheck size={14} />
                      Auditoría de Nivel Experto
                    </div>
                    <h2 className="text-4xl md:text-5xl font-bold tracking-tight mb-6 leading-tight">
                      Auditoría de Informes de Reclamación
                    </h2>
                    <p className="text-lg text-zinc-400 leading-relaxed mb-8 max-w-2xl">
                      Sube un informe de reclamación existente. Nuestro motor RAG impulsado por IA auditará el rigor técnico, validará el nexo causal y verificará el quantum reclamado, extrayendo citas exactas y métodos de cálculo directamente de tus documentos.
                    </p>
                  </div>
                </div>
                <ClientEventsInput onEventsChange={setClientEvents} initialValue={clientEvents} />
                <FileUpload 
                  onFileAnalyzed={(data) => handleFileAnalyzed(data, 'review')} 
                  isAnalyzing={isAnalyzing} 
                  analysisStep={analysisStep} 
                />
              </>
            ) : (
              <div className="space-y-6">
                <div className="flex items-center justify-between print:hidden">
                  <button 
                    onClick={() => setReviewResult(null)}
                    className="flex items-center space-x-2 text-blue-600 hover:text-blue-800 font-medium transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Volver a cargar otro informe</span>
                  </button>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => handleSaveAnalysis(reviewResult, 'review')}
                      className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-all text-xs font-bold shadow-sm"
                    >
                      <Save size={14} />
                      Guardar Análisis
                    </button>
                    <button 
                      onClick={() => handleClear('review')}
                      className="flex items-center gap-2 px-4 py-2 bg-slate-200 text-slate-700 rounded-xl hover:bg-slate-300 transition-all text-xs font-bold shadow-sm"
                    >
                      <RefreshCw size={14} />
                      Limpiar
                    </button>
                  </div>
                </div>
                <div id="dashboard-export-area">
                  <Suspense fallback={<LoadingFallback />}>
                    <Dashboard 
                      claims={reviewResult.claims}
                      summary={reviewResult.summary}
                      riskScore={reviewResult.overallRiskScore}
                      totalClaimedValue={reviewResult.totalClaimedValue}
                      improvementPlan={reviewResult.improvementPlan}
                      lessonsLearned={reviewResult.lessonsLearned}
                      clientComparison={reviewResult.clientComparison}
                      analysisMode="review"
                      onExportPDF={handleExportPDF}
                    />
                  </Suspense>
                </div>
              </div>
            )}
          </div>
        )}

        {/* VISTA: BÚSQUEDA DE EVENTOS (DISCOVERY) */}
        {activeTab === 'discovery' && (
          <div className="space-y-8 animate-in fade-in duration-300">
            {!discoveryResult ? (
              <>
                <div className="relative overflow-hidden bg-zinc-900 rounded-3xl p-8 md:p-12 text-white shadow-2xl mb-8">
                  <div className="absolute top-0 right-0 -mt-16 -mr-16 text-zinc-800 opacity-50">
                    <Search size={300} strokeWidth={0.5} />
                  </div>
                  <div className="relative z-10 max-w-3xl">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold tracking-widest uppercase mb-6 border border-emerald-500/30">
                      <FileSearch size={14} />
                      Análisis Forense Multi-Documento
                    </div>
                    <h2 className="text-4xl md:text-5xl font-bold tracking-tight mb-6 leading-tight">
                      Identificación Forense de Eventos
                    </h2>
                    <p className="text-lg text-zinc-400 leading-relaxed mb-8 max-w-2xl">
                      Sube correspondencia, minutas, cronogramas o archivos ZIP. El modelo RAG cruzará la información para identificar eventos con mérito de reclamo, estimar su impacto y extraer citas textuales como evidencia.
                    </p>
                  </div>
                </div>
                <ClientEventsInput onEventsChange={setClientEvents} initialValue={clientEvents} />
                <FileUpload 
                  onFileAnalyzed={(data) => handleFileAnalyzed(data, 'discovery')} 
                  isAnalyzing={isAnalyzing} 
                  analysisStep={analysisStep} 
                />
              </>
            ) : (
              <div className="space-y-6">
                <div className="flex items-center justify-between print:hidden">
                  <button 
                    onClick={() => setDiscoveryResult(null)}
                    className="flex items-center space-x-2 text-blue-600 hover:text-blue-800 font-medium transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Volver a buscar eventos</span>
                  </button>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => handleSaveAnalysis(discoveryResult, 'discovery')}
                      className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-all text-xs font-bold shadow-sm"
                    >
                      <Save size={14} />
                      Guardar Análisis
                    </button>
                    <button 
                      onClick={() => handleClear('discovery')}
                      className="flex items-center gap-2 px-4 py-2 bg-slate-200 text-slate-700 rounded-xl hover:bg-slate-300 transition-all text-xs font-bold shadow-sm"
                    >
                      <RefreshCw size={14} />
                      Limpiar
                    </button>
                  </div>
                </div>
                <div id="dashboard-export-area">
                  <Suspense fallback={<LoadingFallback />}>
                    <Dashboard 
                      claims={discoveryResult.claims}
                      summary={discoveryResult.summary}
                      riskScore={discoveryResult.overallRiskScore}
                      totalClaimedValue={discoveryResult.totalClaimedValue}
                      improvementPlan={discoveryResult.improvementPlan}
                      lessonsLearned={discoveryResult.lessonsLearned}
                      clientComparison={discoveryResult.clientComparison}
                      analysisMode="discovery"
                      onExportPDF={handleExportPDF}
                    />
                  </Suspense>
                </div>
              </div>
            )}
          </div>
        )}

        {/* VISTA: CONTRADICCIÓN PERICIAL (REBUTTAL) */}
        {activeTab === 'rebuttal' && (
          <div className="space-y-8 animate-in fade-in duration-300">
            {!rebuttalResult ? (
              <>
                <div className="relative overflow-hidden bg-zinc-900 rounded-3xl p-8 md:p-12 text-white shadow-2xl mb-8">
                  <div className="absolute top-0 right-0 -mt-16 -mr-16 text-zinc-800 opacity-50">
                    <Shield size={300} strokeWidth={0.5} />
                  </div>
                  <div className="relative z-10 max-w-3xl">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 text-xs font-bold tracking-widest uppercase mb-6 border border-rose-500/30">
                      <Shield size={14} />
                      Perito Contradictor
                    </div>
                    <h2 className="text-4xl md:text-5xl font-bold tracking-tight mb-6 leading-tight">
                      Contradicción de Informe Pericial
                    </h2>
                    <p className="text-lg text-zinc-400 leading-relaxed mb-8 max-w-2xl">
                      Sube el informe pericial o de reclamación de la contraparte. El motor de IA actuará como perito contradictor, buscando debilidades, falencias metodológicas, falta de nexo causal y errores de cálculo para estructurar tu estrategia de defensa.
                    </p>
                  </div>
                </div>
                <FileUpload 
                  onFileAnalyzed={(data) => handleFileAnalyzed(data, 'rebuttal')} 
                  isAnalyzing={isAnalyzing} 
                  analysisStep={analysisStep} 
                />
              </>
            ) : (
              <div className="space-y-6">
                <div className="flex items-center justify-between print:hidden">
                  <button 
                    onClick={() => setRebuttalResult(null)}
                    className="flex items-center space-x-2 text-blue-600 hover:text-blue-800 font-medium transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Volver a cargar otro informe</span>
                  </button>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => handleSaveAnalysis(rebuttalResult, 'rebuttal')}
                      className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-all text-xs font-bold shadow-sm"
                    >
                      <Save size={14} />
                      Guardar Análisis
                    </button>
                    <button 
                      onClick={() => handleClear('rebuttal')}
                      className="flex items-center gap-2 px-4 py-2 bg-slate-200 text-slate-700 rounded-xl hover:bg-slate-300 transition-all text-xs font-bold shadow-sm"
                    >
                      <RefreshCw size={14} />
                      Limpiar
                    </button>
                  </div>
                </div>
                <div id="dashboard-export-area">
                  <Suspense fallback={<LoadingFallback />}>
                    <Dashboard 
                      claims={rebuttalResult.claims}
                      summary={rebuttalResult.summary}
                      riskScore={rebuttalResult.overallRiskScore}
                      totalClaimedValue={rebuttalResult.totalClaimedValue}
                      improvementPlan={rebuttalResult.improvementPlan}
                      lessonsLearned={rebuttalResult.lessonsLearned}
                      analysisMode="rebuttal"
                      onExportPDF={handleExportPDF}
                    />
                  </Suspense>
                </div>
              </div>
            )}
          </div>
        )}

        {/* VISTA: BLINDAJE DE INFORME (SHIELDING) */}
        {activeTab === 'shielding' && (
          <div className="space-y-8 animate-in fade-in duration-300">
            {!shieldingResult ? (
              <>
                <div className="relative overflow-hidden bg-zinc-900 rounded-3xl p-8 md:p-12 text-white shadow-2xl mb-8">
                  <div className="absolute top-0 right-0 -mt-16 -mr-16 text-zinc-800 opacity-50">
                    <Layers size={300} strokeWidth={0.5} />
                  </div>
                  <div className="relative z-10 max-w-3xl">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-bold tracking-widest uppercase mb-6 border border-indigo-500/30">
                      <Layers size={14} />
                      Blindaje de Informe
                    </div>
                    <h2 className="text-4xl md:text-5xl font-black mb-6 tracking-tight leading-tight">
                      Cruce de Información y <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-blue-400">Blindaje</span>
                    </h2>
                    <p className="text-lg text-zinc-400 leading-relaxed max-w-2xl">
                      Sube tu informe principal y los informes de la contraparte. El motor de IA cruzará la información para identificar vulnerabilidades en tu informe y recomendará una estrategia de blindaje para hacerlo inatacable.
                    </p>
                  </div>
                </div>
                <DualFileUpload 
                  onFileAnalyzed={(data) => handleFileAnalyzed(data, 'shielding')} 
                  isAnalyzing={isAnalyzing} 
                  analysisStep={analysisStep} 
                />
              </>
            ) : (
              <div className="space-y-6">
                <div className="flex items-center justify-between print:hidden">
                  <button 
                    onClick={() => setShieldingResult(null)}
                    className="flex items-center space-x-2 text-blue-600 hover:text-blue-800 font-medium transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Volver a cargar informes</span>
                  </button>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => handleSaveAnalysis(shieldingResult, 'shielding')}
                      className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-all text-xs font-bold shadow-sm"
                    >
                      <Save size={14} />
                      Guardar Análisis
                    </button>
                    <button 
                      onClick={() => handleClear('shielding')}
                      className="flex items-center gap-2 px-4 py-2 bg-slate-200 text-slate-700 rounded-xl hover:bg-slate-300 transition-all text-xs font-bold shadow-sm"
                    >
                      <RefreshCw size={14} />
                      Limpiar
                    </button>
                  </div>
                </div>
                <div id="dashboard-export-area">
                  <Suspense fallback={<LoadingFallback />}>
                    <Dashboard 
                      claims={shieldingResult.claims}
                      summary={shieldingResult.summary}
                      riskScore={shieldingResult.overallRiskScore}
                      totalClaimedValue={shieldingResult.totalClaimedValue}
                      improvementPlan={shieldingResult.improvementPlan}
                      lessonsLearned={shieldingResult.lessonsLearned}
                      analysisMode="shielding"
                      onExportPDF={handleExportPDF}
                    />
                  </Suspense>
                </div>
              </div>
            )}
          </div>
        )}

        {/* VISTA: INFORME PERICIAL (REPORT) */}
        {activeTab === 'report' && (
          <div className="animate-in fade-in duration-300">
            <ReportView result={reviewResult || discoveryResult || rebuttalResult || shieldingResult || { claims: [], summary: '', overallRiskScore: 0, totalClaimedValue: 0, improvementPlan: [], lessonsLearned: [] }} />
          </div>
        )}

        {/* VISTA: BASE DE CONOCIMIENTO */}
        {activeTab === 'knowledge' && (
          <div className="space-y-8 animate-in fade-in duration-300">
            <div className="relative overflow-hidden bg-zinc-900 rounded-3xl p-8 md:p-12 text-white shadow-2xl mb-8">
              <div className="absolute top-0 right-0 -mt-16 -mr-16 text-zinc-800 opacity-50">
                <BookOpen size={300} strokeWidth={0.5} />
              </div>
              <div className="relative z-10 max-w-3xl">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-bold tracking-widest uppercase mb-6 border border-indigo-500/30">
                  <BookOpen size={14} />
                  Motor RAG (Retrieval-Augmented Generation)
                </div>
                <h2 className="text-4xl md:text-5xl font-bold tracking-tight mb-6 leading-tight">
                  Base de Conocimiento Forense
                </h2>
                <p className="text-lg text-zinc-400 leading-relaxed mb-8 max-w-2xl">
                  Explora la literatura técnica, precedentes y metodologías (AACE, FIDIC, SCL) que alimentan el motor de inteligencia artificial. Si conectas Google Drive, tus propios documentos se indexarán aquí.
                </p>
                
                <div className="relative max-w-2xl">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <Search className="h-5 w-5 text-zinc-400" />
                  </div>
                  <input
                    type="text"
                    id="search"
                    className="block w-full pl-12 pr-4 py-4 border border-zinc-700 rounded-xl leading-5 bg-zinc-800/50 text-white placeholder-zinc-400 focus:outline-none focus:bg-zinc-800 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm transition-all shadow-inner backdrop-blur-sm"
                    placeholder="Buscar en la literatura técnica (ej. 'weather', 'concurrent', 'windows')..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <div className="mt-4 text-sm text-zinc-500 font-medium">
                  Mostrando {searchResults.length} de {knowledgeBase.length} documentos indexados.
                </div>
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {searchResults.map((item, index) => (
                <div key={`knowledge-item-${item.id}-${index}`} className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden hover:shadow-md transition-shadow flex flex-col">
                  <div className="p-5 flex-grow">
                    <div className="flex items-start justify-between mb-3">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                        <FileText className="w-3 h-3 mr-1" />
                        Artículo
                      </span>
                      <span className="text-xs text-slate-400 font-mono">Pág. {item.page}</span>
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900 mb-2 leading-tight">
                      {item.title}
                    </h3>
                    <p className="text-sm text-slate-600 line-clamp-4">
                      {item.content}
                    </p>
                  </div>
                  <div className="bg-slate-50 px-5 py-3 border-t border-slate-100">
                    <div className="flex items-center text-xs text-slate-500">
                      <Calendar className="w-3 h-3 mr-1.5" />
                      <span className="truncate">{item.source}</span>
                    </div>
                  </div>
                </div>
              ))}
              {searchResults.length === 0 && (
                <div className="col-span-full py-12 text-center text-slate-500 bg-white rounded-xl border border-slate-200 border-dashed">
                  <Search className="w-12 h-12 mx-auto text-slate-300 mb-3" />
                  <p className="text-lg font-medium text-slate-900">No se encontraron resultados</p>
                  <p>Intenta con otros términos de búsqueda.</p>
                </div>
              )}
            </div>
          </div>
        )}
        {/* VISTA: HISTORIAL */}
        {activeTab === 'history' && (
          <div className="space-y-8 animate-in fade-in duration-300">
            <div className="relative overflow-hidden bg-zinc-900 rounded-3xl p-8 md:p-12 text-white shadow-2xl mb-8">
              <div className="absolute top-0 right-0 -mt-16 -mr-16 text-zinc-800 opacity-50">
                <History size={300} strokeWidth={0.5} />
              </div>
              <div className="relative z-10 max-w-3xl">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold tracking-widest uppercase mb-6 border border-amber-500/30">
                  <History size={14} />
                  Registro de Auditorías
                </div>
                <h2 className="text-4xl md:text-5xl font-bold tracking-tight mb-6 leading-tight">
                  Historial de Análisis
                </h2>
                <p className="text-lg text-zinc-400 leading-relaxed max-w-2xl">
                  Accede a tus auditorías e identificaciones forenses previas. Los análisis guardados conservan todo el contexto, puntajes de riesgo y citas extraídas de los documentos originales.
                </p>
              </div>
            </div>

            <div className="bg-white p-8 rounded-2xl border border-zinc-200 shadow-sm">
              
              {savedAnalyses.length === 0 ? (
                <div className="text-center py-12 bg-zinc-50 rounded-xl border border-dashed border-zinc-300">
                  <Save className="w-12 h-12 mx-auto text-zinc-300 mb-3" />
                  <p className="text-lg font-medium text-zinc-900">No hay análisis guardados</p>
                  <p className="text-zinc-500">Los análisis que guardes aparecerán aquí para consulta futura.</p>
                </div>
              ) : (
                <div className="grid gap-4">
                  {savedAnalyses.map((analysis, index) => (
                    <div key={`history-item-${analysis.id}-${index}`} className="flex items-center justify-between p-4 bg-white border border-zinc-200 rounded-xl hover:border-blue-300 transition-all group">
                      <div className="flex items-center gap-4">
                        <div className={`p-3 rounded-lg ${
                          analysis.mode === 'review' ? 'bg-amber-50 text-amber-600' : 
                          analysis.mode === 'rebuttal' ? 'bg-rose-50 text-rose-600' : 
                          analysis.mode === 'shielding' ? 'bg-indigo-50 text-indigo-600' : 
                          'bg-blue-50 text-blue-600'
                        }`}>
                          {analysis.mode === 'review' ? <BarChart2 size={20} /> : 
                           analysis.mode === 'rebuttal' ? <Shield size={20} /> : 
                           analysis.mode === 'shielding' ? <Layers size={20} /> : 
                           <Search size={20} />}
                        </div>
                        <div>
                          <h4 className="font-bold text-zinc-900">{analysis.title}</h4>
                          <div className="flex items-center gap-3 text-xs text-zinc-500 mt-1">
                            <span className="flex items-center gap-1"><Calendar size={12} /> {analysis.date}</span>
                            <span className="flex items-center gap-1 uppercase font-bold tracking-widest text-[10px] px-2 py-0.5 bg-zinc-100 rounded">
                              {analysis.mode === 'review' ? 'Auditoría' : 
                               analysis.mode === 'rebuttal' ? 'Contradicción' : 
                               analysis.mode === 'shielding' ? 'Blindaje' : 
                               'Discovery'}
                            </span>
                            <span className="flex items-center gap-1"><Tag size={12} /> {analysis.result.claims.length} {
                              analysis.mode === 'rebuttal' ? 'Debilidades' : 
                              analysis.mode === 'shielding' ? 'Vulnerabilidades' : 
                              'Reclamos'
                            }</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button 
                          onClick={() => handleLoadSaved(analysis)}
                          className="px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 transition-colors"
                        >
                          Cargar
                        </button>
                        <button 
                          onClick={() => handleDeleteSaved(analysis.id)}
                          className="p-2 text-zinc-400 hover:text-red-600 transition-colors"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* VISTA: ANÁLISIS DE DELAY */}
        {activeTab === 'delay' && (
          <div className="animate-in fade-in duration-300">
            <div className="mb-6">
              <h1 className="text-2xl font-bold text-slate-800">Análisis de Delay (AACE 29R-03)</h1>
              <p className="text-slate-600 mt-1">
                Calcula la Ruta Crítica (CPM) e inserta eventos de retraso para evaluar el impacto en el cronograma.
              </p>
            </div>
            <Suspense fallback={<LoadingFallback />}>
              <DelayAnalysis isDriveConnected={isDriveConnected} userId={user?.uid} />
            </Suspense>
          </div>
        )}

        {/* VISTA: RAG CHAT */}
        {activeTab === 'rag' && (
          <div className="animate-in fade-in duration-300">
            <RagChat isDriveConnected={isDriveConnected} userId={user?.uid} />
          </div>
        )}

        {/* VISTA: BIM AWP */}
        {activeTab === 'bim' && (
          <div className="animate-in fade-in duration-300">
            <Suspense fallback={<LoadingFallback />}>
              <BIMToSchedule />
            </Suspense>
          </div>
        )}

        {/* VISTA: REDACCIÓN ACADÉMICA */}
        {activeTab === 'academic' && (
          <div className="animate-in fade-in duration-300">
            <Suspense fallback={<LoadingFallback />}>
              <AcademicWriter isDriveConnected={isDriveConnected} />
            </Suspense>
          </div>
        )}

        {activeTab === 'usage' && (
          <div className="animate-in fade-in duration-300">
            <Suspense fallback={<LoadingFallback />}>
              <UsageDashboard />
            </Suspense>
          </div>
        )}
      </main>

      {/* OVERLAY DE EXPORTACIÓN PDF */}
      {isExporting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-white p-8 rounded-2xl shadow-2xl flex flex-col items-center max-w-sm text-center relative">
            <button 
              onClick={() => {
                setIsExporting(false);
                const element = document.getElementById('dashboard-export-area');
                if (element) element.classList.remove('pdf-exporting');
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 transition-colors"
              title="Cancelar exportación"
            >
              <X size={24} />
            </button>
            <div className="w-16 h-16 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mb-6"></div>
            <h3 className="text-xl font-bold text-zinc-900 mb-2">Generando PDF...</h3>
            <p className="text-zinc-500 text-sm mb-6">
              Procesando gráficos y datos. Por favor, espera un momento.
            </p>
            <button
              onClick={() => {
                setIsExporting(false);
                const element = document.getElementById('dashboard-export-area');
                if (element) element.classList.remove('pdf-exporting');
              }}
              className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors text-sm font-medium"
            >
              Cancelar y volver
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Componente auxiliar para las barras de progreso temáticas
function TopicBar({ label, count, total, color }: { label: string, count: number, total: number, color: string }) {
  const percentage = Math.round((count / total) * 100);
  return (
    <div>
      <div className="flex justify-between text-sm mb-1">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="text-slate-500">{count} docs ({percentage}%)</span>
      </div>
      <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
        <div className={`${color} h-2.5 rounded-full`} style={{ width: `${percentage}%` }}></div>
      </div>
    </div>
  );
}

