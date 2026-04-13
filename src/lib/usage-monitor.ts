export interface UsageRecord {
  id: string;
  timestamp: number;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  inputCost: number;
  outputCost: number;
  totalCost: number;
}

export interface ModelPricing {
  inputPricePer1M: number;
  outputPricePer1M: number;
}

export interface UsageConfig {
  models: Record<string, ModelPricing>;
  monthlyLimit: number;
  thresholds: {
    yellow: number;
    red: number;
  };
}

const DEFAULT_CONFIG: UsageConfig = {
  models: {
    'gemini-3.1-pro-preview': { inputPricePer1M: 1.25, outputPricePer1M: 5.00 },
    'gemini-3-flash-preview': { inputPricePer1M: 0.075, outputPricePer1M: 0.30 },
    'gemini-2.5-flash-preview': { inputPricePer1M: 0.075, outputPricePer1M: 0.30 },
    'gemini-2.5-flash-image': { inputPricePer1M: 0.075, outputPricePer1M: 0.30 },
    'gemini-3.1-flash-image-preview': { inputPricePer1M: 0.075, outputPricePer1M: 0.30 },
    'gemini-embedding-2-preview': { inputPricePer1M: 0.02, outputPricePer1M: 0.00 },
  },
  monthlyLimit: 250,
  thresholds: {
    yellow: 100,
    red: 200,
  }
};

class UsageMonitor {
  private records: UsageRecord[] = [];
  private config: UsageConfig = DEFAULT_CONFIG;
  private storageKey = 'gemini_usage_data';
  private configKey = 'gemini_usage_config';
  private sessionStartTime = Date.now();

  constructor() {
    this.loadData();
  }

  private loadData() {
    try {
      const storedRecords = localStorage.getItem(this.storageKey);
      if (storedRecords) {
        this.records = JSON.parse(storedRecords);
      }
      const storedConfig = localStorage.getItem(this.configKey);
      if (storedConfig) {
        this.config = { ...DEFAULT_CONFIG, ...JSON.parse(storedConfig) };
      }
    } catch (e) {
      console.error("Error loading usage data", e);
    }
  }

  private saveData() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.records));
      // Dispatch custom event for real-time dashboard updates
      window.dispatchEvent(new CustomEvent('gemini_usage_updated'));
    } catch (e) {
      console.error("Error saving usage data", e);
    }
  }

  public saveConfig(newConfig: UsageConfig) {
    this.config = newConfig;
    try {
      localStorage.setItem(this.configKey, JSON.stringify(this.config));
      window.dispatchEvent(new CustomEvent('gemini_usage_updated'));
    } catch (e) {
      console.error("Error saving config", e);
    }
  }

  public getConfig() {
    return this.config;
  }

  public recordUsage(model: string, usageMetadata: any) {
    if (!usageMetadata) return;

    const inputTokens = usageMetadata.promptTokenCount || 0;
    const outputTokens = usageMetadata.candidatesTokenCount || 0;
    const totalTokens = usageMetadata.totalTokenCount || (inputTokens + outputTokens);

    // Find pricing or fallback to default flash pricing
    const pricing = this.config.models[model] || { inputPricePer1M: 0.075, outputPricePer1M: 0.30 };
    
    const inputCost = (inputTokens / 1000000) * pricing.inputPricePer1M;
    const outputCost = (outputTokens / 1000000) * pricing.outputPricePer1M;
    const totalCost = inputCost + outputCost;

    const record: UsageRecord = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      model,
      inputTokens,
      outputTokens,
      totalTokens,
      inputCost,
      outputCost,
      totalCost
    };

    this.records.push(record);
    this.saveData();
  }

  public getRecords() {
    return [...this.records].sort((a, b) => b.timestamp - a.timestamp);
  }

  public getMetrics() {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const today = now.toDateString();

    let sessionCost = 0;
    let dailyCost = 0;
    let monthlyCost = 0;
    let totalCost = 0;
    let totalRequests = this.records.length;
    
    const modelUsage: Record<string, number> = {};

    this.records.forEach(r => {
      totalCost += r.totalCost;
      
      const rDate = new Date(r.timestamp);
      if (rDate.getMonth() === currentMonth && rDate.getFullYear() === currentYear) {
        monthlyCost += r.totalCost;
      }
      if (rDate.toDateString() === today) {
        dailyCost += r.totalCost;
      }
      if (r.timestamp >= this.sessionStartTime) {
        sessionCost += r.totalCost;
      }

      modelUsage[r.model] = (modelUsage[r.model] || 0) + r.totalCost;
    });

    return {
      sessionCost,
      dailyCost,
      monthlyCost,
      totalCost,
      totalRequests,
      avgCostPerRequest: totalRequests > 0 ? totalCost / totalRequests : 0,
      modelUsage
    };
  }

  public clearData() {
    this.records = [];
    this.saveData();
  }

  public exportToCSV() {
    if (this.records.length === 0) return;
    
    const headers = ['ID', 'Fecha', 'Modelo', 'Input Tokens', 'Output Tokens', 'Total Tokens', 'Costo Input (USD)', 'Costo Output (USD)', 'Costo Total (USD)'];
    const rows = this.records.map(r => [
      r.id,
      new Date(r.timestamp).toISOString(),
      r.model,
      r.inputTokens,
      r.outputTokens,
      r.totalTokens,
      r.inputCost.toFixed(6),
      r.outputCost.toFixed(6),
      r.totalCost.toFixed(6)
    ]);
    
    const csvContent = [
      headers.join(','),
      ...rows.map(e => e.join(','))
    ].join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `gemini_usage_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

export const usageMonitor = new UsageMonitor();
