import React, { useState, useEffect } from 'react';
import { History, FileText, Mail, Clock, Trash2, Loader2, Search, Filter } from 'lucide-react';
import { auth, db } from '../firebase';
import { collection, query, orderBy, onSnapshot, deleteDoc, doc } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';

interface CallSummary {
  id: string;
  date: number;
  summary: string;
}

interface EmailHistory {
  id: string;
  date: number;
  subject: string;
  to: string;
  body: string;
  status: 'draft' | 'sent';
}

export const HistoryView: React.FC = () => {
  const [callSummaries, setCallSummaries] = useState<CallSummary[]>([]);
  const [emailHistory, setEmailHistory] = useState<EmailHistory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'emails' | 'calls'>('emails');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    let unsubCalls: () => void;
    let unsubEmails: () => void;

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (user) {
        const callsPath = `users/${user.uid}/callSummaries`;
        const emailsPath = `users/${user.uid}/emailHistory`;

        const callsQuery = query(collection(db, callsPath), orderBy('date', 'desc'));
        unsubCalls = onSnapshot(callsQuery, (snapshot) => {
          setCallSummaries(snapshot.docs.map(doc => doc.data() as CallSummary));
        });

        const emailsQuery = query(collection(db, emailsPath), orderBy('date', 'desc'));
        unsubEmails = onSnapshot(emailsQuery, (snapshot) => {
          setEmailHistory(snapshot.docs.map(doc => doc.data() as EmailHistory));
          setIsLoading(false);
        });
      } else {
        setCallSummaries([]);
        setEmailHistory([]);
        setIsLoading(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubCalls) unsubCalls();
      if (unsubEmails) unsubEmails();
    };
  }, []);

  const deleteItem = async (type: 'emails' | 'calls', id: string) => {
    if (!auth.currentUser) return;
    const collectionName = type === 'emails' ? 'emailHistory' : 'callSummaries';
    const path = `users/${auth.currentUser.uid}/${collectionName}/${id}`;
    
    if (confirm('¿Estás seguro de que deseas eliminar este registro?')) {
      try {
        await deleteDoc(doc(db, path));
      } catch (err) {
        console.error("Error deleting item:", err);
        alert("Error al eliminar el registro.");
      }
    }
  };

  const filteredEmails = emailHistory.filter(email => 
    email.subject.toLowerCase().includes(searchTerm.toLowerCase()) || 
    email.to.toLowerCase().includes(searchTerm.toLowerCase()) ||
    email.body.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredCalls = callSummaries.filter(call => 
    call.summary.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden flex flex-col h-[600px]">
      <div className="p-6 border-b border-slate-100 bg-slate-50/50">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <History className="text-indigo-600" /> Historial de Actividad
          </h2>
          <div className="flex bg-white p-1 rounded-xl border border-slate-200 shadow-sm">
            <button
              onClick={() => setActiveTab('emails')}
              className={`px-4 py-1.5 rounded-lg text-xs font-black transition-all ${activeTab === 'emails' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              Correos
            </button>
            <button
              onClick={() => setActiveTab('calls')}
              className={`px-4 py-1.5 rounded-lg text-xs font-black transition-all ${activeTab === 'calls' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              Llamadas
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input
            type="text"
            placeholder="Buscar en el historial..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        {isLoading ? (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="animate-spin text-indigo-600" size={32} />
          </div>
        ) : activeTab === 'emails' ? (
          <div className="space-y-4">
            {filteredEmails.length === 0 ? (
              <div className="text-center py-12 text-slate-400">
                <Mail size={48} className="mx-auto mb-4 opacity-10" />
                <p className="text-sm font-medium">No hay historial de correos.</p>
              </div>
            ) : (
              filteredEmails.map((email) => (
                <div key={email.id} className="group bg-white border border-slate-100 rounded-2xl p-4 hover:border-indigo-200 hover:shadow-md transition-all relative">
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${email.status === 'sent' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        {email.status === 'sent' ? 'Enviado' : 'Borrador'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-bold flex items-center gap-1">
                        <Clock size={12} /> {new Date(email.date).toLocaleString()}
                      </span>
                    </div>
                    <button 
                      onClick={() => deleteItem('emails', email.id)}
                      className="text-slate-300 hover:text-rose-500 transition-colors opacity-0 group-hover:opacity-100"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <h4 className="text-sm font-black text-slate-800 mb-1">{email.subject}</h4>
                  <p className="text-xs text-indigo-600 font-bold mb-2">Para: {email.to}</p>
                  <div className="text-xs text-slate-500 line-clamp-3 bg-slate-50 p-3 rounded-xl border border-slate-100 italic">
                    {email.body}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {filteredCalls.length === 0 ? (
              <div className="text-center py-12 text-slate-400">
                <FileText size={48} className="mx-auto mb-4 opacity-10" />
                <p className="text-sm font-medium">No hay historial de llamadas.</p>
              </div>
            ) : (
              filteredCalls.map((call) => (
                <div key={call.id} className="group bg-white border border-slate-100 rounded-2xl p-4 hover:border-indigo-200 hover:shadow-md transition-all relative">
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-[10px] text-slate-400 font-bold flex items-center gap-1">
                      <Clock size={12} /> {new Date(call.date).toLocaleString()}
                    </span>
                    <button 
                      onClick={() => deleteItem('calls', call.id)}
                      className="text-slate-300 hover:text-rose-500 transition-colors opacity-0 group-hover:opacity-100"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="text-xs text-slate-600 bg-slate-50 p-4 rounded-xl border border-slate-100 whitespace-pre-wrap leading-relaxed">
                    {call.summary}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
