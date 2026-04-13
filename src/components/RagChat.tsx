import React, { useState, useEffect } from 'react';
import { Send, Bot, User, Database, Loader2, Cloud, Trash2, CheckCircle2, FileText, Headphones, Play, Square, Volume2 } from 'lucide-react';
import { askRagQuestion, getKnowledgeBaseStats, indexDocumentForRAG, clearKnowledgeBase, generateDocumentBriefing, generateAudioScript } from '../services/rag';
import { extractTextFromPDF } from '../services/gemini';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { doc, getDoc } from 'firebase/firestore';

export function RagChat({ isDriveConnected, userId }: { isDriveConnected?: boolean; userId?: string }) {
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<{role: 'user' | 'assistant', text: string, citations?: string[]}[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isIndexingDrive, setIsIndexingDrive] = useState(false);
  const [indexingProgress, setIndexingProgress] = useState('');
  const [showConfirmClear, setShowConfirmClear] = useState(false);
  
  // NotebookLM features state
  const [activeTab, setActiveTab] = useState<'chat' | 'briefing' | 'audio'>('chat');
  const [briefing, setBriefing] = useState<{summary: string, timeline: string[], actors: string[]} | null>(null);
  const [isGeneratingBriefing, setIsGeneratingBriefing] = useState(false);
  const [audioScript, setAudioScript] = useState<{host1?: string, host2?: string}[]>([]);
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [stats, setStats] = useState<{totalChunks: number, sources: string[]}>({ totalChunks: 0, sources: [] });

  const loadStats = async () => {
    const newStats = await getKnowledgeBaseStats();
    setStats(newStats);
  };

  useEffect(() => {
    loadStats();
  }, []);

  const handleSend = async () => {
    if (!query.trim()) return;
    
    const userMsg = query;
    setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setQuery('');
    setIsLoading(true);
    
    try {
      const response = await askRagQuestion(userMsg);
      setMessages(prev => [...prev, { role: 'assistant', text: response.text, citations: response.citations }]);
    } catch (error) {
      console.error("RAG Error:", error);
      setMessages(prev => [...prev, { role: 'assistant', text: "Hubo un error al consultar la base de conocimientos." }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleIndexDrive = async () => {
    if (!isDriveConnected) return;
    
    setIsIndexingDrive(true);
    setIndexingProgress('Buscando documentos en Drive...');
    
    try {
      let accessToken = '';
      if (userId) {
        const path = `users/${userId}/config/google_drive`;
        try {
          const driveDoc = await getDoc(doc(db, path));
          if (driveDoc.exists()) {
            const driveData = driveDoc.data();
            const tokens = driveData.tokens;
            if (tokens) {
              const tokensObj = typeof tokens === 'string' ? JSON.parse(tokens) : tokens;
              accessToken = tokensObj.access_token || tokensObj;
            }
          }
        } catch (e) {
          handleFirestoreError(e, OperationType.GET, path);
        }
      }
      
      const headers = accessToken ? { 'Authorization': `Bearer ${encodeURIComponent(accessToken)}` } : {};
      
      const searchRes = await fetch('/api/drive/search', { headers });
      if (!searchRes.ok) throw new Error("Error al buscar en Drive");
      
      const files = await searchRes.json();
      if (!files || files.length === 0) {
        setIndexingProgress('No se encontraron documentos compatibles en Drive.');
        setTimeout(() => setIsIndexingDrive(false), 3000);
        return;
      }
      
      let lastIndexedSource = '';
      const filePromises = files.slice(0, 10).map(async (file: any) => {
        try {
          const readRes = await fetch(`/api/drive/read/${file.id}`, { headers });
          if (!readRes.ok) return null;
          
          const fileData = await readRes.json();
          let textContent = fileData.content || "";
          
          if (fileData.base64) {
            if (fileData.mimeType === 'application/pdf') {
              textContent = await extractTextFromPDF(fileData.base64, file.name);
            }
          }

          if (textContent && textContent.trim() && !textContent.includes('[Archivo:')) {
            await indexDocumentForRAG(textContent, file.name);
            lastIndexedSource = file.name;
            return file.name;
          }
        } catch (e) {
          console.error(`Error indexing file ${file.name}:`, e);
        }
        return null;
      });
      
      setIndexingProgress(`Indexando ${Math.min(files.length, 10)} documentos en paralelo...`);
      const results = await Promise.all(filePromises);
      const indexedCount = results.filter(r => r !== null).length;
      
      setIndexingProgress(`¡Éxito! Se indexaron ${indexedCount} documentos de Drive.`);
      
      // Generate briefing automatically for the last indexed document
      if (lastIndexedSource) {
        generateBriefing(lastIndexedSource);
      }

      setTimeout(() => {
        setIsIndexingDrive(false);
        setIndexingProgress('');
      }, 3000);
    } catch (error) {
      console.error("Error indexing Drive:", error);
      setIndexingProgress('Error al indexar Drive.');
      setTimeout(() => setIsIndexingDrive(false), 3000);
    }
  };

  const generateBriefing = async (sourceName: string) => {
    setIsGeneratingBriefing(true);
    try {
      const data = await generateDocumentBriefing(sourceName);
      setBriefing(data);
    } catch (e) {
      console.error(e);
    } finally {
      setIsGeneratingBriefing(false);
    }
  };

  const handleGenerateAudio = async () => {
    if (stats.sources.length === 0) return;
    setIsGeneratingAudio(true);
    try {
      const script = await generateAudioScript(stats.sources[0]);
      setAudioScript(script);
    } catch (e) {
      console.error(e);
    } finally {
      setIsGeneratingAudio(false);
    }
  };

  const playAudioScript = () => {
    if (!window.speechSynthesis) return;
    
    if (isPlaying) {
      window.speechSynthesis.cancel();
      setIsPlaying(false);
      return;
    }

    setIsPlaying(true);
    let delay = 0;
    
    audioScript.forEach((line, index) => {
      const text = line.host1 || line.host2 || '';
      const utterance = new SpeechSynthesisUtterance(text);
      
      // Try to assign different voices to hosts if available
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 1) {
        if (line.host1) utterance.voice = voices[0];
        if (line.host2) utterance.voice = voices[1];
      }
      
      utterance.rate = 1.1;
      utterance.pitch = line.host1 ? 1 : 1.2;
      
      if (index === audioScript.length - 1) {
        utterance.onend = () => setIsPlaying(false);
      }
      
      window.speechSynthesis.speak(utterance);
    });
  };

  // Stop audio when unmounting
  useEffect(() => {
    return () => {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    };
  }, []);

  const handleClearKB = () => {
    clearKnowledgeBase();
    setMessages([]);
    setBriefing(null);
    setAudioScript([]);
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    setIsPlaying(false);
    setShowConfirmClear(false);
  };

  return (
    <div className="flex flex-col h-[600px] bg-white rounded-2xl shadow-sm border border-zinc-200 overflow-hidden">
      <div className="p-4 bg-zinc-50 border-b border-zinc-200 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Database className="text-emerald-600" size={20} />
            <h3 className="font-medium text-zinc-900">Asistente RAG (Estilo NotebookLM)</h3>
          </div>
          <div className="flex items-center gap-3">
            {isDriveConnected && (
              <button
                onClick={handleIndexDrive}
                disabled={isIndexingDrive}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-600 rounded-lg text-xs font-bold hover:bg-blue-100 transition-all border border-blue-200 disabled:opacity-50"
              >
                {isIndexingDrive ? <Loader2 size={14} className="animate-spin" /> : <Cloud size={14} />}
                {isIndexingDrive ? 'Indexando...' : 'Indexar Drive'}
              </button>
            )}
            <div className="relative">
              <button
                onClick={() => setShowConfirmClear(!showConfirmClear)}
                className="p-1.5 text-zinc-400 hover:text-red-500 transition-colors"
                title="Vaciar Base de Conocimientos"
              >
                <Trash2 size={16} />
              </button>
              {showConfirmClear && (
                <div className="absolute right-0 top-full mt-2 w-48 bg-white border border-zinc-200 rounded-xl shadow-xl p-3 z-20">
                  <p className="text-[10px] text-zinc-600 mb-2 font-medium">¿Vaciar base de conocimientos?</p>
                  <div className="flex gap-2">
                    <button 
                      onClick={handleClearKB}
                      className="flex-1 py-1 bg-red-600 text-white rounded-lg text-[10px] font-bold hover:bg-red-700"
                    >
                      Sí, vaciar
                    </button>
                    <button 
                      onClick={() => setShowConfirmClear(false)}
                      className="flex-1 py-1 bg-zinc-100 text-zinc-600 rounded-lg text-[10px] font-bold hover:bg-zinc-200"
                    >
                      No
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="text-xs text-zinc-500 bg-white px-2 py-1.5 rounded-md border border-zinc-200 font-medium">
              {stats.totalChunks} fragmentos | {stats.sources.length} fuentes
            </div>
          </div>
        </div>

        {/* NotebookLM Tabs */}
        <div className="flex gap-2 border-b border-zinc-200 pb-1">
          <button 
            onClick={() => setActiveTab('chat')}
            className={`px-3 py-1.5 text-xs font-medium rounded-t-lg transition-colors ${activeTab === 'chat' ? 'bg-white text-emerald-600 border border-b-0 border-zinc-200' : 'text-zinc-500 hover:text-zinc-700'}`}
          >
            Chat & Citas
          </button>
          <button 
            onClick={() => {
              setActiveTab('briefing');
              if (!briefing && stats.sources.length > 0) generateBriefing(stats.sources[0]);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-t-lg transition-colors ${activeTab === 'briefing' ? 'bg-white text-emerald-600 border border-b-0 border-zinc-200' : 'text-zinc-500 hover:text-zinc-700'}`}
          >
            Guía de Estudio
          </button>
          <button 
            onClick={() => setActiveTab('audio')}
            className={`px-3 py-1.5 text-xs font-medium rounded-t-lg transition-colors ${activeTab === 'audio' ? 'bg-white text-emerald-600 border border-b-0 border-zinc-200' : 'text-zinc-500 hover:text-zinc-700'}`}
          >
            Resumen en Audio
          </button>
        </div>
      </div>
      
      {isIndexingDrive && (
        <div className="bg-blue-600 text-white px-4 py-2 text-xs flex items-center gap-2 animate-pulse">
          <Loader2 size={12} className="animate-spin" />
          <span>{indexingProgress}</span>
        </div>
      )}
      
      <div className="flex-1 overflow-y-auto p-4 bg-zinc-50/50">
        {activeTab === 'chat' && (
          <div className="space-y-4">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-zinc-400 space-y-3 mt-20">
                <Bot size={48} className="opacity-20" />
                <p className="text-sm text-center max-w-xs">
                  Haz preguntas sobre los documentos que has analizado. La IA buscará en la base de datos y citará sus fuentes.
                </p>
              </div>
            ) : (
              messages.map((msg, i) => (
                <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${msg.role === 'user' ? 'bg-emerald-100 text-emerald-600' : 'bg-zinc-100 text-zinc-600'}`}>
                    {msg.role === 'user' ? <User size={16} /> : <Bot size={16} />}
                  </div>
                  <div className={`flex flex-col gap-1 max-w-[80%] ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div className={`px-4 py-2 rounded-2xl ${msg.role === 'user' ? 'bg-emerald-600 text-white rounded-tr-none' : 'bg-white border border-zinc-200 text-zinc-800 rounded-tl-none shadow-sm'}`}>
                      <p className="text-sm whitespace-pre-wrap">{msg.text}</p>
                    </div>
                    {msg.citations && msg.citations.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {msg.citations.map((cite, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-600 border border-blue-100 rounded text-[10px] font-medium">
                            <FileText size={10} />
                            {cite.substring(0, 20)}{cite.length > 20 ? '...' : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            {isLoading && (
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-zinc-100 text-zinc-600 flex items-center justify-center shrink-0">
                  <Bot size={16} />
                </div>
                <div className="px-4 py-3 rounded-2xl bg-white border border-zinc-200 text-zinc-800 rounded-tl-none flex items-center gap-2 shadow-sm">
                  <Loader2 size={14} className="animate-spin" />
                  <span className="text-xs text-zinc-500">Buscando y citando fuentes...</span>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'briefing' && (
          <div className="max-w-2xl mx-auto">
            {isGeneratingBriefing ? (
              <div className="flex flex-col items-center justify-center py-20 text-zinc-500 gap-3">
                <Loader2 size={32} className="animate-spin text-emerald-500" />
                <p className="text-sm font-medium">Generando Guía de Estudio...</p>
              </div>
            ) : briefing ? (
              <div className="space-y-6">
                <div className="bg-white p-5 rounded-xl border border-zinc-200 shadow-sm">
                  <h4 className="text-sm font-bold text-zinc-900 mb-3 flex items-center gap-2">
                    <FileText size={16} className="text-emerald-600" />
                    Resumen Ejecutivo
                  </h4>
                  <p className="text-sm text-zinc-700 leading-relaxed">{briefing.summary}</p>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-white p-5 rounded-xl border border-zinc-200 shadow-sm">
                    <h4 className="text-sm font-bold text-zinc-900 mb-3">Línea de Tiempo</h4>
                    <ul className="space-y-2">
                      {briefing.timeline.map((item, idx) => (
                        <li key={idx} className="text-xs text-zinc-700 flex gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                  
                  <div className="bg-white p-5 rounded-xl border border-zinc-200 shadow-sm">
                    <h4 className="text-sm font-bold text-zinc-900 mb-3">Actores Clave</h4>
                    <ul className="space-y-2">
                      {briefing.actors.map((item, idx) => (
                        <li key={idx} className="text-xs text-zinc-700 flex gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-20">
                <p className="text-sm text-zinc-500 mb-4">Sube un documento para generar una guía de estudio automática.</p>
                {stats.sources.length > 0 && (
                  <button onClick={() => generateBriefing(stats.sources[0])} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700">
                    Generar Guía Ahora
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'audio' && (
          <div className="max-w-2xl mx-auto">
            <div className="bg-zinc-900 text-white p-6 rounded-2xl shadow-lg mb-6 flex flex-col items-center justify-center text-center relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-emerald-900/40 to-blue-900/40" />
              <Headphones size={48} className="text-emerald-400 mb-4 relative z-10" />
              <h3 className="text-xl font-bold mb-2 relative z-10">Resumen en Audio (Podcast)</h3>
              <p className="text-sm text-zinc-400 max-w-md mb-6 relative z-10">
                Escucha a dos presentadores de IA discutir los puntos más importantes de tu reclamación o documento.
              </p>
              
              <div className="relative z-10 flex gap-3">
                {audioScript.length === 0 ? (
                  <button 
                    onClick={handleGenerateAudio}
                    disabled={isGeneratingAudio || stats.sources.length === 0}
                    className="flex items-center gap-2 px-6 py-3 bg-emerald-600 text-white rounded-full font-bold hover:bg-emerald-500 disabled:opacity-50 transition-all"
                  >
                    {isGeneratingAudio ? <Loader2 size={18} className="animate-spin" /> : <Volume2 size={18} />}
                    {isGeneratingAudio ? 'Escribiendo guion...' : 'Generar Podcast'}
                  </button>
                ) : (
                  <button 
                    onClick={playAudioScript}
                    className={`flex items-center gap-2 px-6 py-3 rounded-full font-bold transition-all ${isPlaying ? 'bg-red-500 hover:bg-red-400' : 'bg-emerald-600 hover:bg-emerald-500'}`}
                  >
                    {isPlaying ? <Square size={18} /> : <Play size={18} />}
                    {isPlaying ? 'Detener' : 'Reproducir Audio'}
                  </button>
                )}
              </div>
            </div>

            {audioScript.length > 0 && (
              <div className="bg-white rounded-xl border border-zinc-200 shadow-sm p-5 space-y-4">
                <h4 className="text-sm font-bold text-zinc-900 border-b border-zinc-100 pb-2">Transcripción del Guion</h4>
                {audioScript.map((line, idx) => (
                  <div key={idx} className={`flex gap-3 ${line.host1 ? '' : 'flex-row-reverse'}`}>
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 font-bold text-xs ${line.host1 ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}`}>
                      {line.host1 ? 'H1' : 'H2'}
                    </div>
                    <div className={`p-3 rounded-xl text-sm max-w-[85%] ${line.host1 ? 'bg-zinc-50 text-zinc-800 rounded-tl-none' : 'bg-blue-50 text-blue-900 rounded-tr-none'}`}>
                      {line.host1 || line.host2}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      
      {activeTab === 'chat' && (
        <div className="p-4 bg-white border-t border-zinc-200">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder="Ej. ¿Cuáles fueron los retrasos en enero?"
              className="flex-1 bg-zinc-50 border border-zinc-200 rounded-xl px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
              disabled={isLoading || stats.totalChunks === 0}
            />
            <button
              onClick={handleSend}
              disabled={isLoading || !query.trim() || stats.totalChunks === 0}
              className="p-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <Send size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
