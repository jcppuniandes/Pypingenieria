import React from 'react';
import { AnalysisResult, Claim } from '../types';
import { FileText, Printer, CheckCircle2, AlertTriangle, User, Scale, Calendar, DollarSign } from 'lucide-react';

interface ReportViewProps {
  result: AnalysisResult;
}

export const ReportView: React.FC<ReportViewProps> = ({ result }) => {
  const [filterMerit, setFilterMerit] = React.useState<boolean>(false);

  const handlePrint = () => {
    window.print();
  };

  if (!result || !result.claims || result.claims.length === 0) {
    return (
      <div className="p-8 text-center text-zinc-500 bg-white rounded-2xl border border-zinc-200">
        No hay datos suficientes para generar el informe. Por favor, realiza un análisis primero.
      </div>
    );
  }

  const meritClaims = result.claims.filter(c => 
    c.meritAnalysis?.toLowerCase().includes('reclamable') && 
    !c.meritAnalysis?.toLowerCase().includes('no reclamable')
  );

  const displayedClaims = filterMerit ? meritClaims : result.claims;

  return (
    <div id="report-view-container" className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden">
      <div className="bg-slate-900 p-6 text-white flex justify-between items-center print:hidden">
        <div className="flex items-center gap-3">
          <FileText className="text-blue-400" size={24} />
          <h2 className="text-xl font-bold">Informe Pericial Técnico</h2>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-700">
            <label className="text-xs font-bold flex items-center gap-2 cursor-pointer">
              <input 
                type="checkbox" 
                checked={filterMerit} 
                onChange={(e) => setFilterMerit(e.target.checked)}
                className="rounded border-slate-600 text-blue-600 focus:ring-blue-500 bg-slate-700"
              />
              Solo con Mérito
            </label>
          </div>
          <button 
            onClick={handlePrint}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm font-medium"
          >
            <Printer size={16} />
            Imprimir / Guardar PDF
          </button>
        </div>
      </div>

      <div className="p-8 md:p-12 print:p-0 max-w-4xl mx-auto prose prose-slate prose-headings:text-slate-900 prose-a:text-blue-600">
        <div className="text-center mb-12 border-b border-slate-200 pb-8">
          <h1 className="text-3xl font-black mb-4 uppercase tracking-tight">Peritaje Técnico en Ingeniería</h1>
          <p className="text-slate-500 text-lg">Análisis de Reclamaciones y Demostración de Mérito Contractual</p>
          <p className="text-slate-400 text-sm mt-4">Generado automáticamente basado en estándares AACE 120R-21 y 130R-23</p>
        </div>

        <section className="mb-10">
          <h2 className="text-2xl font-bold border-b-2 border-slate-800 pb-2 mb-6 uppercase">1. Resumen de Hallazgos</h2>
          <div className="text-slate-700 leading-relaxed whitespace-pre-wrap mb-6">
            {result.summary}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 text-center">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Eventos</p>
              <p className="text-2xl font-black text-slate-900">{result.claims.length}</p>
            </div>
            <div className="p-4 bg-emerald-50 rounded-lg border border-emerald-200 text-center">
              <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest mb-1">Con Mérito</p>
              <p className="text-2xl font-black text-emerald-900">{meritClaims.length}</p>
            </div>
            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 text-center">
              <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-1">Valor Reclamado</p>
              <p className="text-xl font-black text-blue-900">${result.totalClaimedValue?.toLocaleString('es-CO') || 0}</p>
            </div>
          </div>
        </section>

        {result.clientComparison && (
          <section className="mb-10 break-inside-avoid">
            <h2 className="text-2xl font-bold border-b-2 border-slate-800 pb-2 mb-6 uppercase">2. Validación de Eventos Identificados por el Cliente</h2>
            <p className="text-slate-700 mb-6">
              Se ha realizado un cotejo entre los eventos identificados inicialmente por el cliente y los hallazgos técnicos extraídos de la documentación soporte.
            </p>
            
            <div className="space-y-6">
              {result.clientComparison.matches.map((match, i) => (
                <div key={`report-match-${i}`} className="p-5 bg-emerald-50/30 border border-emerald-100 rounded-xl">
                  <div className="flex justify-between items-start mb-3">
                    <h4 className="text-lg font-bold text-emerald-900 m-0 flex items-center gap-2">
                      <CheckCircle2 size={18} className="text-emerald-600" />
                      {match.clientTitle}
                    </h4>
                    <span className="px-2 py-1 bg-emerald-100 text-emerald-700 text-[10px] font-black rounded uppercase">
                      Viabilidad {match.viability}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 italic mb-2">Coincide con hallazgo IA: {match.aiTitle}</p>
                  <p className="text-sm text-slate-700 mb-4">{match.reasoning}</p>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-xs">
                    <p><strong>Causa:</strong> {match.cause || 'No especificada'}</p>
                    <p><strong>Responsable:</strong> {match.responsibleParty || 'No especificado'}</p>
                    <p className="md:col-span-2"><strong>Análisis AACE 120R-21:</strong> {match.aace120RAnalysis || 'Análisis estándar aplicado.'}</p>
                  </div>
                </div>
              ))}

              {result.clientComparison.missingInAI.map((missing, i) => (
                <div key={`report-missing-${i}`} className="p-5 bg-amber-50/30 border border-amber-100 rounded-xl">
                  <div className="flex justify-between items-start mb-3">
                    <h4 className="text-lg font-bold text-amber-900 m-0 flex items-center gap-2">
                      <AlertTriangle size={18} className="text-amber-600" />
                      {missing.clientTitle}
                    </h4>
                    <span className="px-2 py-1 bg-red-100 text-red-700 text-[10px] font-black rounded uppercase">
                      Viabilidad {missing.viability}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 mb-4">{missing.reasoning}</p>
                  <p className="text-xs text-slate-600 italic">Nota: No se encontró evidencia documental suficiente para respaldar este evento como un reclamo viable en esta etapa.</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="mb-10">
          <h2 className="text-2xl font-bold border-b-2 border-slate-800 pb-2 mb-6 uppercase">3. Metodologías de Análisis Aplicadas</h2>
          <p className="text-slate-700 leading-relaxed mb-4">
            El presente informe pericial se ha elaborado siguiendo estrictamente las prácticas recomendadas internacionales de la <strong>AACE International</strong>.
          </p>
          <ul className="list-disc pl-6 text-slate-700 space-y-2">
            <li><strong>AACE RP 120R-21:</strong> Demonstrating Entitlement to Cumulative Impact Claims in Construction. Marco para la validación de los 7 elementos de mérito.</li>
            <li><strong>AACE RP 130R-23:</strong> Cumulative Impact Analysis. Evaluación de efectos sinérgicos y "ripple effects".</li>
            <li><strong>AACE RP 29R-03:</strong> Forensic Schedule Analysis. Marco de referencia para la evaluación de retrasos.</li>
          </ul>
        </section>

        <section className="mb-10">
          <h2 className="text-2xl font-bold border-b-2 border-slate-800 pb-2 mb-6 uppercase">4. Análisis Detallado de Eventos {filterMerit && '(Filtrado por Mérito)'}</h2>
          <p className="text-slate-700 leading-relaxed mb-8">
            Se presenta el desglose técnico de cada evento identificado, evaluando su mérito contractual y responsabilidad.
          </p>

          {displayedClaims.map((claim, index) => (
            <div key={claim.id || index} className="mb-12 break-inside-avoid border-t border-slate-100 pt-8">
              <div className="flex justify-between items-start mb-4">
                <h3 className="text-xl font-bold text-slate-800 m-0 bg-slate-100 p-3 rounded-lg border-l-4 border-blue-600 flex-1">
                  4.{index + 1} {claim.title}
                </h3>
                <div className="ml-4 text-right">
                  <div className={`px-3 py-1 rounded text-[10px] font-black uppercase ${
                    claim.meritAnalysis?.toLowerCase().includes('no reclamable') ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                  }`}>
                    {claim.meritAnalysis?.toLowerCase().includes('no reclamable') ? 'Bajo Mérito' : 'Con Mérito'}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1 font-mono">{claim.id?.split('-')[0]}</p>
                </div>
              </div>
              
              <div className="mb-6 grid grid-cols-2 md:grid-cols-4 gap-4 text-[10px] uppercase font-black tracking-wider text-slate-500">
                <div className="flex items-center gap-2"><Calendar size={12} /> {claim.date || 'S.D.'}</div>
                <div className="flex items-center gap-2"><Scale size={12} /> {claim.type || 'S.D.'}</div>
                <div className="flex items-center gap-2"><User size={12} /> {claim.responsibleParty || 'S.D.'}</div>
                <div className="flex items-center gap-2"><DollarSign size={12} /> {claim.estimatedValue ? `$${claim.estimatedValue.toLocaleString()}` : 'S.D.'}</div>
              </div>

              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                    <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-2">1. Ocurrencia del Evento</h4>
                    <p className="text-sm text-slate-700 leading-relaxed">{claim.causalEventOccurrence || claim.description}</p>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                    <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-2">2. Requisitos de Cambio</h4>
                    <p className="text-sm text-slate-700 leading-relaxed">{claim.changeRequirementCompliance || 'No se especificó cumplimiento de requisitos formales.'}</p>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                    <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-2">3. Derecho Contractual</h4>
                    <p className="text-sm text-slate-700 leading-relaxed">{claim.claimRight || 'Pendiente de validación contractual.'}</p>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                    <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-2">4. Nexo Causal e Impacto</h4>
                    <p className="text-sm text-slate-700 leading-relaxed">{claim.impactDemonstration || 'Se requiere mayor evidencia del nexo causal.'}</p>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                    <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-2">5. Mitigación</h4>
                    <p className="text-sm text-slate-700 leading-relaxed">{claim.mitigationEffort || 'No se evidencian acciones de mitigación.'}</p>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                    <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-2">6. Responsabilidad</h4>
                    <p className="text-sm text-slate-700 leading-relaxed font-bold">{claim.responsibility || claim.responsibleParty || 'Por definir.'}</p>
                  </div>
                </div>

                <div className="p-4 bg-blue-50/50 rounded-lg border border-blue-100">
                  <h4 className="text-xs font-black text-blue-400 uppercase tracking-widest mb-2">7. Cuantificación e Impacto Acumulado (130R-23)</h4>
                  <div className="space-y-3">
                    <p className="text-sm text-slate-700"><strong>Cuantificación:</strong> {claim.quantification || (claim.estimatedValue ? `Valor estimado: $${claim.estimatedValue.toLocaleString('es-CO')}` : 'Pendiente de cuantificación detallada.')}</p>
                    {claim.cumulativeImpactAnalysis && (
                      <p className="text-sm text-slate-700"><strong>Impacto Acumulado:</strong> {claim.cumulativeImpactAnalysis}</p>
                    )}
                    {claim.disruptionToUnchangedWork && (
                      <p className="text-sm text-slate-700 italic"><strong>Efecto Sinérgico:</strong> {claim.disruptionToUnchangedWork}</p>
                    )}
                  </div>
                </div>
                
                {claim.meritAnalysis && (
                  <div className="p-4 bg-slate-900 rounded-lg text-white">
                    <h4 className="text-xs font-black text-blue-400 uppercase tracking-widest mb-2">Dictamen de Mérito (Perito)</h4>
                    <p className="text-sm leading-relaxed">{claim.meritAnalysis}</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </section>

        <section className="mb-10 break-before-page">
          <h2 className="text-2xl font-bold border-b-2 border-slate-800 pb-2 mb-6 uppercase">5. CONCLUSIONES Y PLAN DE MEJORA</h2>
          
          <h3 className="text-lg font-bold text-slate-800 mb-3">5.1 Conclusiones Principales (Lecciones Aprendidas)</h3>
          <ul className="list-disc pl-6 text-slate-700 space-y-2 mb-6">
            {result.lessonsLearned?.map((lesson, i) => (
              <li key={i}>{lesson}</li>
            ))}
          </ul>

          <h3 className="text-lg font-bold text-slate-800 mb-3">5.2 Recomendaciones y Plan de Acción</h3>
          <ul className="list-disc pl-6 text-slate-700 space-y-2">
            {result.improvementPlan?.map((plan, i) => (
              <li key={i}>{plan}</li>
            ))}
          </ul>
        </section>
      </div>
      
      <style dangerouslySetInnerHTML={{__html: `
        @media print {
          body * {
            visibility: hidden;
          }
          #report-view-container, #report-view-container * {
            visibility: visible;
          }
          #report-view-container {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
          .break-inside-avoid {
            break-inside: avoid;
          }
          .break-before-page {
            break-before: page;
          }
        }
      `}} />
    </div>
  );
};
