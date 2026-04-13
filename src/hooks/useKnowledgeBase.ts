import { useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { AcademicReference } from '../types';
import { extractTextFromPDF } from '../services/pdf';

interface KnowledgeBaseState {
  user: any;
  topic: string;
  isDriveConnected: boolean;
  setDriveFiles: React.Dispatch<React.SetStateAction<{name: string, content: string}[]>>;
  setError: (error: string | null) => void;
}

export function useKnowledgeBase(state: KnowledgeBaseState) {
  const [isImportingDrive, setIsImportingDrive] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchEngine, setSearchEngine] = useState('openalex');
  const [searchResults, setSearchResults] = useState<AcademicReference[]>([]);
  const [searchError, setSearchError] = useState('');

  const reconstructAbstract = (invertedIndex: any) => {
    if (!invertedIndex) return '';
    const words: string[] = [];
    Object.entries(invertedIndex).forEach(([word, positions]) => {
      (positions as number[]).forEach(pos => {
        words[pos] = word;
      });
    });
    return words.join(' ');
  };

  const handleImportFromDrive = async () => {
    if (!state.isDriveConnected) {
      state.setError("Conecta tu cuenta de Google Drive primero en el panel principal.");
      return;
    }
    
    setIsImportingDrive(true);
    state.setError(null);
    try {
      let accessToken = '';
      if (state.user) {
        const drivePath = `users/${state.user.uid}/config/google_drive`;
        try {
          const driveDoc = await getDoc(doc(db, drivePath));
          if (driveDoc.exists()) {
            const driveData = driveDoc.data();
            const tokens = driveData.tokens;
            if (tokens) {
              accessToken = tokens.access_token || tokens;
            }
          }
        } catch (e) {
          handleFirestoreError(e, OperationType.GET, drivePath);
        }
      }

      if (!accessToken) {
        throw new Error("No se encontraron tokens de acceso. Por favor, reconecta Google Drive.");
      }

      const headers = { 'Authorization': `Bearer ${encodeURIComponent(accessToken)}` };
      
      const driveSearchQuery = state.topic.trim() ? state.topic : 'redaccion de documentos';
      const searchRes = await fetch(`/api/drive/search?q=${encodeURIComponent(driveSearchQuery)}`, { headers });
      if (!searchRes.ok) throw new Error("Error al buscar en Drive");
      
      const searchFiles = await searchRes.json();
      if (!searchFiles || searchFiles.length === 0) {
        state.setError(`No se encontraron documentos en Drive relacionados con: '${driveSearchQuery}'.`);
        setIsImportingDrive(false);
        return;
      }

      const importedFiles: {name: string, content: string}[] = [];
      
      for (const file of searchFiles.slice(0, 5)) {
        try {
          const readRes = await fetch(`/api/drive/read/${file.id}`, { headers });
          if (!readRes.ok) continue;
          
          const fileData = await readRes.json();
          let textContent = fileData.content || "";
          
          if (fileData.base64 && fileData.mimeType === 'application/pdf') {
            textContent = await extractTextFromPDF(fileData.base64, file.name);
          }

          if (textContent && textContent.trim()) {
            importedFiles.push({ name: file.name, content: textContent });
          }
        } catch (e) {
          console.error(`Error procesando archivo de Drive ${file.name}:`, e);
        }
      }

      if (importedFiles.length > 0) {
        state.setDriveFiles(prev => [...prev, ...importedFiles]);
      } else {
        state.setError("No se pudo extraer texto de los documentos encontrados en Drive.");
      }
    } catch (err) {
      console.error(err);
      state.setError("Hubo un error al importar desde Drive.");
    } finally {
      setIsImportingDrive(false);
    }
  };

  const handleSearchPapers = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setSearchError('');
    try {
      if (searchEngine === 'openalex') {
        const res = await fetch(`https://api.openalex.org/works?search=${encodeURIComponent(searchQuery)}&per-page=5&sort=cited_by_count:desc`);
        const data = await res.json();
        const results: AcademicReference[] = data.results.map((work: any) => ({
          id: work.id,
          title: work.title,
          authors: work.authorships?.map((a: any) => a.author.display_name).join(', ') || 'Autores desconocidos',
          year: work.publication_year,
          abstract: work.abstract_inverted_index ? reconstructAbstract(work.abstract_inverted_index) : 'Sin resumen disponible.',
          doi: work.doi || work.id
        }));
        setSearchResults(results);
      } else if (searchEngine === 'crossref') {
        const res = await fetch(`https://api.crossref.org/works?query=${encodeURIComponent(searchQuery)}&select=DOI,title,author,abstract,published,URL&rows=5`);
        const data = await res.json();
        if (data.message && data.message.items) {
          const results: AcademicReference[] = data.message.items.map((work: any) => ({
            id: work.DOI || Math.random().toString(),
            title: work.title?.[0] || 'Sin título',
            authors: work.author?.map((a: any) => `${a.given || ''} ${a.family || ''}`.trim()).join(', ') || 'Autores desconocidos',
            year: work.published?.['date-parts']?.[0]?.[0] || new Date().getFullYear(),
            abstract: work.abstract ? work.abstract.replace(/<[^>]*>?/gm, '') : 'Sin resumen disponible en Crossref.',
            doi: work.URL || work.DOI
          }));
          setSearchResults(results);
        } else {
          setSearchResults([]);
        }
      } else if (searchEngine === 'arxiv') {
        const res = await fetch(`https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(searchQuery)}&start=0&max_results=5`);
        const text = await res.text();
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(text, "text/xml");
        const entries = xmlDoc.getElementsByTagName("entry");
        const results: AcademicReference[] = [];
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          const title = entry.getElementsByTagName("title")[0]?.textContent || 'Sin título';
          const authors: string[] = [];
          const authorNodes = entry.getElementsByTagName("author");
          for (let j = 0; j < authorNodes.length; j++) {
            authors.push(authorNodes[j].getElementsByTagName("name")[0]?.textContent || '');
          }
          const published = entry.getElementsByTagName("published")[0]?.textContent || '';
          const year = published ? new Date(published).getFullYear() : new Date().getFullYear();
          const abstract = entry.getElementsByTagName("summary")[0]?.textContent || 'Sin resumen disponible.';
          const id = entry.getElementsByTagName("id")[0]?.textContent || Math.random().toString();
          results.push({
            id,
            title: title.trim(),
            authors: authors.join(', '),
            year,
            abstract: abstract.trim(),
            doi: id
          });
        }
        setSearchResults(results);
      } else if (searchEngine === 'doaj') {
        const res = await fetch(`https://doaj.org/api/v2/search/articles/${encodeURIComponent(searchQuery)}?pageSize=5`);
        const data = await res.json();
        if (data.results) {
          const results: AcademicReference[] = data.results.map((work: any) => ({
            id: work.id || Math.random().toString(),
            title: work.bibjson?.title || 'Sin título',
            authors: work.bibjson?.author?.map((a: any) => a.name).join(', ') || 'Autores desconocidos',
            year: work.bibjson?.year || new Date().getFullYear(),
            abstract: work.bibjson?.abstract || 'Sin resumen disponible en DOAJ.',
            doi: work.bibjson?.link?.find((l: any) => l.type === 'fulltext')?.url || work.id
          }));
          setSearchResults(results);
        } else {
          setSearchResults([]);
        }
      } else if (searchEngine === 'pubmed') {
        const searchRes = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(searchQuery)}&retmax=5&retmode=json`);
        const searchData = await searchRes.json();
        const ids = searchData.esearchresult?.idlist || [];
        if (ids.length > 0) {
          const summaryRes = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(',')}&retmode=json`);
          const summaryData = await summaryRes.json();
          const results: AcademicReference[] = ids.map((id: string) => {
            const work = summaryData.result[id];
            return {
              id: work.uid,
              title: work.title,
              authors: work.authors?.map((a: any) => a.name).join(', ') || 'Autores desconocidos',
              year: work.pubdate ? parseInt(work.pubdate.substring(0, 4)) : new Date().getFullYear(),
              abstract: 'Resumen disponible en el enlace (PubMed no retorna abstract en esummary).',
              doi: `https://pubmed.ncbi.nlm.nih.gov/${work.uid}/`
            };
          });
          setSearchResults(results);
        } else {
          setSearchResults([]);
        }
      }
    } catch (err) {
      console.error(err);
      setSearchError("Error al buscar documentos académicos.");
    } finally {
      setIsSearching(false);
    }
  };

  return {
    isImportingDrive,
    handleImportFromDrive,
    isSearching,
    searchQuery,
    setSearchQuery,
    searchEngine,
    setSearchEngine,
    searchResults,
    searchError,
    handleSearchPapers
  };
}
