import { GoogleGenAI, Type } from "../lib/gemini-monitor";
import { jsonrepair } from 'jsonrepair';
import { openDB, DBSchema, IDBPDatabase } from 'idb';

const API_KEY = process.env.GEMINI_API_KEY || '';

export interface RagChunk {
  id: string;
  source: string; // File name or Drive file ID
  content: string; // The JSON string or raw text
  embedding?: number[];
}

interface RagDB extends DBSchema {
  knowledgeBase: {
    key: string;
    value: RagChunk;
    indexes: { 'by-source': string };
  };
}

let dbPromise: Promise<IDBPDatabase<RagDB>> | null = null;

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<RagDB>('rag-knowledge-base', 1, {
      upgrade(db) {
        const store = db.createObjectStore('knowledgeBase', { keyPath: 'id' });
        store.createIndex('by-source', 'source');
      },
    });
  }
  return dbPromise;
}

let knowledgeBase: RagChunk[] = [];
let isLoaded = false;

export async function loadKnowledgeBase() {
  if (isLoaded) return knowledgeBase;
  try {
    const db = await getDB();
    knowledgeBase = await db.getAll('knowledgeBase');
    isLoaded = true;
  } catch (error) {
    console.error("Error loading knowledge base from IndexedDB:", error);
  }
  return knowledgeBase;
}

async function saveChunksToDB(chunks: RagChunk[]) {
  try {
    const db = await getDB();
    const tx = db.transaction('knowledgeBase', 'readwrite');
    await Promise.all(chunks.map(chunk => tx.store.put(chunk)));
    await tx.done;
  } catch (error) {
    console.error("Error saving chunks to IndexedDB:", error);
  }
}

