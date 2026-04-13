export interface Claim {
  id: string;
  title: string;
  description: string;
  type: string;
  entitlementScore: number;
  causationScore: number;
  quantumScore: number;
  estimatedValue?: number;
  date?: string;
  criticalPathImpact?: string;
  methodologyApplied?: string;
  methodologyDetails?: string;
  citations?: string[];
  calculationMethod?: string;
  example?: string;
  alignmentFIDIC?: string;
  alignmentAACE?: string;
  recommendations?: string[];
  status?: string;
  responsibleParty?: string;
  concurrency?: string;
  meritAnalysis?: string;
  // AACE 120R-21 Elements (7 points for merit demonstration)
  causalEventOccurrence?: string; // 1. Ocurrencia del evento causal
  changeRequirementCompliance?: string; // 2. Cumplimiento de requisitos de cambio o modificación
  claimRight?: string; // 3. Derecho a presentar reclamo
  impactDemonstration?: string; // 4. Demostración que el evento afectó los costos y/o tiempos
  mitigationEffort?: string; // 5. Esfuerzo prudente para mitigar el impacto
  responsibility?: string; // 6. Responsabilidad
  quantification?: string; // 7. Cuantificación del impacto
  // AACE 130R-23 Elements (Cumulative Impact)
  cumulativeImpactAnalysis?: string;
  synergisticEffectScore?: number;
  disruptionToUnchangedWork?: string;
}

export interface AnalysisResult {
  claims: Claim[];
  summary: string;
  overallRiskScore: number;
  totalClaimedValue: number;
  improvementPlan: string[];
  lessonsLearned: string[];
  clientComparison?: {
    matches: { 
      clientTitle: string; 
      aiTitle: string; 
      viability: string; 
      reasoning: string;
      cause?: string;
      responsibleParty?: string;
      meritAnalysis?: string;
      aace120RAnalysis?: string;
      aace130RAnalysis?: string;
    }[];
    missingInAI: { 
      clientTitle: string; 
      viability: string; 
      reasoning: string;
      cause?: string;
      responsibleParty?: string;
      meritAnalysis?: string;
      aace120RAnalysis?: string;
      aace130RAnalysis?: string;
    }[];
    missingInClient: { aiTitle: string; description: string }[];
  };
}

export interface DocSection {
  id: string;
  title: string;
  content: string;
  minWords: number;
  contextRefs: string[];
  status: 'pending' | 'drafting' | 'completed' | 'failed';
}

export interface DocBlueprint {
  id: string;
  title: string;
  sections: DocSection[];
  totalTargetWords: number;
  style: string;
  ragSummary: string;
}

export interface QualityReport {
  score: number;
  riskLevel: 'low' | 'medium' | 'high';
  apaDensity: string;
  originalityScore: number;
  forbiddenTermsFound: string[];
  structuralCoherence: string;
  improvementSuggestions: string[];
  requirementsValidation?: {
    lengthCheck: string;
    structureCheck: string;
    latexCheck: string;
    ragUsage: string;
    initialRequirementsStatus: 'passed' | 'failed' | 'partial';
  };
}

export interface DocVersion {
  id: string;
  date: number;
  title: string;
  content: string;
  originality: number | null;
  observationUsed?: string;
  changeSummary?: string;
  qualityReport?: QualityReport;
  blueprint?: DocBlueprint;
}

export interface AcademicReference {
  id: string;
  title: string;
  authors: string;
  year: number;
  abstract: string;
  doi?: string;
  textContent?: string;
  uid?: string;
}

export interface SavedDoc {
  id: string;
  topic: string;
  author: string;
  updatedAt: number;
  versions: DocVersion[];
  ragContext?: string;
  uid?: string;
}

export interface FeedbackItem {
  id: string;
  text: string;
  date: number;
  source: string;
  uid?: string;
}
