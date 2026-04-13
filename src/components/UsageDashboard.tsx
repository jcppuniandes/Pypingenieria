import React, { useState, useEffect } from 'react';
import { usageMonitor, UsageRecord, UsageConfig } from '../lib/usage-monitor';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Download, Settings, Trash2, AlertTriangle, CheckCircle, Activity, DollarSign, Hash, Clock } from 'lucide-react';

export function UsageDashboard() {
  const [metrics, setMetrics] = useState(usageMonitor.getMetrics());
  const [records, setRecords] = useState<UsageRecord[]>(usageMonitor.getRecords());
  const [config, setConfig] = useState<UsageConfig>(usageMonitor.getConfig());
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    const handleUpdate = () => {
      setMetrics(usageMonitor.getMetrics());
      setRecords(usageMonitor.getRecords());
      setConfig(usageMonitor.getConfig());
    };

    window.addEventListener('gemini_usage_updated', handleUpdate);
    return () => window.removeEventListener('gemini_usage_updated', handleUpdate);
  }, []);

  const handleExport = () => {
    usageMonitor.exportToCSV();
  };

  const handleClear = () => {
    if (window.confirm('¿Estás seguro de que deseas borrar todo el historial de consumo? Esta acción no se puede deshacer.')) {
      usageMonitor.clearData();
    }
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    usageMonitor.saveConfig(config);
    setShowSettings(false);
  };

  // Prepare chart data (group by day)
  const chartData = React.useMemo(() => {
    const dailyData: Record<string, number> = {};
    records.forEach(r => {
      const date = new Date(r.timestamp).toLocaleDateString();
      dailyData[date] = (dailyData[date] || 0) + r.totalCost;
    });
    
    return Object.entries(dailyData)
      .map(([date, cost]) => ({ date, cost }))
      .reverse() // Chronological order
      .slice(-14); // Last 14 days
  }, [records]);

  const getStatusColor = () => {
    if (metrics.monthlyCost >= config.thresholds.red) return 'text-rose-600 bg-rose-50 border-rose-200';
    if (metrics.monthlyCost >= config.thresholds.yellow) return 'text-amber-600 bg-amber-50 border-amber-200';
    return 'text-emerald-600 bg-emerald-50 border-emerald-200';
  };

  const getStatusIcon = () => {
    if (metrics.monthlyCost >= config.thresholds.red) return <AlertTriangle className="w-6 h-6 text-rose-600" />;
    if (metrics.monthlyCost >= config.thresholds.yellow) return <AlertTriangle className="w-6 h-6 text-amber-600" />;
    return <CheckCircle className="w-6 h-6 text-emerald-600" />;
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Activity className="text-indigo-600" />
            Monitor de Consumo AI
          </h1>
          <p className="text-sm text-slate-500 mt-1">Monitoreo de tokens y costos de la API de Gemini</p>
        </div>
        <div className="flex gap-2">
          <button onClick={handleExport} className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors text-sm font-medium shadow-sm">
            <Download size={16} /> Exportar CSV
          </button>
          <button onClick={() => setShowSettings(!showSettings)} className="flex items-center gap-2 px-4 py-2 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-lg hover:bg-indigo-100 transition-colors text-sm font-medium shadow-sm">
            <Settings size={16} /> Configuración
          </button>
        </div>
      </div>

      {showSettings && (
        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 mb-6">
          <h2 className="text-lg font-semibold text-slate-800 mb-4">Configuración de Precios y Límites</h2>
          <form onSubmit={handleSaveConfig} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Límite Mensual (USD)</label>
                <input type="number" step="0.01" value={config.monthlyLimit} onChange={e => setConfig({...config, monthlyLimit: parseFloat(e.target.value)})} className="w-full p-2 border border-slate-200 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Umbral Amarillo (USD)</label>
                <input type="number" step="0.01" value={config.thresholds.yellow} onChange={e => setConfig({...config, thresholds: {...config.thresholds, yellow: parseFloat(e.target.value)}})} className="w-full p-2 border border-slate-200 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Umbral Rojo (USD)</label>
                <input type="number" step="0.01" value={config.thresholds.red} onChange={e => setConfig({...config, thresholds: {...config.thresholds, red: parseFloat(e.target.value)}})} className="w-full p-2 border border-slate-200 rounded-lg text-sm" />
              </div>
            </div>
            
            <h3 className="text-sm font-semibold text-slate-700 mt-4 mb-2">Precios por Modelo (por 1M tokens)</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Object.entries(config.models).map(([model, pricing]) => (
                <div key={model} className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <div className="text-xs font-semibold text-slate-700 mb-2">{model}</div>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="block text-[10px] text-slate-500">Input ($)</label>
                      <input type="number" step="0.001" value={pricing.inputPricePer1M} onChange={e => setConfig({...config, models: {...config.models, [model]: {...pricing, inputPricePer1M: parseFloat(e.target.value)}}})} className="w-full p-1.5 border border-slate-200 rounded text-xs" />
                    </div>
                    <div className="flex-1">
                      <label className="block text-[10px] text-slate-500">Output ($)</label>
                      <input type="number" step="0.001" value={pricing.outputPricePer1M} onChange={e => setConfig({...config, models: {...config.models, [model]: {...pricing, outputPricePer1M: parseFloat(e.target.value)}}})} className="w-full p-1.5 border border-slate-200 rounded text-xs" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end pt-4">
              <button type="submit" className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">Guardar Configuración</button>
            </div>
          </form>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`p-5 rounded-xl border flex items-start justify-between ${getStatusColor()}`}>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider opacity-80 mb-1">Consumo Mensual</p>
            <h3 className="text-2xl font-black">${metrics.monthlyCost.toFixed(4)}</h3>
            <p className="text-xs mt-1 opacity-80">Límite: ${config.monthlyLimit}</p>
          </div>
          {getStatusIcon()}
        </div>
        
        <div className="p-5 rounded-xl border border-slate-200 bg-white flex items-start justify-between">
          <div>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Consumo Sesión</p>
            <h3 className="text-2xl font-black text-slate-800">${metrics.sessionCost.toFixed(4)}</h3>
            <p className="text-xs text-slate-400 mt-1">Hoy: ${metrics.dailyCost.toFixed(4)}</p>
          </div>
          <Clock className="w-6 h-6 text-slate-400" />
        </div>

        <div className="p-5 rounded-xl border border-slate-200 bg-white flex items-start justify-between">
          <div>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Total Requests</p>
            <h3 className="text-2xl font-black text-slate-800">{metrics.totalRequests}</h3>
            <p className="text-xs text-slate-400 mt-1">Promedio: ${metrics.avgCostPerRequest.toFixed(4)}/req</p>
          </div>
          <Hash className="w-6 h-6 text-slate-400" />
        </div>

        <div className="p-5 rounded-xl border border-slate-200 bg-white flex items-start justify-between">
          <div>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Costo Total Histórico</p>
            <h3 className="text-2xl font-black text-slate-800">${metrics.totalCost.toFixed(4)}</h3>
          </div>
          <DollarSign className="w-6 h-6 text-slate-400" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Chart */}
        <div className="lg:col-span-2 bg-white p-6 rounded-xl shadow-sm border border-slate-200">
          <h3 className="text-sm font-bold text-slate-800 mb-4">Consumo Diario (Últimos 14 días)</h3>
          <div className="h-64">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{fontSize: 12}} tickLine={false} axisLine={false} />
                  <YAxis tick={{fontSize: 12}} tickLine={false} axisLine={false} tickFormatter={(value) => `$${value.toFixed(2)}`} />
                  <Tooltip formatter={(value: number) => [`$${value.toFixed(4)}`, 'Costo']} />
                  <Bar dataKey="cost" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-400 text-sm">No hay datos suficientes</div>
            )}
          </div>
        </div>

        {/* Model Usage */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
          <h3 className="text-sm font-bold text-slate-800 mb-4">Consumo por Modelo</h3>
          <div className="space-y-4">
            {Object.entries(metrics.modelUsage).map(([model, cost]) => (
              <div key={model}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-slate-700 truncate pr-2">{model}</span>
                  <span className="font-bold text-slate-900">${cost.toFixed(4)}</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2">
                  <div 
                    className="bg-indigo-500 h-2 rounded-full" 
                    style={{ width: `${Math.min(100, (cost / metrics.totalCost) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
            {Object.keys(metrics.modelUsage).length === 0 && (
              <div className="text-center text-slate-400 text-sm py-4">Sin datos</div>
            )}
          </div>
        </div>
      </div>

      {/* History Table */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
          <h3 className="text-sm font-bold text-slate-800">Historial Reciente</h3>
          <button onClick={handleClear} className="text-xs text-rose-600 hover:text-rose-700 font-medium flex items-center gap-1">
            <Trash2 size={14} /> Limpiar Historial
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-white text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-4 py-3 font-medium">Fecha y Hora</th>
                <th className="px-4 py-3 font-medium">Modelo</th>
                <th className="px-4 py-3 font-medium text-right">Tokens (In/Out)</th>
                <th className="px-4 py-3 font-medium text-right">Costo Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.slice(0, 20).map(record => (
                <tr key={record.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                    {new Date(record.timestamp).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-slate-800 font-medium">
                    {record.model}
                  </td>
                  <td className="px-4 py-3 text-slate-600 text-right">
                    <span className="text-indigo-600">{record.inputTokens}</span> / <span className="text-emerald-600">{record.outputTokens}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-900 font-bold text-right">
                    ${record.totalCost.toFixed(6)}
                  </td>
                </tr>
              ))}
              {records.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                    No hay registros de consumo todavía.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {records.length > 20 && (
          <div className="p-3 bg-slate-50 text-center text-xs text-slate-500 border-t border-slate-100">
            Mostrando los últimos 20 registros. Exporta a CSV para ver el historial completo.
          </div>
        )}
      </div>
    </div>
  );
}
