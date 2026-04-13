export class GoogleGenAIProxy {
  constructor(options?: any) {}
  models = {
    generateContent: async (params: any) => {
      const res = await fetch('/api/gemini/generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Error: ${res.status}`);
      }
      return await res.json();
    },
    embedContent: async (params: any) => {
      const res = await fetch('/api/gemini/embedContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Error: ${res.status}`);
      }
      return await res.json();
    }
  };
}
