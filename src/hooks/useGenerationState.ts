import { useState } from 'react';

export function useGenerationState() {
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [selectedModel, setSelectedModel] = useState<'gemini-3.1-pro-preview' | 'gemini-3-flash-preview'>('gemini-3.1-pro-preview');
  const [generationStep, setGenerationStep] = useState(0);
  const [generatedContent, setGeneratedContent] = useState('');
  const [originalityScore, setOriginalityScore] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentRagContext, setCurrentRagContext] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  return {
    isGenerating, setIsGenerating,
    isPaused, setIsPaused,
    selectedModel, setSelectedModel,
    generationStep, setGenerationStep,
    generatedContent, setGeneratedContent,
    originalityScore, setOriginalityScore,
    error, setError,
    currentRagContext, setCurrentRagContext,
    isAnalyzing, setIsAnalyzing
  };
}
