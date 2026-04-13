export interface KnowledgeBaseEntry {
  id: string;
  title: string;
  source: string;
  content: string;
  page: number;
}

let cachedKnowledgeBase: KnowledgeBaseEntry[] | null = null;

export async function getKnowledgeBase(): Promise<KnowledgeBaseEntry[]> {
  if (cachedKnowledgeBase) {
    return cachedKnowledgeBase;
  }
  try {
    const response = await fetch('/knowledgeBase.json');
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();
    cachedKnowledgeBase = data.map((item: any, index: number) => ({
      ...item,
      id: item.id || `kb-${index}`
    }));
    return cachedKnowledgeBase || [];
  } catch (error) {
    console.error("Failed to load knowledge base:", error);
    return [];
  }
}