import React from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, PieChart, Pie, Legend } from 'recharts';
import { Claim } from '../types';
import { ShieldCheck, AlertTriangle, TrendingUp, DollarSign, Clock, FileCheck, X, CheckCircle2, FileSearch, Shield, FileText, BarChart2, Scale, Plus } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface DashboardProps {
  claims: Claim[];
  summary: string;
  riskScore: number;
  totalClaimedValue?: number;
  improvementPlan?: string[];
  lessonsLearned?: string[];
  clientComparison?: {
    matches: { 
      clientTitle: string; 
      aiTitle: string; 
      viability: string; 
      reasoning: string;
      cause?: string;
      responsibleParty?: string;
      meritAnalysis?: string;
      aace120RAnalysis?: string;
      aace130RAnalysis?: string;
    }[];
    missingInAI: { 
      clientTitle: string; 
      viability: string; 
      reasoning: string;
      cause?: string;
      responsibleParty?: string;
      meritAnalysis?: string;
      aace120RAnalysis?: string;
      aace130RAnalysis?: string;
    }[];
    missingInClient: { aiTitle: string; description: string }[];
  };
  analysisMode?: 'review' | 'discovery' | 'rebuttal' | 'shielding';
  onExportPDF?: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ 
  claims = [], 
  summary = "", 
  riskScore = 0, 
  totalClaimedValue, 
  improvementPlan = [], 
  lessonsLearned = [],
  clientComparison,
  analysisMode = 'discovery',
  onExportPDF
}) => {
  const [selectedClaimId, setSelectedClaimId] = React.useState<string | null>(null);
  const [claimsPage, setClaimsPage] = React.useState(0);
  const [currency, setCurrency] = React.useState<'USD' | 'COP' | 'EUR' | 'CLP' | 'MXN'>('USD');
  const [unitScale, setUnitScale] = React.useState<'direct' | 'thousands' | 'millions'>('direct');
  const [manualTotalValue, setManualTotalValue] = React.useState<number | null>(null);
  const [isEditingTotal, setIsEditingTotal] = React.useState(false);
  const CLAIMS_PER_PAGE = 15;

  const formatValue = (val: number) => {
    let finalVal = val;
    if (unitScale === 'thousands') finalVal = val / 1000;
    if (unitScale === 'millions') finalVal = val / 1000000;

    const formatted = new Intl.NumberFormat('es-CO', { 
      style: 'currency', 
      currency: currency, 
      minimumFractionDigits: unitScale === 'direct' ? 0 : 2,
      maximumFractionDigits: unitScale === 'direct' ? 0 : 2 
    }).format(finalVal);

    if (unitScale === 'thousands') return `${formatted}k`;
    if (unitScale === 'millions') return `${formatted}M`;
    return formatted;
  };
  
  const safeClaims = Array.isArray(claims) ? claims : [];
  
  // Prioritize claims: 1. Strength (Legitimacy + Causation), 2. Amount (if available)
  const sortedClaims = React.useMemo(() => {
    return [...safeClaims].sort((a, b) => {
      const strengthA = (a.causationScore || 0) + (a.entitlementScore || 0);
      const strengthB = (b.causationScore || 0) + (b.entitlementScore || 0);
      if (strengthB !== strengthA) {
        return strengthB - strengthA; // Sort by strength descending
      }
      const valA = Number(a.estimatedValue) || 0;
      const valB = Number(b.estimatedValue) || 0;
      return valB - valA; // Sort by amount descending
    });
  }, [safeClaims]);

  // Auto-select first claim on load if none selected
  React.useEffect(() => {
    if (!selectedClaimId && sortedClaims.length > 0) {
      setSelectedClaimId(sortedClaims[0].id);
    }
  }, [sortedClaims, selectedClaimId]);
  
  const selectedClaim = sortedClaims.find(c => c.id === selectedClaimId);

  const chartData = sortedClaims.map((c, idx) => {
    const title = String(c.title || 'Sin Título');
    return {
      name: (title.length > 15 ? title.substring(0, 15) + '...' : title) + ` (${idx + 1})`,
      entitlement: c.entitlementScore || 0,
      causation: c.causationScore || 0,
      id: c.id
    };
  });

  const getLabel = (type: 'claims' | 'claim' | 'claimsList' | 'claimsSum' | 'claimsCount' | 'claimsScore' | 'claimsType' | 'claimsStrength' | 'claimsDetail') => {
    if (analysisMode === 'rebuttal') {
      switch (type) {
        case 'claims': return 'Debilidades Extraídas';
        case 'claim': return 'Debilidad / Hallazgo';
        case 'claimsList': return 'Lista Detallada de Debilidades';
        case 'claimsSum': return 'Suma de Debilidades Extraídas';
        case 'claimsCount': return 'Debilidades con mérito técnico identificadas.';
        case 'claimsScore': return 'Puntajes por Debilidad (AACE / FIDIC)';
        case 'claimsType': return 'Distribución por Tipo de Debilidad';
        case 'claimsStrength': return 'Impacto de la Debilidad (AACE/FIDIC)';
        case 'claimsDetail': return 'Detalle Exhaustivo de Debilidades Identificadas';
      }
    } else if (analysisMode === 'shielding') {
      switch (type) {
        case 'claims': return 'Vulnerabilidades Identificadas';
        case 'claim': return 'Vulnerabilidad / Riesgo';
        case 'claimsList': return 'Lista Detallada de Vulnerabilidades';
        case 'claimsSum': return 'Suma de Riesgos Extraídos';
        case 'claimsCount': return 'Vulnerabilidades con mérito técnico identificadas.';
        case 'claimsScore': return 'Puntajes por Vulnerabilidad (AACE / FIDIC)';
        case 'claimsType': return 'Distribución por Tipo de Riesgo';
        case 'claimsStrength': return 'Impacto de la Vulnerabilidad (AACE/FIDIC)';
        case 'claimsDetail': return 'Detalle Exhaustivo de Vulnerabilidades Identificadas';
      }
    }
    switch (type) {
      case 'claims': return 'Eventos Extraídos';
      case 'claim': return 'Evento / Reclamo';
      case 'claimsList': return 'Lista Detallada de Eventos';
      case 'claimsSum': return 'Análisis de Mérito';
      case 'claimsCount': return 'Eventos con mérito técnico identificados.';
      case 'claimsScore': return 'Puntajes de Legitimidad (AACE / FIDIC)';
      case 'claimsType': return 'Distribución por Tipo de Evento';
      case 'claimsStrength': return 'Fortaleza del Mérito (AACE/FIDIC)';
      case 'claimsDetail': return 'Detalle Exhaustivo de Eventos Identificados';
    }
  };

  const stats = [
    { label: getLabel('claims'), value: sortedClaims.length, icon: FileCheck, color: 'text-blue-600' },
    { label: 'Mérito Técnico', value: `${Math.round(sortedClaims.reduce((acc, c) => acc + (c.entitlementScore || 0), 0) / (sortedClaims.length || 1))}%`, icon: ShieldCheck, color: 'text-emerald-600' },
    { label: 'Ruta Crítica', value: sortedClaims.filter(c => c.criticalPathImpact).length, icon: TrendingUp, color: 'text-red-600' },
    { label: 'Riesgo Forense', value: `${riskScore || 0}%`, icon: AlertTriangle, color: 'text-amber-600' },
  ];

  const sumOfExtractedClaims = sortedClaims.reduce((acc, c) => acc + (Number(c.estimatedValue) || 0), 0);
  const actualTotalValue = manualTotalValue !== null ? manualTotalValue : (totalClaimedValue || sumOfExtractedClaims);
  const riskExposureValue = actualTotalValue * ((riskScore || 0) / 100);
  
  const formattedTotalValue = formatValue(actualTotalValue);
  const formattedRiskExposure = formatValue(riskExposureValue);

  if (sortedClaims.length === 0) {
    return (
      <div className="p-12 text-center bg-white rounded-2xl border border-zinc-200">
        <AlertTriangle size={48} className="mx-auto text-amber-500 mb-4" />
        <h3 className="text-xl font-bold text-zinc-900">No se identificaron reclamos</h3>
        <p className="text-zinc-500">El análisis no pudo extraer reclamos estructurados del documento. Intenta con un documento más específico.</p>
      </div>
    );
  }

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl shadow-2xl">
          <p className="text-zinc-400 text-[10px] uppercase tracking-widest font-bold mb-2">{label}</p>
          <div className="space-y-1">
            {payload.map((entry: any, index: number) => (
              <div key={`tooltip-${entry.name}-${entry.dataKey}-${index}`} className="flex items-center justify-between gap-4">
                <span className="text-xs text-white flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
                  {entry.name}:
                </span>
                <span className="text-xs font-bold" style={{ color: entry.color }}>{entry.value}%</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-700 pb-12">
      {/* Dashboard Header */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-zinc-200 shadow-sm print:hidden">
        <div className="flex items-center gap-3">
          <div className={cn(
            "px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-2",
            analysisMode === 'review' ? "bg-amber-100 text-amber-700 border border-amber-200" :
            analysisMode === 'rebuttal' ? "bg-rose-100 text-rose-700 border border-rose-200" :
            analysisMode === 'shielding' ? "bg-indigo-100 text-indigo-700 border border-indigo-200" :
            "bg-blue-100 text-blue-700 border border-blue-200"
          )}>
            <div className={cn(
              "w-2 h-2 rounded-full", 
              analysisMode === 'review' ? "bg-amber-500" : 
              analysisMode === 'rebuttal' ? "bg-rose-500" : 
              analysisMode === 'shielding' ? "bg-indigo-500" : 
              "bg-blue-500"
            )} />
            {analysisMode === 'review' ? 'AUDITORÍA DE INFORME' : 
             analysisMode === 'rebuttal' ? 'CONTRADICCIÓN PERICIAL' : 
             analysisMode === 'shielding' ? 'BLINDAJE DE INFORME' : 
             'DISCOVERY DE RECLAMOS'}
          </div>
          <div className="px-3 py-1.5 bg-zinc-900 text-white rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-2">
            <Shield size={10} className="text-emerald-400" />
            P&P INGENIERÍA
          </div>
          <div className="text-xs font-bold text-zinc-400 uppercase tracking-widest">
            {sortedClaims.length} Eventos Identificados
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-zinc-100 p-1 rounded-lg border border-zinc-200">
            <select 
              value={currency} 
              onChange={(e) => setCurrency(e.target.value as any)}
              className="text-[10px] font-bold bg-transparent border-none focus:ring-0 cursor-pointer uppercase"
            >
              <option value="USD">USD</option>
              <option value="COP">COP</option>
              <option value="EUR">EUR</option>
              <option value="CLP">CLP</option>
              <option value="MXN">MXN</option>
            </select>
            <div className="w-px h-3 bg-zinc-300" />
            <select 
              value={unitScale} 
              onChange={(e) => setUnitScale(e.target.value as any)}
              className="text-[10px] font-bold bg-transparent border-none focus:ring-0 cursor-pointer uppercase"
            >
              <option value="direct">Directo</option>
              <option value="thousands">Miles (k)</option>
              <option value="millions">Millones (M)</option>
            </select>
          </div>

          {onExportPDF && (
            <button 
              onClick={onExportPDF}
              className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-xl hover:bg-red-700 transition-all text-xs font-bold shadow-md hover:scale-105 active:scale-95"
            >
              <FileText size={14} />
              Exportar PDF
            </button>
          )}
        </div>
      </div>

      {/* Print Header (Only visible when printing) */}
      <div className="hidden print:block mb-8 border-b border-zinc-200 pb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="bg-zinc-900 p-1 rounded-lg">
              <svg width="50" height="50" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect width="100" height="100" rx="12" fill="#003399"/>
                <circle cx="50" cy="45" r="30" stroke="white" strokeWidth="6"/>
                <path d="M40 35V65M40 45H60C65 45 65 35 60 35H40" stroke="white" strokeWidth="6" strokeLinecap="round"/>
                <path d="M55 45V65" stroke="white" strokeWidth="6" strokeLinecap="round"/>
                <text x="50" y="88" fontSize="10" fill="white" textAnchor="middle" fontWeight="bold" fontFamily="Arial">INGENIERÍA & PROYECTOS</text>
              </svg>
            </div>
            <div>
              <h1 className="text-3xl font-black text-zinc-900 tracking-tight">P&P Ingeniería y Proyectos SAS</h1>
              <p className="text-sm text-zinc-500 mt-1">Reporte de Análisis Forense de Reclamaciones</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs font-bold text-zinc-400 uppercase tracking-widest">Fecha de Generación</p>
            <p className="text-sm font-medium text-zinc-900">{new Date().toLocaleDateString()}</p>
          </div>
        </div>
      </div>

      {/* Summary Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 print:break-after-page">
        <div className="lg:col-span-2 bg-white p-8 rounded-2xl border border-zinc-200 shadow-[0_8px_30px_rgb(0,0,0,0.04)] flex flex-col relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/5 rounded-full -mr-32 -mt-32 blur-3xl"></div>
          <h3 className="text-lg font-bold text-zinc-900 mb-6 flex items-center gap-3 relative">
            <div className="p-2 bg-emerald-50 rounded-lg">
              <FileCheck size={20} className="text-emerald-600" />
            </div>
            Dictamen Pericial Forense
          </h3>
          <div className="relative flex-1">
            <p className="text-zinc-700 leading-relaxed italic font-medium border-l-4 border-emerald-500 pl-6 py-4 bg-zinc-50 rounded-r-xl shadow-inner text-lg">
              {summary || "Sin resumen disponible."}
            </p>
          </div>
          <div className="mt-8 pt-6 border-t border-zinc-100 grid grid-cols-1 md:grid-cols-2 gap-6 relative">
            <div className="flex items-start gap-4 p-4 bg-white rounded-xl border border-zinc-100 shadow-sm">
              <div className="p-2 bg-emerald-50 rounded-lg">
                <ShieldCheck className="text-emerald-500" size={20} />
              </div>
              <div>
                <p className="text-[10px] font-black text-zinc-400 uppercase tracking-widest mb-1">Metodología de Riesgo</p>
                <p className="text-xs text-zinc-600 leading-relaxed">Calculado mediante el promedio ponderado de la debilidad técnica (FIDIC/AACE) y la exposición económica de cada evento.</p>
              </div>
            </div>
            <div className="flex items-start gap-4 p-4 bg-white rounded-xl border border-zinc-100 shadow-sm">
              <div className="p-2 bg-blue-50 rounded-lg">
                <FileSearch className="text-blue-500" size={20} />
              </div>
              <div>
                <p className="text-[10px] font-black text-zinc-400 uppercase tracking-widest mb-1">Análisis de Oficios</p>
                <p className="text-xs text-zinc-600 leading-relaxed">Detección de reclamos ocultos en correspondencia, minutas y registros contemporáneos.</p>
              </div>
            </div>
          </div>
        </div>
        <div className="bg-zinc-900 text-white p-6 rounded-2xl shadow-2xl flex flex-col justify-center items-center text-center relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full -mr-16 -mt-16 blur-3xl"></div>
          <div className="relative w-32 h-32 flex items-center justify-center">
             <svg className="w-full h-full transform -rotate-90">
                <circle
                  cx="64"
                  cy="64"
                  r="58"
                  stroke="currentColor"
                  strokeWidth="8"
                  fill="transparent"
                  className="text-zinc-800"
                />
                <circle
                  cx="64"
                  cy="64"
                  r="58"
                  stroke="currentColor"
                  strokeWidth="8"
                  fill="transparent"
                  strokeDasharray={364.4}
                  strokeDashoffset={364.4 * (1 - (riskScore || 0) / 100)}
                  className="text-emerald-500 transition-all duration-1000"
                />
             </svg>
             <span className="absolute text-3xl font-bold">{riskScore || 0}%</span>
          </div>
          <p className="mt-4 text-zinc-400 text-[10px] uppercase tracking-widest font-bold">Índice de Riesgo Forense</p>
          <div className="mt-4 w-full text-left text-[10px] text-zinc-400 space-y-2">
            <div className="flex justify-between"><span>Exposición:</span><span className="text-white font-bold">{riskScore}%</span></div>
            <div className="flex justify-between"><span>Fortaleza Promedio:</span><span className="text-emerald-400 font-bold">{100 - riskScore}%</span></div>
          </div>
          <p className="text-[9px] text-zinc-500 mt-4 max-w-[200px] leading-tight">
            Un riesgo bajo indica una alta probabilidad de éxito basada en la legitimidad y causalidad del reclamo según AACE/FIDIC.
          </p>
        </div>

        {/* Quantum Audit Card Hidden as per user request */}
      </div>

      {/* Client Comparison Section */}
      {clientComparison && (
        <div className="bg-white p-8 rounded-2xl border border-blue-200 shadow-sm bg-blue-50/20">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-xl font-bold text-blue-900 flex items-center gap-3">
              <div className="p-2 bg-blue-100 rounded-lg">
                <FileSearch size={24} className="text-blue-600" />
              </div>
              Validación de Eventos del Cliente
            </h3>
            <div className="flex gap-2">
              <span className="px-3 py-1 bg-emerald-100 text-emerald-700 text-[10px] font-bold rounded-full uppercase">
                {clientComparison.matches.length} Coincidencias
              </span>
              <span className="px-3 py-1 bg-amber-100 text-amber-700 text-[10px] font-bold rounded-full uppercase">
                {clientComparison.missingInAI.length} Sin Sustento Claro
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Matches */}
            <div className="space-y-4">
              <h4 className="text-xs font-black text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-500" />
                Eventos Validados (Coincidencias)
              </h4>
              <div className="space-y-3">
                {clientComparison.matches.map((match, i) => (
                  <div key={`match-${i}`} className="p-4 bg-white border border-emerald-100 rounded-xl shadow-sm">
                    <div className="flex justify-between items-start mb-2">
                      <p className="text-sm font-bold text-zinc-900">{match.clientTitle}</p>
                      <span className={cn(
                        "px-2 py-0.5 rounded text-[10px] font-black uppercase",
                        match.viability === 'Alta' ? "bg-emerald-100 text-emerald-700" :
                        match.viability === 'Media' ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700"
                      )}>
                        Viabilidad {match.viability}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 mb-2 italic">Identificado por IA como: {match.aiTitle}</p>
                    <p className="text-xs text-zinc-600 leading-relaxed mb-3">{match.reasoning}</p>
                    
                    {/* Nuevos campos de análisis */}
                    <div className="mt-3 pt-3 border-t border-emerald-50 space-y-2">
                      {match.cause && (
                        <p className="text-xs text-zinc-700"><span className="font-bold text-zinc-900">Causa:</span> {match.cause}</p>
                      )}
                      {match.responsibleParty && (
                        <p className="text-xs text-zinc-700"><span className="font-bold text-zinc-900">Responsable:</span> {match.responsibleParty}</p>
                      )}
                      {match.meritAnalysis && (
                        <p className="text-xs text-zinc-700"><span className="font-bold text-zinc-900">Mérito:</span> {match.meritAnalysis}</p>
                      )}
                      {match.aace120RAnalysis && (
                        <p className="text-xs text-zinc-700"><span className="font-bold text-zinc-900">AACE 120R-21:</span> {match.aace120RAnalysis}</p>
                      )}
                      {match.aace130RAnalysis && (
                        <p className="text-xs text-zinc-700"><span className="font-bold text-zinc-900">AACE 130R-23:</span> {match.aace130RAnalysis}</p>
                      )}
                    </div>
                  </div>
                ))}
                {clientComparison.matches.length === 0 && (
                  <p className="text-xs text-zinc-400 italic">No se encontraron coincidencias directas.</p>
                )}
              </div>
            </div>

            {/* Missing in AI / Low Viability */}
            <div className="space-y-4">
              <h4 className="text-xs font-black text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                <AlertTriangle size={14} className="text-amber-500" />
                Eventos del Cliente con Baja Viabilidad
              </h4>
              <div className="space-y-3">
                {clientComparison.missingInAI.map((missing, i) => (
                  <div key={`missing-ai-${i}`} className="p-4 bg-white border border-amber-100 rounded-xl shadow-sm">
                    <div className="flex justify-between items-start mb-2">
                      <p className="text-sm font-bold text-zinc-900">{missing.clientTitle}</p>
                      <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded text-[10px] font-black uppercase">
                        Viabilidad {missing.viability}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 leading-relaxed mb-3">{missing.reasoning}</p>
                    
                    {/* Nuevos campos de análisis */}
                    <div className="mt-3 pt-3 border-t border-amber-50 space-y-2">
                      {missing.cause && (
                        <p className="text-xs text-zinc-700"><span className="font-bold text-zinc-900">Causa:</span> {missing.cause}</p>
                      )}
                      {missing.responsibleParty && (
                        <p className="text-xs text-zinc-700"><span className="font-bold text-zinc-900">Responsable:</span> {missing.responsibleParty}</p>
                      )}
                      {missing.meritAnalysis && (
                        <p className="text-xs text-zinc-700"><span className="font-bold text-zinc-900">Mérito:</span> {missing.meritAnalysis}</p>
                      )}
                      {missing.aace120RAnalysis && (
                        <p className="text-xs text-zinc-700"><span className="font-bold text-zinc-900">AACE 120R-21:</span> {missing.aace120RAnalysis}</p>
                      )}
                      {missing.aace130RAnalysis && (
                        <p className="text-xs text-zinc-700"><span className="font-bold text-zinc-900">AACE 130R-23:</span> {missing.aace130RAnalysis}</p>
                      )}
                    </div>
                  </div>
                ))}
                {clientComparison.missingInAI.length === 0 && (
                  <p className="text-xs text-zinc-400 italic">Todos los eventos del cliente tienen algún grado de sustento.</p>
                )}
              </div>
            </div>
          </div>

          {/* Missing in Client */}
          {clientComparison.missingInClient.length > 0 && (
            <div className="mt-8 pt-6 border-t border-blue-100">
              <h4 className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                <Plus size={14} className="text-blue-500" />
                Eventos Adicionales Identificados por IA (Omitidos por Cliente)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {clientComparison.missingInClient.map((missing, i) => (
                  <div key={`missing-client-${i}`} className="p-3 bg-blue-50/50 border border-blue-100 rounded-xl">
                    <p className="text-xs font-bold text-blue-900 mb-1">{missing.aiTitle}</p>
                    <p className="text-[10px] text-blue-700 line-clamp-2">{missing.description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Improvement Plan Section */}
      {Array.isArray(improvementPlan) && improvementPlan.length > 0 && (
        <div className="bg-white p-6 rounded-2xl border border-blue-200 shadow-sm bg-blue-50/30">
          <h3 className="text-lg font-semibold text-blue-900 mb-4 flex items-center gap-2">
            <TrendingUp size={20} className="text-blue-500" />
            {analysisMode === 'rebuttal' ? 'Estrategia de Defensa Recomendada' : 
             analysisMode === 'shielding' ? 'Estrategia de Blindaje' : 
             'Plan de Mejora (Rigor Técnico)'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {improvementPlan.map((item, i) => (
              <div key={`improvement-${i}`} className="flex items-start gap-3 p-4 bg-white rounded-xl border border-blue-100 shadow-[0_4px_20px_rgb(0,0,0,0.03)] hover:shadow-md transition-shadow">
                <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                  {i + 1}
                </div>
                <p className="text-sm text-zinc-700 leading-relaxed">{item}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {stats.map((stat, i) => (
            <motion.div
              key={`stat-${stat.label}-${i}`}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
              className="bg-white p-4 rounded-xl border border-zinc-200 shadow-sm"
            >
            <div className="flex items-center justify-between mb-2">
              <stat.icon className={stat.color} size={20} />
            </div>
            <p className="text-2xl font-bold text-zinc-900">{stat.value}</p>
            <p className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">{stat.label}</p>
          </motion.div>
        ))}
      </div>

      {/* Power BI Style Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 print:block print:space-y-6">
        <div className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-sm print:break-inside-avoid">
          <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-widest mb-6">{getLabel('claimsScore')}</h3>
          <div className="h-[300px] w-full min-w-[500px]">
            <ResponsiveContainer width="100%" height="100%" minWidth={500} minHeight={300}>
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#71717a' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#71717a' }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: '#f4f4f5' }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: '11px', fontWeight: 600, color: '#3f3f46' }} />
                <Bar dataKey="entitlement" name="Legitimidad (FIDIC)" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={40} />
                <Bar dataKey="causation" name="Causalidad (AACE)" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-sm print:break-inside-avoid">
          <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-widest mb-6">{getLabel('claimsType')}</h3>
          <div className="h-[300px] w-full flex items-center justify-center min-w-[300px]">
            <ResponsiveContainer width="100%" height="100%" minWidth={300} minHeight={300}>
              <PieChart>
                <Pie
                  data={Object.entries(sortedClaims.reduce((acc, c) => {
                    const type = c.type || 'Otro';
                    acc[type] = (acc[type] || 0) + 1;
                    return acc;
                  }, {} as Record<string, number>)).map(([name, value]) => ({ name, value }))}
                  cx="50%"
                  cy="50%"
                  innerRadius={70}
                  outerRadius={100}
                  paddingAngle={5}
                  dataKey="value"
                  labelLine={true}
                  label={({ name, value, percent }) => `${value} (${(percent * 100).toFixed(0)}%)`}
                >
                  {Object.entries(sortedClaims.reduce((acc, c) => {
                    const type = c.type || 'Otro';
                    acc[type] = (acc[type] || 0) + 1;
                    return acc;
                  }, {} as Record<string, number>)).map(([name, value], index) => {
                    const colors = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6'];
                    return <Cell key={`cell-${name}-${index}`} fill={colors[index % colors.length]} />;
                  })}
                </Pie>
                <Tooltip 
                  contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)' }}
                  itemStyle={{ fontSize: '12px', fontWeight: 'bold' }}
                  formatter={(value: number, name: string, props: any) => [`${value} reclamos (${(props.payload.percent * 100).toFixed(0)}%)`, name]}
                />
                <Legend iconType="circle" wrapperStyle={{ fontSize: '11px', fontWeight: 600 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Forensic Strength Matrix */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-zinc-100 bg-zinc-50/50 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-zinc-900">Matriz de Fortaleza Forense</h3>
            <p className="text-xs text-zinc-500">Evaluación detallada de cada evento bajo estándares internacionales (AACE/FIDIC)</p>
          </div>
          <div className="flex gap-2">
            <span className="px-2 py-1 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase">Legitimidad</span>
            <span className="px-2 py-1 rounded bg-blue-100 text-blue-700 text-[10px] font-bold uppercase">Causalidad</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-zinc-50 border-b border-zinc-100">
                <th className="p-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest">{getLabel('claim')}</th>
                <th className="p-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest text-center">FIDIC (Leg)</th>
                <th className="p-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest text-center">AACE (Cau)</th>
                <th className="p-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest text-center">Responsable</th>
                <th className="p-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest text-center">Fortaleza</th>
                <th className="p-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest text-center">Impacto</th>
              </tr>
            </thead>
            <tbody>
                {sortedClaims.map((claim, idx) => {
                const entitlement = Number(claim.entitlementScore) || 0;
                const causation = Number(claim.causationScore) || 0;
                const avgStrength = Math.round((entitlement + causation) / 2);
                
                return (
                  <tr key={`matrix-row-${claim.id || idx}-${idx}`} className="border-b border-zinc-50 hover:bg-zinc-50/50 transition-colors group">
                    <td className="p-4">
                      <div className="flex flex-col">
                        <span className="text-sm font-bold text-zinc-900 group-hover:text-emerald-600 transition-colors">{claim.title || 'Sin Título'}</span>
                        <span className="text-[10px] text-zinc-500">{claim.type || 'Otros'}</span>
                      </div>
                    </td>
                    <td className="p-4 text-center">
                      <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-100">
                        {entitlement}%
                      </div>
                    </td>
                    <td className="p-4 text-center">
                      <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold border border-blue-100">
                        {causation}%
                      </div>
                    </td>
                    <td className="p-4 text-center">
                      <span className="text-[10px] font-bold text-zinc-600 uppercase">
                        {claim.responsibleParty || 'S.D.'}
                      </span>
                    </td>
                    <td className="p-4 text-center">
                      <div className={cn(
                        "inline-flex items-center justify-center px-3 py-1 rounded-full text-[10px] font-black uppercase",
                        avgStrength > 75 ? "bg-emerald-500 text-white" : 
                        avgStrength > 50 ? "bg-amber-500 text-white" : "bg-red-500 text-white"
                      )}>
                        {avgStrength > 75 ? 'Alta' : avgStrength > 50 ? 'Media' : 'Baja'}
                      </div>
                    </td>
                    <td className="p-4 text-center">
                      <span className={cn(
                        "text-[10px] font-bold uppercase",
                        claim.criticalPathImpact ? "text-red-600" : "text-zinc-400"
                      )}>
                        {claim.criticalPathImpact ? 'Ruta Crítica' : 'Indirecto'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 print:hidden">
        <div className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-sm font-semibold text-zinc-500 uppercase tracking-wider">{getLabel('claimsStrength')}</h3>
            <div className="flex gap-4">
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="text-[10px] font-bold text-zinc-400 uppercase">Legitimidad</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-full bg-blue-500" />
                <span className="text-[10px] font-bold text-zinc-400 uppercase">Causalidad</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-full bg-amber-500" />
                <span className="text-[10px] font-bold text-zinc-400 uppercase">Quantum</span>
              </div>
            </div>
          </div>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }} barGap={8}>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#f1f5f9" />
                <XAxis 
                  dataKey="name" 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fontSize: 9, fill: '#94a3b8', fontWeight: 600 }}
                  dy={10}
                />
                <YAxis 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fontSize: 9, fill: '#94a3b8', fontWeight: 600 }}
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                />
                <Tooltip 
                  content={<CustomTooltip />}
                  cursor={{ fill: '#f8fafc', opacity: 0.4 }}
                />
                <Bar 
                  dataKey="entitlement" 
                  name="Legitimidad" 
                  fill="#10b981" 
                  radius={[2, 2, 0, 0]} 
                  barSize={12}
                  onClick={(data) => setSelectedClaimId(data.id)}
                  className="cursor-pointer hover:opacity-80 transition-opacity"
                />
                <Bar 
                  dataKey="causation" 
                  name="Causalidad" 
                  fill="#3b82f6" 
                  radius={[2, 2, 0, 0]} 
                  barSize={12}
                  className="hover:opacity-80 transition-opacity"
                />
                <Bar 
                  dataKey="quantum" 
                  name="Quantum" 
                  fill="#f59e0b" 
                  radius={[2, 2, 0, 0]} 
                  barSize={12}
                  className="hover:opacity-80 transition-opacity"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-sm overflow-hidden flex flex-col h-[600px]">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-sm font-semibold text-zinc-500 uppercase tracking-wider">{getLabel('claimsList')}</h3>
            <div className="flex items-center gap-2">
              <button 
                onClick={() => setClaimsPage(p => Math.max(0, p - 1))}
                disabled={claimsPage === 0}
                className="p-1 rounded hover:bg-zinc-100 disabled:opacity-30 transition-colors"
              >
                <Clock size={16} className="rotate-180" />
              </button>
              <span className="text-[10px] font-bold text-zinc-400">
                {claimsPage + 1} / {Math.ceil(sortedClaims.length / CLAIMS_PER_PAGE)}
              </span>
              <button 
                onClick={() => setClaimsPage(p => Math.min(Math.ceil(sortedClaims.length / CLAIMS_PER_PAGE) - 1, p + 1))}
                disabled={claimsPage >= Math.ceil(sortedClaims.length / CLAIMS_PER_PAGE) - 1}
                className="p-1 rounded hover:bg-zinc-100 disabled:opacity-30 transition-colors"
              >
                <Clock size={16} />
              </button>
            </div>
          </div>
          <div className="space-y-4 flex-1 overflow-y-auto pr-2 custom-scrollbar">
            {sortedClaims.slice(claimsPage * CLAIMS_PER_PAGE, (claimsPage + 1) * CLAIMS_PER_PAGE).map((claim, idx) => (
              <button
                key={`claim-list-item-${claim.id}-${idx}`}
                onClick={() => setSelectedClaimId(claim.id)}
                className={cn(
                  "w-full text-left p-4 rounded-xl border transition-all group",
                  selectedClaimId === claim.id 
                    ? "bg-emerald-50 border-emerald-200 shadow-sm" 
                    : "bg-zinc-50 border-zinc-100 hover:border-emerald-200"
                )}
              >
                <div className="flex justify-between items-start mb-2">
                  <h4 className={cn(
                    "font-bold transition-colors",
                    selectedClaimId === claim.id ? "text-emerald-900" : "text-zinc-900 group-hover:text-emerald-700"
                  )}>{claim.title || 'Sin Título'}</h4>
                  {claim.date && (
                    <span className="text-[9px] font-bold text-emerald-600 bg-emerald-100/50 px-1.5 py-0.5 rounded ml-2 whitespace-nowrap">
                      {claim.date}
                    </span>
                  )}
                </div>
                <div className="flex justify-between items-start mb-2">
                  <div className="flex gap-2">
                    <span className="text-[9px] font-bold text-zinc-400 uppercase tracking-widest">{claim.type}</span>
                  </div>
                  <div className="flex gap-2">
                    {claim.responsibleParty && (
                      <span className="px-2 py-1 rounded text-[10px] font-bold uppercase bg-blue-100 text-blue-700">
                        {claim.responsibleParty}
                      </span>
                    )}
                    <span className={cn(
                      "px-2 py-1 rounded text-[10px] font-bold uppercase",
                      claim.criticalPathImpact ? "bg-red-100 text-red-700" : "bg-zinc-200 text-zinc-600"
                    )}>
                      {claim.criticalPathImpact ? 'Crítico' : 'No-Crítico'}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-zinc-600 mb-3">{claim.description}</p>
                <div className="flex flex-wrap gap-2 mt-3">
                  <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded border border-emerald-100">
                    <DollarSign size={12} />
                    Método: {claim.methodologyApplied || 'No definido'}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-bold text-zinc-400 bg-zinc-100 px-2 py-1 rounded">
                      <ShieldCheck size={12} className="text-emerald-500" />
                      FIDIC: {claim.entitlementScore || 0}%
                   </div>
                   <div className="flex items-center gap-1 text-[10px] font-bold text-zinc-400 bg-zinc-100 px-2 py-1 rounded">
                      <TrendingUp size={12} className="text-blue-500" />
                      AACE: {claim.causationScore || 0}%
                   </div>
                   {Array.isArray(claim.citations) && claim.citations.length > 0 && (
                     <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-1 rounded">
                        <FileSearch size={10} />
                        {claim.citations.length} Citas
                     </div>
                   )}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
           {/* Detailed Analysis View */}
      <div className="print:hidden">
        <AnimatePresence mode="wait">
          {selectedClaim && (
            <motion.div
              key={`selected-claim-${selectedClaim.id || 'unknown'}-${selectedClaim.title || 'untitled'}`}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="bg-white p-8 rounded-2xl border border-emerald-200 shadow-xl"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-2xl font-bold text-zinc-900">{selectedClaim.title}</h3>
                <button 
                  onClick={() => setSelectedClaimId(null)}
                  className="p-2 hover:bg-zinc-100 rounded-full transition-colors"
                >
                  <X size={24} className="text-zinc-400" />
                </button>
              </div>

              <div className="mb-8 p-6 bg-zinc-50 rounded-2xl border border-zinc-100">
                <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-widest mb-3">Descripción Pericial</h4>
                <p className="text-sm text-zinc-700 leading-relaxed whitespace-pre-wrap">
                  {selectedClaim.description}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-6">
                  {(selectedClaim.responsibleParty || selectedClaim.concurrency) && (
                    <div className="p-4 rounded-xl bg-blue-50 border border-blue-100">
                      <h4 className="text-xs font-bold text-blue-900 uppercase tracking-widest mb-2 flex items-center gap-2">
                        <ShieldCheck size={16} />
                        Responsabilidad y Concurrencia
                      </h4>
                      {selectedClaim.responsibleParty && (
                        <p className="text-sm text-blue-800 leading-relaxed mb-2">
                          <span className="font-bold">Responsable:</span> {selectedClaim.responsibleParty}
                        </p>
                      )}
                      {selectedClaim.concurrency && (
                        <p className="text-sm text-blue-800 leading-relaxed">
                          <span className="font-bold">Concurrencia:</span> {selectedClaim.concurrency}
                        </p>
                      )}
                    </div>
                  )}
                  {selectedClaim.meritAnalysis && (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-100">
                      <h4 className="text-xs font-bold text-amber-900 uppercase tracking-widest mb-2 flex items-center gap-2">
                        <Scale size={16} />
                        Validación de Reclamabilidad (Mérito)
                      </h4>
                      <p className="text-sm text-amber-800 leading-relaxed mb-4 font-medium">
                        {selectedClaim.meritAnalysis}
                      </p>
                      
                      {/* AACE 120R-21 Elements */}
                      <div className="space-y-3 border-t border-amber-200 pt-4">
                        <h5 className="text-[10px] font-black text-amber-900 uppercase tracking-widest">Elementos de Legitimidad (AACE 120R-21)</h5>
                        {selectedClaim.causalEventOccurrence && (
                          <div className="text-xs text-amber-800"><span className="font-bold">1. Ocurrencia del evento causal:</span> {selectedClaim.causalEventOccurrence}</div>
                        )}
                        {selectedClaim.changeRequirementCompliance && (
                          <div className="text-xs text-amber-800"><span className="font-bold">2. Cumplimiento de requisitos:</span> {selectedClaim.changeRequirementCompliance}</div>
                        )}
                        {selectedClaim.claimRight && (
                          <div className="text-xs text-amber-800"><span className="font-bold">3. Derecho a presentar reclamo:</span> {selectedClaim.claimRight}</div>
                        )}
                        {selectedClaim.impactDemonstration && (
                          <div className="text-xs text-amber-800"><span className="font-bold">4. Demostración de impacto:</span> {selectedClaim.impactDemonstration}</div>
                        )}
                        {selectedClaim.mitigationEffort && (
                          <div className="text-xs text-amber-800"><span className="font-bold">5. Esfuerzo de mitigación:</span> {selectedClaim.mitigationEffort}</div>
                        )}
                        {selectedClaim.responsibility && (
                          <div className="text-xs text-amber-800"><span className="font-bold">6. Responsabilidad:</span> {selectedClaim.responsibility}</div>
                        )}
                        {selectedClaim.quantification && (
                          <div className="text-xs text-amber-800"><span className="font-bold">7. Cuantificación del impacto:</span> {selectedClaim.quantification}</div>
                        )}
                      </div>

                      {/* AACE 130R-23 Elements (Cumulative Impact) */}
                      {(selectedClaim.cumulativeImpactAnalysis || selectedClaim.disruptionToUnchangedWork) && (
                        <div className="mt-4 pt-4 border-t border-amber-200">
                          <h5 className="text-[10px] font-black text-amber-900 uppercase tracking-widest mb-2">Impacto Acumulado (AACE 130R-23)</h5>
                          {selectedClaim.cumulativeImpactAnalysis && (
                            <p className="text-xs text-amber-800 mb-2"><span className="font-bold">Análisis Sinergia:</span> {selectedClaim.cumulativeImpactAnalysis}</p>
                          )}
                          {selectedClaim.disruptionToUnchangedWork && (
                            <p className="text-xs text-amber-800"><span className="font-bold">Efecto Dominó:</span> {selectedClaim.disruptionToUnchangedWork}</p>
                          )}
                          {selectedClaim.synergisticEffectScore !== undefined && (
                            <div className="mt-2 flex items-center gap-2">
                              <div className="text-[10px] font-bold text-amber-900">Índice de Sinergia:</div>
                              <div className="flex-1 h-1.5 bg-amber-200 rounded-full overflow-hidden">
                                <div className="h-full bg-amber-600" style={{ width: `${selectedClaim.synergisticEffectScore}%` }} />
                              </div>
                              <div className="text-[10px] font-bold text-amber-900">{selectedClaim.synergisticEffectScore}%</div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {selectedClaim.methodologyApplied && (
                    <div className="p-4 rounded-xl bg-zinc-100 border border-zinc-200">
                      <h4 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-2">Metodología Aplicada</h4>
                      <p className="text-sm font-medium text-zinc-800">{selectedClaim.methodologyApplied}</p>
                      {selectedClaim.methodologyDetails && (
                        <p className="text-xs text-zinc-600 mt-2 italic border-t border-zinc-200 pt-2">{selectedClaim.methodologyDetails}</p>
                      )}
                    </div>
                  )}
                  {selectedClaim.calculationMethod && (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-100">
                      <h4 className="text-xs font-bold text-amber-900 uppercase tracking-widest mb-2 flex items-center gap-2">
                        <BarChart2 size={16} />
                        Método de Cálculo (Quantum)
                      </h4>
                      <p className="text-sm text-amber-800 leading-relaxed">{selectedClaim.calculationMethod}</p>
                    </div>
                  )}
                  {selectedClaim.example && (
                    <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-100">
                      <h4 className="text-xs font-bold text-indigo-900 uppercase tracking-widest mb-2 flex items-center gap-2">
                        <FileSearch size={16} />
                        Ejemplo / Extracto del Documento
                      </h4>
                      <p className="text-sm text-indigo-800 italic leading-relaxed">"{selectedClaim.example}"</p>
                    </div>
                  )}
                  <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-100">
                    <h4 className="text-sm font-bold text-emerald-900 uppercase tracking-widest mb-3 flex items-center gap-2">
                      <ShieldCheck size={18} />
                      Análisis de Alineación FIDIC
                    </h4>
                    <p className="text-sm text-emerald-800 leading-relaxed">
                      {selectedClaim.alignmentFIDIC}
                    </p>
                  </div>
                  <div className="p-5 rounded-xl bg-blue-50 border border-blue-100">
                    <h4 className="text-sm font-bold text-blue-900 uppercase tracking-widest mb-3 flex items-center gap-2">
                      <TrendingUp size={18} />
                      Análisis Forense AACE
                    </h4>
                    <p className="text-sm text-blue-800 leading-relaxed">
                      {selectedClaim.alignmentAACE}
                    </p>
                  </div>
                </div>

                <div className="space-y-6">
                  <div>
                    <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-widest mb-4">Recomendaciones</h4>
                    <ul className="space-y-3">
                      {Array.isArray(selectedClaim.recommendations) && selectedClaim.recommendations.map((rec, i) => (
                        <li key={`rec-${selectedClaim.id}-${i}`} className="flex items-start gap-3 text-sm text-zinc-700">
                          <CheckCircle2 size={16} className="text-emerald-500 mt-0.5 shrink-0" />
                          {rec}
                        </li>
                      ))}
                    </ul>
                  </div>
                  {/* Quantum details hidden as per user request */}
                  {Array.isArray(selectedClaim.citations) && selectedClaim.citations.length > 0 && (
                    <div className="mt-4">
                      <h4 className="text-xs font-black text-emerald-700 uppercase tracking-widest mb-4 flex items-center gap-2">
                        <Shield size={16} />
                        Evidencia y Citas Textuales (Respaldo Probatorio)
                      </h4>
                      <div className="grid grid-cols-1 gap-3">
                        {selectedClaim.citations.map((citation, i) => (
                          <div key={`citation-${selectedClaim.id}-${i}`} className="p-4 bg-emerald-50/50 border-l-4 border-emerald-500 rounded-r-xl text-sm text-zinc-700 italic leading-relaxed shadow-sm">
                            "{citation}"
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Print-only all claims view */}
      <div className="hidden print:block space-y-8 mt-12">
        <div style={{ pageBreakBefore: 'always' }}>
          <h2 className="text-2xl font-black text-zinc-900 border-b-4 border-zinc-900 pb-2 mb-8">{getLabel('claimsDetail')}</h2>
          {sortedClaims.map((claim, index) => (
            <div key={`print-claim-${claim.id || index}-${index}`} className="bg-white p-8 rounded-2xl border border-zinc-300 mb-8 break-inside-avoid shadow-none">
              <div className="flex justify-between items-start mb-6 border-b border-zinc-100 pb-4">
                <div>
                  <span className="text-[10px] font-black text-emerald-600 uppercase tracking-widest mb-1 block">Evento #{index + 1}</span>
                  <h3 className="text-2xl font-bold text-zinc-900">{claim.title}</h3>
                  <p className="text-xs text-zinc-500 font-medium uppercase tracking-wider mt-1">{claim.type}</p>
                </div>
                {claim.estimatedValue && (
                  <div className="text-right bg-zinc-900 text-white p-4 rounded-xl">
                    <p className="text-[9px] text-zinc-400 uppercase font-bold mb-1">Quantum Estimado</p>
                    <p className="text-xl font-black text-emerald-400">
                      {formatValue(Number(claim.estimatedValue))}
                    </p>
                  </div>
                )}
              </div>

              <div className="mb-8">
                <h4 className="text-[10px] font-black text-zinc-400 uppercase tracking-widest mb-3">Análisis Técnico Detallado</h4>
                <p className="text-sm text-zinc-800 leading-relaxed text-justify whitespace-pre-wrap">
                  {claim.description}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-6 mb-8">
                <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-100">
                  <h4 className="text-[10px] font-black text-emerald-700 uppercase tracking-widest mb-2 flex items-center gap-2">
                    <ShieldCheck size={12} />
                    Alineación FIDIC (Legitimidad: {claim.entitlementScore}%)
                  </h4>
                  <p className="text-xs text-emerald-900 leading-relaxed">{claim.alignmentFIDIC}</p>
                </div>
                <div className="p-5 rounded-xl bg-blue-50 border border-blue-100">
                  <h4 className="text-[10px] font-black text-blue-700 uppercase tracking-widest mb-2 flex items-center gap-2">
                    <TrendingUp size={12} />
                    Forense AACE (Causalidad: {claim.causationScore}%)
                  </h4>
                  <p className="text-xs text-blue-900 leading-relaxed">{claim.alignmentAACE}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                <div className="p-5 rounded-xl bg-zinc-50 border border-zinc-200">
                  <h4 className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-2">Metodología de Quantum</h4>
                  <p className="text-xs font-bold text-zinc-900 mb-1">{claim.methodologyApplied}</p>
                  <p className="text-[10px] text-zinc-600 italic">{claim.methodologyDetails}</p>
                </div>
                <div className="p-5 rounded-xl bg-amber-50 border border-amber-100">
                  <h4 className="text-[10px] font-black text-amber-700 uppercase tracking-widest mb-2">Impacto en Ruta Crítica</h4>
                  <p className="text-xs text-amber-900 font-bold">{claim.criticalPathImpact ? 'SÍ - Impacto Directo' : 'NO - Impacto Indirecto / Flotación'}</p>
                </div>
              </div>
              
              {Array.isArray(claim.citations) && claim.citations.length > 0 && (
                <div className="mt-6 pt-6 border-t border-zinc-100">
                  <h4 className="text-[10px] font-black text-zinc-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                    <FileText size={12} />
                    Evidencia y Citas Textuales
                  </h4>
                  <div className="grid grid-cols-1 gap-3">
                    {claim.citations.map((citation, i) => (
                      <div key={`print-citation-${claim.id}-${i}`} className="p-3 bg-zinc-50 border-l-2 border-emerald-500 text-[11px] text-zinc-700 italic leading-relaxed">
                        "{citation}"
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Total Risk Value Square (Final Part) */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-gradient-to-br from-zinc-900 to-zinc-800 p-8 rounded-2xl border border-zinc-700 shadow-2xl flex flex-col items-center justify-center text-center mt-8 print:break-inside-avoid relative overflow-hidden"
      >
        <div className="absolute top-0 right-0 p-4 print:hidden">
          <button 
            onClick={() => setIsEditingTotal(!isEditingTotal)}
            className="text-zinc-500 hover:text-white transition-colors text-[10px] font-bold uppercase tracking-widest flex items-center gap-1"
          >
            <DollarSign size={10} />
            {isEditingTotal ? 'Cerrar Edición' : 'Corregir Monto'}
          </button>
        </div>

        <DollarSign size={48} className="text-emerald-400 mb-4" />
        <h3 className="text-xl font-bold text-zinc-300 uppercase tracking-widest mb-2">Valor Total Reclamado</h3>
        
        {isEditingTotal ? (
          <div className="mb-4 animate-in fade-in zoom-in duration-200">
            <input 
              type="number"
              value={manualTotalValue ?? actualTotalValue}
              onChange={(e) => setManualTotalValue(Number(e.target.value))}
              placeholder="Ingresa el monto correcto"
              className="bg-zinc-800 border border-zinc-600 text-white text-3xl font-black text-center rounded-xl p-4 focus:ring-2 focus:ring-emerald-500 outline-none w-full max-w-md"
            />
            <p className="text-[10px] text-zinc-500 mt-2 uppercase font-bold tracking-widest">Presiona "Corregir Monto" para guardar</p>
          </div>
        ) : (
          <p className={cn(
            "text-6xl font-black tracking-tight mb-2",
            actualTotalValue === 0 ? "text-amber-500" : "text-white"
          )}>
            {formattedTotalValue}
          </p>
        )}
        {actualTotalValue === 0 && (
          <div className="flex items-center gap-2 text-amber-500 mb-4 bg-amber-500/10 px-4 py-2 rounded-full border border-amber-500/20">
            <AlertTriangle size={16} />
            <span className="text-[10px] font-black uppercase tracking-widest">Sin Cuantificación Detectada</span>
          </div>
        )}
        <p className="text-sm text-emerald-400 font-bold uppercase tracking-widest mb-8">
          Monto Global del Documento
        </p>

        <div className="w-full max-w-4xl border-t border-zinc-700 pt-8 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="text-left">
            <p className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold mb-1">Exposición Financiera (Riesgo {riskScore}%)</p>
            <p className="text-2xl font-bold text-zinc-300">{formattedRiskExposure}</p>
            <p className="text-[10px] text-zinc-500 mt-1 italic">
              Impacto potencial ajustado por riesgo.
            </p>
          </div>
          
          <div className="text-left border-l border-zinc-700 pl-8">
            <p className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold mb-1">{getLabel('claimsSum')}</p>
            <p className="text-2xl font-bold text-emerald-400">
              {formatValue(sumOfExtractedClaims)}
            </p>
            {totalClaimedValue && Math.abs(totalClaimedValue - sumOfExtractedClaims) > 100 && (
              <div className="flex items-center gap-1.5 mt-1 text-amber-500">
                <AlertTriangle size={10} />
                <p className="text-[10px] italic font-bold">
                  Discrepancia detectada vs Total Global
                </p>
              </div>
            )}
          </div>

          <div className="text-left md:text-right border-l border-zinc-700 pl-8">
            <p className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold mb-1">Inventario Forense</p>
            <p className="text-2xl font-bold text-zinc-300">{sortedClaims.length} Eventos</p>
            <p className="text-[10px] text-zinc-500 mt-1 italic">
              {getLabel('claimsCount')}
            </p>
          </div>
        </div>

        {totalClaimedValue && totalClaimedValue > sumOfExtractedClaims && (
          <div className="mt-8 p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl max-w-2xl">
            <p className="text-[11px] text-amber-200 leading-relaxed">
              <span className="font-bold">NOTA DE AUDITORÍA:</span> El monto global del documento ({formattedTotalValue}) es superior a la suma de los reclamos individuales extraídos ({formatValue(sumOfExtractedClaims)}). Esto puede deberse a gastos generales no desglosados, costos financieros o reclamos implícitos que requieren mayor detalle documental.
            </p>
          </div>
        )}
      </motion.div>

      {/* Lessons Learned */}
      {Array.isArray(lessonsLearned) && lessonsLearned.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-zinc-900 p-8 rounded-2xl border border-zinc-800 shadow-2xl relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 p-4 opacity-10">
            <svg width="120" height="120" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
          </div>
          <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-3">
            <div className="w-2 h-2 rounded-full bg-emerald-500" />
            {analysisMode === 'rebuttal' ? 'Argumentos Clave de Defensa' : 
             analysisMode === 'shielding' ? 'Recomendaciones de Refuerzo' : 
             'Lecciones Aprendidas'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 relative z-10">
            {lessonsLearned.map((lesson, i) => (
              <div key={`lesson-${i}`} className="p-4 bg-zinc-800/50 rounded-xl border border-zinc-700/50 flex items-start gap-3">
                <div className="text-emerald-400 font-mono text-xs mt-0.5 opacity-70">
                  [{i.toString().padStart(2, '0')}]
                </div>
                <p className="text-sm text-zinc-300 leading-relaxed">{lesson}</p>
              </div>
            ))}
          </div>
        </motion.div>
      )}
    </div>
  );
};
