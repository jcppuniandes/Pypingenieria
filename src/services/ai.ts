import { GoogleGenAIProxy as GoogleGenAI } from '../lib/gemini-proxy';

export const calculateOriginality = (generated: string, source: string) => {
  if (!source || source.trim() === '') return 100;
  
  // Remove text inside quotes (we allow literal copies if quoted)
  const textToCheck = generated.replace(/"[^"]*"/g, '');
  const words = textToCheck.toLowerCase().match(/\b\w{3,}\b/g) || []; // words 3+ chars
  const sourceLower = source.toLowerCase();
  
  if (words.length < 5) return 100;
  
  let matchCount = 0;
  const N = 5; // 5-gram check
  const matchedIndices = new Set();
  
  for (let i = 0; i <= words.length - N; i++) {
    const phrase = words.slice(i, i + N).join(' ');
    if (sourceLower.includes(phrase)) {
      for(let j=0; j<N; j++) matchedIndices.add(i+j);
    }
  }
  
  const copyPercentage = (matchedIndices.size / words.length) * 100;
  return Math.max(0, Math.round(100 - copyPercentage));
};

export const callGeminiWithRetry = async (params: any, signal?: AbortSignal, retries = 15, initialDelay = 15000) => {
  let delay = initialDelay;
  let currentParams = { ...params };
  
  if (!currentParams.config) currentParams.config = {};
  if (!currentParams.config.maxOutputTokens) currentParams.config.maxOutputTokens = 8192;

  for (let i = 0; i < retries; i++) {
    if (signal?.aborted) {
      throw new Error("Generación cancelada por el usuario.");
    }
    try {
      const currentAi = new GoogleGenAI();
      const response = await currentAi.models.generateContent(currentParams);
      return response;
    } catch (err: any) {
      if (signal?.aborted) {
        throw new Error("Generación cancelada por el usuario.");
      }
      const errorMessage = err?.message || String(err);
      const isQuotaError = errorMessage.toLowerCase().includes('quota') || 
                          errorMessage.includes('429') || 
                          err?.status === 'RESOURCE_EXHAUSTED';
      
      if (isQuotaError) {
        console.warn(`Cuota excedida. Reintento ${i + 1}/${retries} en ${delay/1000}s...`);
        
        // Fallback to Flash if Pro fails and we are on Pro
        if (currentParams.model === 'gemini-3.1-pro-preview' && i > 2) {
          console.info("Cambiando a modelo Flash por saturación de cuota Pro...");
          currentParams.model = 'gemini-3-flash-preview';
        }

        await new Promise(resolve => setTimeout(resolve, delay));
        delay *= 1.5; // Exponential backoff
        continue;
      }
      
      throw err;
    }
  }
  throw new Error("Se superaron los reintentos por cuota de API.");
};
