import { useState } from 'react';
import { DOC_TYPES, PAGE_SIZES } from '../lib/academic-constants';
import { DocBlueprint, QualityReport, SavedDoc, DocVersion, AcademicReference, FeedbackItem } from '../types';

export function useDocumentState() {
  const [topic, setTopic] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [generatedTitle, setGeneratedTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [country, setCountry] = useState('');
  const [wordCount, setWordCount] = useState('');
  const [pageCount, setPageCount] = useState('');
  const [pageSize, setPageSize] = useState<keyof typeof PAGE_SIZES>('A4');
  const [docType, setDocType] = useState<keyof typeof DOC_TYPES>('MARCO_TEORICO');
  const [academicLevel, setAcademicLevel] = useState('Doctorado');
  const [blueprint, setBlueprint] = useState<DocBlueprint | null>(null);
  const [qualityReport, setQualityReport] = useState<QualityReport | null>(null);
  const [customRequirements, setCustomRequirements] = useState('');
  
  // Persistence and Library
  const [savedDocs, setSavedDocs] = useState<SavedDoc[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [activeVersions, setActiveVersions] = useState<DocVersion[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [observations, setObservations] = useState('');
  const [observationFiles, setObservationFiles] = useState<File[]>([]);
  const [library, setLibrary] = useState<AcademicReference[]>([]);
  const [globalFeedback, setGlobalFeedback] = useState<FeedbackItem[]>([]);
  
  const [invoicingData, setInvoicingData] = useState({
    emisor: 'Juan Carlos Peñaranda Pimienta',
    cc: '1.065.617.382 de Valledupar',
    direccion: 'Calle 16 # 12-34, Valledupar, Cesar',
    telefono: '300 123 4567',
    email: 'repositorioiapyp@gmail.com',
    receptor: 'Zona Gestión / Martin Bazzano',
    usdAmount: '',
    trm: '',
    concept: 'Servicios de redacción académica - OT #',
  });

  return {
    topic, setTopic,
    customTitle, setCustomTitle,
    generatedTitle, setGeneratedTitle,
    author, setAuthor,
    country, setCountry,
    wordCount, setWordCount,
    pageCount, setPageCount,
    pageSize, setPageSize,
    docType, setDocType,
    academicLevel, setAcademicLevel,
    blueprint, setBlueprint,
    qualityReport, setQualityReport,
    customRequirements, setCustomRequirements,
    savedDocs, setSavedDocs,
    activeDocId, setActiveDocId,
    activeVersions, setActiveVersions,
    activeVersionId, setActiveVersionId,
    observations, setObservations,
    observationFiles, setObservationFiles,
    library, setLibrary,
    globalFeedback, setGlobalFeedback,
    invoicingData, setInvoicingData
  };
}
