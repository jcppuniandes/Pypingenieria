import React, { useState, useEffect } from 'react';
import { Mail, RefreshCw, ExternalLink, CheckCircle, AlertCircle, Loader2, MessageSquare, Reply, Zap, LogOut, Paperclip, Save, Briefcase, Send, FileText, Mic } from 'lucide-react';
import { auth, db } from '../firebase';
import { doc, getDoc, setDoc, onSnapshot, collection, query, where, getDocs } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { CallRecorder } from './CallRecorder';
import { GoogleGenAI } from '../lib/gemini-monitor';
import { toast } from 'sonner';

interface Email {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  body?: string;
  attachments?: {
    filename: string;
    mimeType: string;
    data: string;
  }[];
}

export const EmailMonitor: React.FC = () => {
  const [emails, setEmails] = useState<Email[]>([]);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'emails' | 'drafts'>('emails');
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingDrafts, setIsLoadingDrafts] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedEmail, setSelectedEmail] = useState<Email | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const [linked, setLinked] = useState(false);
  const [isGmailConnected, setIsGmailConnected] = useState(false);
  const [gmailEmail, setGmailEmail] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const lastGeneratedId = React.useRef<string | null>(null);

  const [emailMetadata, setEmailMetadata] = useState<any>(null);

  const generateReply = async (isManual = false) => {
    if (!selectedEmail) return;
    if (!isManual && lastGeneratedId.current === selectedEmail.id) return;
    
    setIsGenerating(true);
    lastGeneratedId.current = selectedEmail.id;
    
    try {
      // Initialize Gemini
      const apiKey = process.env.GEMINI_API_KEY || import.meta.env.VITE_GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error("API Key de Gemini no configurada");
      }
      const ai = new GoogleGenAI({ apiKey });
      
      const parts: any[] = [];
      
      // Add email text
      parts.push({
        text: `Eres un asistente experto en gestión de encargos periciales y auditoría forense para Juan Carlos Peñaranda Pimienta.
Tu tarea es analizar este correo de encargo de Zona Gestión.

Correo de: ${selectedEmail.from}
Asunto: ${selectedEmail.subject}
Cuerpo: ${selectedEmail.body || selectedEmail.snippet}

Instrucciones de análisis y redacción:
1. Determina si el correo es un nuevo encargo (OT - Orden de Trabajo).
2. Extrae la información clave del encargo (Tema, Carrera/Disciplina, Tipo de documento, Número de páginas, Formato/Normativa).
3. Si es un encargo, redacta una respuesta de ACEPTACIÓN formal.
4. Menciona que has revisado los detalles y los adjuntos (si los hay) y que confirmas la viabilidad para cumplir con el plazo de entrega solicitado.
5. Si el correo pide correcciones, confirma que se realizarán según lo solicitado.
6. Mantén el tono profesional, amable y directo. Firma como "Juan Carlos Peñaranda Pimienta". Usa un español neutro y redacta en tercera persona del singular. No incluyas el asunto en la respuesta.

IMPORTANTE: Debes responder ÚNICAMENTE con un objeto JSON válido con la siguiente estructura:
{
  "isOT": boolean, // true si es una Orden de Trabajo nueva o corrección
  "replyText": "string", // El texto de la respuesta redactada
  "metadata": {
    "topic": "string", // El tema del proyecto
    "career": "string", // La carrera o disciplina
    "docType": "string", // El tipo de documento (ej. Tesis de Grado)
    "pages": number, // Número de páginas
    "format": "string" // Tipo de bibliografía o formato (ej. APA 7)
  }
}`
      });

      // Add attachments if any
      if (selectedEmail.attachments && selectedEmail.attachments.length > 0) {
        for (const attachment of selectedEmail.attachments) {
          // Only process PDFs or text/images for now to avoid unsupported types
          if (attachment.mimeType.includes('pdf') || attachment.mimeType.includes('image') || attachment.mimeType.includes('text')) {
            parts.push({
              inlineData: {
                mimeType: attachment.mimeType,
                data: attachment.data
              }
            });
          }
        }
        parts.push({
          text: `\n\n(Se han incluido los documentos adjuntos para tu análisis).`
        });
      }

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: { parts },
        config: {
          responseMimeType: "application/json"
        }
      });

      if (response.text) {
        try {
          const result = JSON.parse(response.text);
          setReplyText(result.replyText || '');
          setEmailMetadata({
            isOT: result.isOT || false,
            ...result.metadata
          });
        } catch (e) {
          console.error("Error parsing JSON response:", e);
          setReplyText(response.text);
        }
      }
    } catch (err: any) {
      console.error("Error generating reply:", err);
      toast.error("Error al generar respuesta: " + err.message);
    } finally {
      setIsGenerating(false);
    }
  };

  useEffect(() => {
    let unsubscribeSnapshot: () => void;
    
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (user) {
        fetchEmails();
        fetchDrafts(user.uid);
        const path = `users/${user.uid}/config/gmail`;
        unsubscribeSnapshot = onSnapshot(doc(db, path), (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            setIsGmailConnected(!!data.tokens);
            setGmailEmail(data.email || null);
          } else {
            setIsGmailConnected(false);
            setGmailEmail(null);
          }
        });
      } else {
        setIsGmailConnected(false);
        setGmailEmail(null);
        setEmails([]);
        setDrafts([]);
        if (unsubscribeSnapshot) unsubscribeSnapshot();
      }
    });
    
    return () => {
      unsubscribeAuth();
      if (unsubscribeSnapshot) unsubscribeSnapshot();
    };
  }, []);

  const getAuthHeaders = async () => {
    const userId = auth.currentUser?.uid;
    if (!userId) return {};
    
    const path = `users/${userId}/config/gmail`;
    try {
      const driveDoc = await getDoc(doc(db, path));
      if (driveDoc.exists()) {
        const driveData = driveDoc.data();
        const tokens = driveData.tokens;
        if (tokens) {
          const tokensStr = typeof tokens === 'string' ? tokens : JSON.stringify(tokens);
          const base64Tokens = btoa(unescape(encodeURIComponent(tokensStr)));
          return { 'Authorization': `Bearer ${base64Tokens}` };
        }
      }
    } catch (e) {
      console.error("Error fetching tokens:", e);
    }
    return {};
  };

  const handleConnectGmail = async () => {
    try {
      const origin = encodeURIComponent(window.location.origin);
      const res = await fetch(`/api/auth/google/url?origin=${origin}&service=gmail`);
      if (!res.ok) {
        throw new Error("Error del servidor al obtener URL de autenticación");
      }
      const data = await res.json();
      if (data.error) {
        toast.error(data.error);
        return;
      }
      
      const popup = window.open(data.url, 'google_auth_gmail', 'width=600,height=700');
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
            if (statusData.connected && auth.currentUser) {
              clearInterval(pollTimer);
              if (popup && !popup.closed) {
                popup.close();
              }
              
              // Save to Firestore if tokens are present
              if (statusData.tokens) {
                const path = `users/${auth.currentUser.uid}/config/gmail`;
                try {
                  await setDoc(doc(db, path), {
                    tokens: statusData.tokens,
                    email: statusData.email || '',
                    updatedAt: Date.now()
                  });
                  toast.success('Gmail conectado con éxito. Ahora puedes monitorear y responder correos.');
                } catch (e) {
                  console.error("Error saving tokens from polling:", e);
                }
              }
              
              // The onSnapshot listener will automatically update the UI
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
      toast.error(`Error al conectar con Gmail: ${errorMessage}\n\nVerifica que:\n1. Las credenciales GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET estén configuradas.\n2. El popup no haya sido bloqueado por el navegador.`);
    }
  };

  const handleDisconnectGmail = async (customError?: string | any) => {
    const errorMsg = typeof customError === 'string' ? customError : undefined;
    const userId = auth.currentUser?.uid;
    if (!userId) return;
    
    const path = `users/${userId}/config/gmail`;
    try {
      await setDoc(doc(db, path), {
        tokens: null,
        email: null,
        updatedAt: Date.now()
      });
      if (!errorMsg) {
        toast.success('Gmail desconectado con éxito.');
      }
      setEmails([]);
      setSelectedEmail(null);
      setError(errorMsg || 'No conectado a Gmail');
    } catch (e) {
      console.error("Error disconnecting Gmail:", e);
      if (!errorMsg) {
        toast.error('Error al desconectar Gmail.');
      }
    }
  };

  const fetchEmails = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      // Filtrar correos no leídos y que provengan del dominio zonagestion.com
      const response = await fetch('/api/gmail/list?q=is:unread+from:zonagestion.com', { headers });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const errMsg = errData.details || errData.error || 'Error al obtener correos';
        
        if (errMsg === 'invalid_grant' || errData.error === 'invalid_grant') {
          throw new Error('invalid_grant');
        }

        if (response.status === 401) throw new Error('No conectado a Gmail');
        
        if (errMsg.includes('insufficient authentication scopes')) {
          throw new Error('Faltan permisos de Gmail. Haz clic en el botón de "Conectar Gmail" y asegúrate de MARCAR TODAS LAS CASILLAS en la pantalla de permisos.');
        }
        
        throw new Error(errMsg);
      }
      const data = await response.json();
      setEmails(data);
    } catch (err: any) {
      if (err.message === 'invalid_grant') {
        handleDisconnectGmail('La sesión de Google ha expirado o los permisos fueron revocados. Por favor, vuelve a conectar tu cuenta.');
      } else {
        setError(err.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const fetchDrafts = async (userId: string) => {
    setIsLoadingDrafts(true);
    try {
      const q = query(
        collection(db, `users/${userId}/emailHistory`),
        where('status', '==', 'draft')
      );
      const querySnapshot = await getDocs(q);
      const draftsData = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setDrafts(draftsData);
    } catch (err) {
      console.error("Error fetching drafts:", err);
    } finally {
      setIsLoadingDrafts(false);
    }
  };

  const approveDraft = async (draft: any) => {
    setIsSending(true);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch('/api/gmail/send', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...headers
        },
        body: JSON.stringify({
          to: draft.to,
          subject: draft.subject,
          body: draft.body,
          threadId: draft.threadId,
          messageId: draft.messageId
        })
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const errMsg = errData.details || errData.error || 'Error al enviar el borrador';
        if (errMsg === 'invalid_grant' || errData.error === 'invalid_grant') {
          throw new Error('invalid_grant');
        }
        throw new Error(errMsg);
      }

      // Update status to sent
      if (auth.currentUser) {
        const path = `users/${auth.currentUser.uid}/emailHistory/${draft.id}`;
        await setDoc(doc(db, path), { ...draft, status: 'sent' });
      }

      toast.success('Borrador enviado con éxito');
      fetchDrafts(auth.currentUser!.uid);
    } catch (err: any) {
      if (err.message === 'invalid_grant') {
        handleDisconnectGmail('La sesión de Google ha expirado o los permisos fueron revocados. Por favor, vuelve a conectar tu cuenta.');
      } else {
        toast.error(err.message);
      }
    } finally {
      setIsSending(false);
    }
  };

  const readEmail = async (id: string) => {
    setIsReading(true);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`/api/gmail/read/${id}`, { headers });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const errMsg = errData.details || errData.error || 'Error al leer el correo';
        if (errMsg.includes('insufficient authentication scopes')) {
          throw new Error('Faltan permisos de Gmail. Haz clic en el botón de "Conectar Gmail" y asegúrate de MARCAR TODAS LAS CASILLAS en la pantalla de permisos.');
        }
        if (errMsg === 'invalid_grant' || errData.error === 'invalid_grant') {
          throw new Error('invalid_grant');
        }
        throw new Error(errMsg);
      }
      const data = await response.json();
      setSelectedEmail(data);
    } catch (err: any) {
      if (err.message === 'invalid_grant') {
        handleDisconnectGmail('La sesión de Google ha expirado o los permisos fueron revocados. Por favor, vuelve a conectar tu cuenta.');
      } else {
        toast.error(err.message);
      }
    } finally {
      setIsReading(false);
    }
  };

  const sendReply = async () => {
    if (!selectedEmail || !replyText.trim()) return;
    setIsSending(true);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch('/api/gmail/send', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...headers
        },
        body: JSON.stringify({
          to: selectedEmail.from.match(/<(.+)>/)?.[1] || selectedEmail.from,
          subject: `Re: ${selectedEmail.subject}`,
          body: replyText,
          threadId: selectedEmail.threadId,
          messageId: selectedEmail.id // Pass messageId to mark as read
        })
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const errMsg = errData.details || errData.error || 'Error al enviar respuesta';
        if (errMsg.includes('insufficient authentication scopes')) {
          throw new Error('Faltan permisos de Gmail. Haz clic en el botón de "Conectar Gmail" y asegúrate de MARCAR TODAS LAS CASILLAS en la pantalla de permisos.');
        }
        if (errMsg === 'invalid_grant' || errData.error === 'invalid_grant') {
          throw new Error('invalid_grant');
        }
        throw new Error(errMsg);
      }

      // Save to history
      if (auth.currentUser) {
        const historyId = `email_${Date.now()}`;
        const path = `users/${auth.currentUser.uid}/emailHistory/${historyId}`;
        await setDoc(doc(db, path), {
          id: historyId,
          date: Date.now(),
          subject: selectedEmail.subject,
          to: selectedEmail.from,
          body: replyText,
          status: 'sent',
          uid: auth.currentUser.uid
        });
      }

      toast.success('Respuesta enviada con éxito');
      setReplyText('');
      setSelectedEmail(null);
      fetchEmails();
    } catch (err: any) {
      if (err.message === 'invalid_grant') {
        handleDisconnectGmail('La sesión de Google ha expirado o los permisos fueron revocados. Por favor, vuelve a conectar tu cuenta.');
      } else {
        toast.error(err.message);
      }
    } finally {
      setIsSending(false);
    }
  };

  const saveAsDraft = async () => {
    if (!selectedEmail || !replyText.trim() || !auth.currentUser) return;
    setIsSaving(true);
    try {
      const historyId = `email_${Date.now()}`;
      const path = `users/${auth.currentUser.uid}/emailHistory/${historyId}`;
      await setDoc(doc(db, path), {
        id: historyId,
        date: Date.now(),
        subject: selectedEmail.subject,
        to: selectedEmail.from,
        body: replyText,
        status: 'draft',
        uid: auth.currentUser.uid,
        threadId: selectedEmail.threadId,
        messageId: selectedEmail.id
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      console.error("Error saving draft:", err);
      toast.error("Error al guardar el borrador.");
    } finally {
      setIsSaving(false);
    }
  };

  const linkToTask = async () => {
    if (!selectedEmail || !auth.currentUser) return;
    setIsLinking(true);
    try {
      const taskId = `task_${Date.now()}`;
      const path = `users/${auth.currentUser.uid}/workTasks/${taskId}`;
      await setDoc(doc(db, path), {
        id: taskId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        status: 'pending',
        emailSubject: selectedEmail.subject,
        emailBody: selectedEmail.body || selectedEmail.snippet,
        emailFrom: selectedEmail.from,
        title: selectedEmail.subject,
        uid: auth.currentUser.uid,
        metadata: emailMetadata || null
      });
      setLinked(true);
      setTimeout(() => setLinked(false), 3000);
      toast.success("Encargo vinculado a un nuevo trabajo en el módulo de Redacción.");
    } catch (err: any) {
      console.error("Error linking task:", err);
      toast.error("Error al vincular el encargo.");
    } finally {
      setIsLinking(false);
    }
  };

  useEffect(() => {
    if (isGmailConnected) {
      fetchEmails();
      // Polling cada 2 minutos para monitoreo automático
      const interval = setInterval(fetchEmails, 120000);
      return () => clearInterval(interval);
    } else {
      setEmails([]);
      setError('No conectado a Gmail');
    }
  }, [isGmailConnected]);

  // Auto-selección y análisis del primer correo nuevo
  useEffect(() => {
    if (emails.length > 0 && !selectedEmail && !isLoading) {
      const firstEmail = emails[0];
      readEmail(firstEmail.id);
    }
  }, [emails, selectedEmail, isLoading]);

  // Auto-generación de respuesta cuando se selecciona un correo nuevo automáticamente
  useEffect(() => {
    if (selectedEmail && !replyText && !isGenerating && !isReading) {
      generateReply();
    }
  }, [selectedEmail, isReading]);

  const isZonaGestionEmail = selectedEmail?.from.includes('zonagestion.com');

  // Calculate deadline (4 hours from email date)
  const getDeadlineInfo = (dateStr: string) => {
    const emailDate = new Date(dateStr);
    const deadline = new Date(emailDate.getTime() + 4 * 60 * 60 * 1000);
    const now = new Date();
    const diff = deadline.getTime() - now.getTime();
    const hoursLeft = Math.floor(diff / (1000 * 60 * 60));
    const minsLeft = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    
    return {
      deadline,
      isExpired: diff < 0,
      timeLeft: `${hoursLeft}h ${minsLeft}m`,
      isUrgent: diff > 0 && diff < 60 * 60 * 1000 // less than 1 hour
    };
  };

  const deadlineInfo = selectedEmail ? getDeadlineInfo(selectedEmail.date) : null;

  return (
    <div className="flex flex-col h-full bg-slate-50 rounded-3xl overflow-hidden border border-slate-200 shadow-sm">
      <div className="p-6 bg-white border-b border-slate-100 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Mail className="text-indigo-600" /> Monitor de Encargos (Gmail)
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-1">Pendiente de correos de España mientras descansas en Colombia.</p>
        </div>
        <div className="flex items-center gap-3">
          {isGmailConnected && (
            <div className="flex items-center gap-3 bg-indigo-500/10 border border-indigo-500/20 px-4 py-2 rounded-xl">
              <div className="flex flex-col">
                <div className="flex items-center gap-2 text-indigo-600 text-[10px] font-bold uppercase tracking-wider">
                  <Mail size={14} />
                  GMAIL CONECTADO
                </div>
              </div>
              <button 
                onClick={handleDisconnectGmail}
                className="text-slate-400 hover:text-indigo-600 transition-colors ml-1"
                title="Desconectar Gmail"
              >
                <LogOut size={16} />
              </button>
            </div>
          )}
          {error && (error.includes('No conectado') || error.includes('Faltan permisos') || error.includes('expirado') || error.includes('revocados')) && !isGmailConnected && (
            <button
              onClick={handleConnectGmail}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-2"
            >
              <Mail size={16} />
              Conectar Gmail
            </button>
          )}
          <button 
            onClick={fetchEmails}
            disabled={isLoading}
            className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-full transition-all"
          >
            <RefreshCw size={20} className={isLoading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* List */}
        <div className="w-1/4 border-r border-slate-100 overflow-y-auto bg-white flex-shrink-0">
          <div className="flex border-b border-slate-100">
            <button
              onClick={() => setActiveTab('emails')}
              className={`flex-1 py-3 text-xs font-bold ${activeTab === 'emails' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-400'}`}
            >
              Emails
            </button>
            <button
              onClick={() => setActiveTab('drafts')}
              className={`flex-1 py-3 text-xs font-bold ${activeTab === 'drafts' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-400'}`}
            >
              Borradores ({drafts.length})
            </button>
          </div>
          {activeTab === 'emails' ? (
            error ? (
              <div className="p-8 text-center flex flex-col items-center">
                <AlertCircle size={40} className="mx-auto text-rose-500 mb-4 opacity-20" />
                <p className="text-sm font-bold text-slate-600 mb-4">{error}</p>
                {(error.includes('No conectado') || error.includes('Faltan permisos')) && (
                  <button
                    onClick={handleConnectGmail}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-2"
                  >
                    <Mail size={16} />
                    Conectar Gmail
                  </button>
                )}
              </div>
            ) : emails.length === 0 && !isLoading ? (
              <div className="p-8 text-center">
                <CheckCircle size={40} className="mx-auto text-emerald-500 mb-4 opacity-20" />
                <p className="text-sm font-bold text-slate-600">¡Todo al día!</p>
                <p className="text-xs text-slate-400 mt-2">No hay correos no leídos relacionados con encargos.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50">
                {emails.map((email) => (
                  <button
                    key={email.id}
                    onClick={() => readEmail(email.id)}
                    className={`w-full text-left p-4 hover:bg-slate-50 transition-colors flex flex-col gap-1 ${selectedEmail?.id === email.id ? 'bg-indigo-50/50 border-l-4 border-indigo-600' : ''}`}
                  >
                    <div className="flex justify-between items-start">
                      <span className="text-[10px] font-black text-indigo-600 uppercase tracking-wider truncate max-w-[150px]">
                        {email.from.split('<')[0].trim()}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">
                        {new Date(email.date).toLocaleDateString()}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-800 truncate">{email.subject}</h3>
                    <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">{email.snippet}</p>
                  </button>
                ))}
              </div>
            )
          ) : (
            <div className="p-8 text-center">
              <FileText size={40} className="mx-auto text-amber-500 mb-4 opacity-20" />
              <p className="text-sm font-bold text-slate-600">Borradores Pendientes</p>
              <p className="text-xs text-slate-400 mt-2">Revisa la tabla a la derecha para aprobar y enviar tus respuestas.</p>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto bg-slate-50/30 p-6">
          {activeTab === 'drafts' ? (
            <div className="max-w-5xl mx-auto space-y-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-2xl font-black text-slate-900 flex items-center gap-2">
                  <FileText className="text-amber-500" /> Borradores por Aprobar
                </h2>
              </div>
              <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100">
                        <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider whitespace-nowrap">Fecha</th>
                        <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider">Asunto</th>
                        <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider">Respuesta Propuesta</th>
                        <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {drafts.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-8 text-center text-slate-500 text-sm">No hay borradores pendientes de aprobación.</td>
                        </tr>
                      ) : (
                        drafts.map(draft => (
                          <tr key={draft.id} className="hover:bg-slate-50 transition-colors group">
                            <td className="p-4 text-xs text-slate-500 whitespace-nowrap align-top">
                              {new Date(draft.date).toLocaleDateString()}
                            </td>
                            <td className="p-4 text-sm font-bold text-slate-800 align-top max-w-[200px] truncate" title={draft.subject}>
                              {draft.subject}
                            </td>
                            <td className="p-4 text-xs text-slate-600 align-top max-w-md">
                              <div className="whitespace-pre-wrap line-clamp-3 group-hover:line-clamp-none transition-all">
                                {draft.body}
                              </div>
                            </td>
                            <td className="p-4 text-right align-top whitespace-nowrap">
                              <button
                                onClick={() => approveDraft(draft)}
                                disabled={isSending}
                                className="px-4 py-2 bg-indigo-600 text-white text-xs font-bold rounded-xl hover:bg-indigo-500 transition-colors disabled:opacity-50 flex items-center gap-2 ml-auto"
                              >
                                {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                                Aprobar y Enviar
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : isReading ? (
            <div className="h-full flex items-center justify-center">
              <Loader2 className="animate-spin text-indigo-600" size={32} />
            </div>
          ) : selectedEmail ? (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-200">
                <div className="mb-6 pb-6 border-b border-slate-100">
                  <div className="flex items-center gap-3 mb-2">
                    <h2 className="text-2xl font-black text-slate-900">{selectedEmail.subject}</h2>
                    {emailMetadata && emailMetadata.isOT && (
                      <span className="px-2 py-1 bg-indigo-100 text-indigo-700 text-[10px] font-black uppercase tracking-wider rounded-lg">
                        Orden de Trabajo (OT)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-sm text-slate-500">
                    <span className="font-bold text-slate-700">De:</span> {selectedEmail.from}
                  </div>
                  <div className="flex items-center gap-2 text-sm text-slate-500 mt-1">
                    <span className="font-bold text-slate-700">Fecha:</span> {selectedEmail.date}
                  </div>
                  {isZonaGestionEmail && deadlineInfo && (
                    <div className={`mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border ${
                      deadlineInfo.isExpired 
                        ? 'bg-red-50 text-red-600 border-red-100' 
                        : deadlineInfo.isUrgent 
                          ? 'bg-amber-50 text-amber-600 border-amber-100 animate-pulse' 
                          : 'bg-emerald-50 text-emerald-600 border-emerald-100'
                    }`}>
                      <Zap size={14} />
                      {deadlineInfo.isExpired 
                        ? 'Plazo de 4h Vencido' 
                        : `Plazo de Respuesta: ${deadlineInfo.timeLeft} restantes`}
                    </div>
                  )}
                </div>
                
                <div 
                  className="prose prose-slate max-w-none text-slate-700 text-sm leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: selectedEmail.body || selectedEmail.snippet }}
                />

                {selectedEmail.attachments && selectedEmail.attachments.length > 0 && (
                  <div className="mt-6 pt-6 border-t border-slate-100">
                    <h4 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                      <Paperclip size={16} className="text-slate-400" />
                      Archivos Adjuntos ({selectedEmail.attachments.length})
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {selectedEmail.attachments.map((att, idx) => (
                        <div key={idx} className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-600">
                          <Paperclip size={14} className="text-indigo-500" />
                          <span className="truncate max-w-[200px]">{att.filename}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Reply Box */}
              <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <Reply size={16} className="text-indigo-600" /> Responder al Encargo
                  </h3>
                  {isZonaGestionEmail && (
                    <button
                      onClick={() => setReplyText("He recibido la propuesta. Estoy revisando los detalles y confirmaré la viabilidad en breve. Un saludo.")}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-100 text-amber-700 text-xs font-bold rounded-lg hover:bg-amber-200 transition-all"
                      title="Respuesta rápida para cumplir el plazo de 4 horas"
                    >
                      <Zap size={14} /> Auto-Borrador (Acuse de recibo)
                    </button>
                  )}
                </div>
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Escribe tu respuesta aquí (ej: 'Acepto el encargo', 'Hecho las correcciones'...)"
                  className="w-full h-32 p-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all resize-none"
                />
                <div className="mt-4 flex justify-end gap-3">
                  <button 
                    onClick={() => generateReply(true)}
                    disabled={isGenerating}
                    className="px-4 py-2 text-xs font-bold text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all flex items-center gap-2 disabled:opacity-50"
                  >
                    {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
                    {isGenerating ? 'Generando...' : 'Sugerir Respuesta IA'}
                  </button>
                  <button
                    onClick={linkToTask}
                    disabled={isLinking || linked || !selectedEmail || (emailMetadata && !emailMetadata.isOT)}
                    className="px-4 py-2 bg-emerald-100 text-emerald-700 text-xs font-bold rounded-xl hover:bg-emerald-200 transition-all disabled:opacity-50 flex items-center gap-2"
                    title={emailMetadata && !emailMetadata.isOT ? "No es una Orden de Trabajo" : ""}
                  >
                    {isLinking ? <Loader2 size={14} className="animate-spin" /> : linked ? <CheckCircle size={14} /> : <Briefcase size={14} />}
                    {linked ? 'Vinculado' : 'Vincular a Nuevo Trabajo'}
                  </button>
                  <button
                    onClick={saveAsDraft}
                    disabled={isSaving || saved || !replyText.trim()}
                    className="px-4 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl hover:bg-slate-200 transition-all disabled:opacity-50 flex items-center gap-2"
                  >
                    {isSaving ? <Loader2 size={14} className="animate-spin" /> : saved ? <CheckCircle size={14} /> : <Save size={14} />}
                    {saved ? 'Guardado' : 'Guardar Borrador'}
                  </button>
                  <button
                    onClick={sendReply}
                    disabled={isSending || !replyText.trim()}
                    className="px-6 py-2 bg-indigo-600 text-white text-xs font-bold rounded-xl hover:bg-indigo-500 transition-all disabled:opacity-50 flex items-center gap-2"
                  >
                    {isSending ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                    Enviar Respuesta
                  </button>
                </div>
              </div>

              {/* Department Forwarding */}
              <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
                <h3 className="text-sm font-black text-slate-900 mb-4 flex items-center gap-2">
                  <ExternalLink size={16} className="text-indigo-600" /> Consultas por Departamento
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <a 
                    href={`mailto:rrhhcol@zonagestion.com?subject=Consulta: ${selectedEmail.subject}`}
                    className="flex items-center justify-between p-3 bg-slate-50 hover:bg-indigo-50 border border-slate-100 rounded-2xl transition-all group"
                  >
                    <div className="flex flex-col">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">RRHH COLOMBIA</span>
                      <span className="text-xs font-bold text-slate-700 group-hover:text-indigo-600">Procesos Internos</span>
                    </div>
                    <Mail size={14} className="text-slate-300 group-hover:text-indigo-400" />
                  </a>
                  <a 
                    href={`mailto:gestion@zonagestion.com?subject=Consulta: ${selectedEmail.subject}`}
                    className="flex items-center justify-between p-3 bg-slate-50 hover:bg-indigo-50 border border-slate-100 rounded-2xl transition-all group"
                  >
                    <div className="flex flex-col">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">GESTIÓN ESPAÑA</span>
                      <span className="text-xs font-bold text-slate-700 group-hover:text-indigo-600">Dudas del Proyecto</span>
                    </div>
                    <Mail size={14} className="text-slate-300 group-hover:text-indigo-400" />
                  </a>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-400">
              <MessageSquare size={64} className="mb-4 opacity-10" />
              <p className="text-sm font-medium">Selecciona un correo para ver los detalles del encargo.</p>
            </div>
          )}
        </div>

        {/* Call Recorder Sidebar */}
        <div className="w-80 border-l border-slate-100 overflow-y-auto bg-white flex-shrink-0 p-4">
          <div className="sticky top-0">
            <h3 className="text-sm font-black text-slate-900 mb-4 flex items-center gap-2">
              <Mic size={16} className="text-indigo-600" /> Grabador de Reuniones
            </h3>
            <CallRecorder />
          </div>
        </div>
      </div>
    </div>
  );
};
