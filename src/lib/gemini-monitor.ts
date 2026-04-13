import { GoogleGenAIProxy as OriginalGoogleGenAI } from "./gemini-proxy";
import { usageMonitor } from "./usage-monitor";

export { ThinkingLevel, Type, GenerateContentResponse } from "@google/genai";
export type { FunctionDeclaration } from "@google/genai";

export const GoogleGenAI = new Proxy(OriginalGoogleGenAI, {
  construct(target, args: any[]) {
    const instance = new target(args[0]);
    
    return new Proxy(instance, {
      get(instanceTarget: any, prop: string) {
        if (prop === 'models') {
          return new Proxy(instanceTarget.models, {
            get(modelsTarget: any, modelProp: string) {
              const origMethod = modelsTarget[modelProp];
              if (typeof origMethod === 'function') {
                if (modelProp === 'generateContent') {
                  return async function(...methodArgs: any[]) {
                    const params = methodArgs[0];
                    const response = await origMethod.apply(modelsTarget, methodArgs);
                    if (response.usageMetadata) {
                      usageMonitor.recordUsage(params.model || 'unknown', response.usageMetadata);
                    }
                    return response;
                  };
                }
                if (modelProp === 'generateContentStream') {
                  return async function*(...methodArgs: any[]) {
                    const params = methodArgs[0];
                    const stream = await origMethod.apply(modelsTarget, methodArgs);
                    let lastChunk: any = null;
                    for await (const chunk of stream) {
                      lastChunk = chunk;
                      yield chunk;
                    }
                    if (lastChunk && lastChunk.usageMetadata) {
                      usageMonitor.recordUsage(params.model || 'unknown', lastChunk.usageMetadata);
                    }
                  };
                }
                if (modelProp === 'embedContent') {
                  return async function(...methodArgs: any[]) {
                    const params = methodArgs[0];
                    const response = await origMethod.apply(modelsTarget, methodArgs);
                    if (response.usageMetadata) {
                      usageMonitor.recordUsage(params.model || 'unknown', response.usageMetadata);
                    }
                    return response;
                  };
                }
              }
              return origMethod;
            }
          });
        }
        return instanceTarget[prop];
      }
    });
  }
}) as typeof OriginalGoogleGenAI;
