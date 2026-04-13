import { getKnowledgeBase, KnowledgeBaseEntry } from '../data/knowledgeBase';

export async function getRelevantContext(query: string): Promise<KnowledgeBaseEntry[]> {
  const knowledgeBase = await getKnowledgeBase();
  // Simple keyword-based retrieval for now
  const queryLower = query.toLowerCase();

  
  // Extract some key terms from the query to search in the knowledge base
  const keyTerms = [
    'delay', 'disruption', 'acceleration', 'weather', 'productivity', 'schedule', 'cost', 'claim', 
    'fidic', 'aace', 'impact', 'concurrent', 'window', 'tia', 'scl', 'quantum', 'entitlement', 
    'causation', 'extension of time', 'eot', 'notice', 'measured mile', 'baseline', 'critical path',
    'float', 'pacing', 'force majeure', 'unforeseeable', 'site conditions', 'variation', 'change order',
    'total cost', 'modified total cost', 'jury verdict', 'quantum meruit', 'discrete damages', 'cost variance',
    'leonard', 'ibbs', 'cii', 'mcaa factors', 'overcrowding', 'acceleration', 'disruption'
  ];
  const foundTerms = keyTerms.filter(term => queryLower.includes(term));
  
  if (foundTerms.length === 0) {
    // Fallback to random or default items if no specific terms found
    return knowledgeBase.slice(0, 3);
  }

  // Score items based on how many found terms they contain
  const scoredItems = knowledgeBase.map(item => {
    const itemText = (item.title + ' ' + item.content).toLowerCase();
    let score = 0;
    foundTerms.forEach(term => {
      if (itemText.includes(term)) score++;
    });
    return { item, score };
  });

  // Sort by score descending and take top 3
  return scoredItems
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(x => x.item)
    .slice(0, 5);
}