function cosineSimilarity(vecA: number[], vecB: number[]): number {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 5, initialDelay = 2000): Promise<T> {
  let retries = 0;
  while (true) {
    try {
      return await fn();
    } catch (error: any) {
      const errorStr = JSON.stringify(error);
      const isRateLimit = errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || 
                          (error?.message && (error.message.includes('429') || error.message.includes('RESOURCE_EXHAUSTED')));
      
      if (isRateLimit && retries < maxRetries) {
        const delay = initialDelay * Math.pow(2, retries);
        console.warn(`Rate limit hit in embeddings. Retrying in ${delay}ms... (Attempt ${retries + 1}/${maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, delay));
        retries++;
        continue;
      }
      throw error;
    }
  }
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  if (!texts || texts.length === 0) return [];
  
  try {
    const ai = new GoogleGenAI();
    
    const result = await withRetry(async () => {
      return await ai.models.embedContent({
        model: 'gemini-embedding-2-preview',
        contents: texts,
      });
    });
    
    if (!result.embeddings) return [];
    return result.embeddings.map((e: any) => e.values);
  } catch (error) {
    console.error("Error generating embeddings after retries:", error);
    return [];
  }
}

export async function addToKnowledgeBase(source: string, jsonItems: any[]) {
  const chunks: RagChunk[] = jsonItems.map((item, index) => ({
    id: `${source}-${index}-${Date.now()}`,
    source,
    content: typeof item === 'string' ? item : JSON.stringify(item)
  }));

  const textsToEmbed = chunks.map(c => c.content);
  
  // Process in smaller batches and add delay to avoid API limits
  const batchSize = 20;
  for (let i = 0; i < textsToEmbed.length; i += batchSize) {
    const batch = textsToEmbed.slice(i, i + batchSize);
    const embeddings = await generateEmbeddings(batch);
    
    for (let j = 0; j < embeddings.length; j++) {
      if (embeddings[j]) {
        chunks[i + j].embedding = embeddings[j];
      }
    }
    
    // Small delay between batches to be gentle on the API
    if (i + batchSize < textsToEmbed.length) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  const validChunks = chunks.filter(c => c.embedding && c.embedding.length > 0);
  await loadKnowledgeBase();
  knowledgeBase = [...knowledgeBase, ...validChunks];
  await saveChunksToDB(validChunks);
  
  return validChunks;
}

export async function indexDocumentForRAG(text: string, sourceName: string, onProgress?: (step: string) => void): Promise<number> {
  if (onProgress) onProgress(`Iniciando indexación rápida de ${sourceName}...`);
  
  // Faster approach: Use raw text chunks instead of LLM-structured facts
  // This avoids expensive LLM calls during indexing and is much faster.
  const RAG_CHUNK_SIZE = 2000;
  const RAG_OVERLAP = 200;
  
  const textChunks: string[] = [];
  let currentPos = 0;
  
  while (currentPos < text.length) {
    const endPos = Math.min(currentPos + RAG_CHUNK_SIZE, text.length);
    const chunk = text.substring(currentPos, endPos);
    textChunks.push(chunk);
    
    if (endPos === text.length) break;
    currentPos += (RAG_CHUNK_SIZE - RAG_OVERLAP);
  }

  if (onProgress) onProgress(`Generando embeddings para ${textChunks.length} fragmentos...`);
  
  // Process in smaller batches for embeddings and add delay
  const batchSize = 20;
  let totalItems = 0;
  const newChunks: RagChunk[] = [];
  
  await loadKnowledgeBase();
  
  for (let i = 0; i < textChunks.length; i += batchSize) {
    const batch = textChunks.slice(i, i + batchSize);
    const progressMsg = `Indexando fragmentos ${i + 1} a ${Math.min(i + batchSize, textChunks.length)} de ${textChunks.length}...`;
    if (onProgress) onProgress(progressMsg);
    
    const embeddings = await generateEmbeddings(batch);
    
    for (let j = 0; j < embeddings.length; j++) {
      if (embeddings[j]) {
        const chunk: RagChunk = {
          id: `${sourceName}-${i + j}-${Date.now()}`,
          source: sourceName,
          content: batch[j],
          embedding: embeddings[j]
        };
        knowledgeBase.push(chunk);
        newChunks.push(chunk);
        totalItems++;
      }
    }

    // Small delay between batches to be gentle on the API
    if (i + batchSize < textChunks.length) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  await saveChunksToDB(newChunks);

  if (onProgress) onProgress(`¡Indexación RAG completada! ${totalItems} fragmentos indexados.`);
  return totalItems;
}

export async function searchKnowledgeBase(query: string, topK: number = 5): Promise<RagChunk[]> {
  await loadKnowledgeBase();
  if (knowledgeBase.length === 0) return [];

  const queryEmbeddings = await generateEmbeddings([query]);
  if (!queryEmbeddings || queryEmbeddings.length === 0) return [];
  
  const queryVector = queryEmbeddings[0];

  const scoredChunks = knowledgeBase.map(chunk => ({
    chunk,
    score: cosineSimilarity(queryVector, chunk.embedding!)
  }));

  scoredChunks.sort((a, b) => b.score - a.score);
  
  return scoredChunks.slice(0, topK).map(s => s.chunk);
}

export async function askRagQuestion(query: string): Promise<{text: string, citations: string[]}> {
  const relevantChunks = await searchKnowledgeBase(query, 10);
  if (relevantChunks.length === 0) {
    return { 
      text: "No hay información en la base de conocimientos RAG para responder a esta pregunta. Sube un documento primero.",
      citations: []
    };
  }

  const context = relevantChunks.map(c => `[Fuente: ${c.source}]\n${c.content}`).join("\n\n");
  const uniqueSources = [...new Set(relevantChunks.map(c => c.source))];
  
  const ai = new GoogleGenAI();
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash',
    contents: `Eres un asistente experto en análisis forense de proyectos y reclamos. Responde a la pregunta del usuario basándote ÚNICAMENTE en el siguiente contexto. Si la respuesta no está en el contexto, di que no tienes suficiente información. Cita siempre tus fuentes.\n\nCONTEXTO:\n${context}\n\nPREGUNTA: ${query}`
  });
  
  return {
    text: response.text || "No se pudo generar una respuesta.",
    citations: uniqueSources
  };
}

export async function generateDocumentBriefing(sourceName: string): Promise<{summary: string, timeline: string[], actors: string[]}> {
  await loadKnowledgeBase();
  const chunks = knowledgeBase.filter(c => c.source === sourceName).slice(0, 20); // Take first 20 chunks for briefing
  if (chunks.length === 0) return { summary: '', timeline: [], actors: [] };

  const context = chunks.map(c => c.content).join("\n\n");
  const ai = new GoogleGenAI();
  
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash',
    contents: `Analiza el siguiente texto de un documento de ingeniería/reclamación y genera una guía de estudio estructurada en formato JSON estricto con las siguientes claves:
    - "summary": Un resumen ejecutivo de 2-3 párrafos.
    - "timeline": Un arreglo de strings con los 3-5 eventos cronológicos más importantes.
    - "actors": Un arreglo de strings con las 3-5 entidades, empresas o personas clave mencionadas.
    
    TEXTO:
    ${context.substring(0, 30000)}` // Limit context size
  });

  try {
    const text = response.text || "{}";
    const jsonStr = text.replace(/```json/g, '').replace(/```/g, '').trim();
    return JSON.parse(jsonStr);
  } catch (e) {
    console.error("Error parsing briefing JSON:", e);
    return { summary: 'No se pudo generar el resumen.', timeline: [], actors: [] };
  }
}

export async function generateAudioScript(sourceName: string): Promise<{host1: string, host2: string}[]> {
  await loadKnowledgeBase();
  const chunks = knowledgeBase.filter(c => c.source === sourceName).slice(0, 15);
  if (chunks.length === 0) return [];

  const context = chunks.map(c => c.content).join("\n\n");
  const ai = new GoogleGenAI();
  
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash',
    contents: `Crea un guion de podcast corto (estilo "Deep Dive" de NotebookLM) donde dos presentadores (Host 1 y Host 2) discuten los puntos más interesantes del siguiente documento. 
    Debe ser conversacional, dinámico y fácil de escuchar.
    Devuelve ÚNICAMENTE un arreglo JSON estricto de objetos con las claves "host1" o "host2" conteniendo el diálogo.
    Ejemplo: [{"host1": "¡Hola! Hoy analizaremos un caso fascinante."}, {"host2": "Así es, se trata de un retraso masivo en la obra..."}]
    
    TEXTO:
    ${context.substring(0, 25000)}`
  });

  try {
    const text = response.text || "[]";
    const jsonStr = text.replace(/```json/g, '').replace(/```/g, '').trim();
    return JSON.parse(jsonStr);
  } catch (e) {
    console.error("Error parsing audio script JSON:", e);
    return [];
  }
}

export async function clearKnowledgeBase() {
  knowledgeBase = [];
  try {
    const db = await getDB();
    await db.clear('knowledgeBase');
  } catch (error) {
    console.error("Error clearing knowledge base from IndexedDB:", error);
  }
}

export async function getKnowledgeBaseStats() {
  await loadKnowledgeBase();
  return {
    totalChunks: knowledgeBase.length,
    sources: [...new Set(knowledgeBase.map(c => c.source))]
  };
}
