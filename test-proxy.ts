import { GoogleGenAI as OriginalGoogleGenAI } from "@google/genai";

const GoogleGenAI = new Proxy(OriginalGoogleGenAI, {
  construct(target, args: any) {
    const instance = new target(...args);
    
    instance.models = new Proxy(instance.models, {
      get(modelsTarget: any, prop: string) {
        const origMethod = modelsTarget[prop];
        if (typeof origMethod === 'function') {
          if (prop === 'generateContent') {
            return async function(...methodArgs: any[]) {
              console.log("Intercepted generateContent!");
              const params = methodArgs[0];
              const response = await origMethod.apply(modelsTarget, methodArgs);
              console.log("Usage:", response.usageMetadata);
              return response;
            };
          }
        }
        return origMethod;
      }
    });
    
    return instance;
  }
}) as typeof OriginalGoogleGenAI;

const ai = new GoogleGenAI({ apiKey: "test" });
ai.models.generateContent({ model: "test", contents: "test" }).catch(e => console.log(e.message));
