import { jsPDF } from 'jspdf';
import { Document, Packer, Paragraph, TextRun, AlignmentType, Header, PageNumber } from 'docx';
import { saveAs } from 'file-saver';
import { PAGE_SIZES } from '../lib/academic-constants';
import { DocVersion } from '../types';

interface ExportParams {
  generatedContent: string;
  customRequirements: string;
  displayTitle: string;
  author: string;
  country: string;
  pageSize: keyof typeof PAGE_SIZES;
  activeVersions: DocVersion[];
  activeVersionId: string | null;
  topic: string;
}

export function useExport() {
  const exportToWord = async (params: ExportParams) => {
    const { generatedContent, customRequirements, displayTitle, author, country, pageSize, activeVersions, activeVersionId, topic } = params;
    if (!generatedContent) return;

    const lowerReqs = customRequirements.toLowerCase();
    let docFont = "Arial";
    if (lowerReqs.includes("times new roman")) docFont = "Times New Roman";
    else if (lowerReqs.includes("calibri")) docFont = "Calibri";
    else if (lowerReqs.includes("georgia")) docFont = "Georgia";
    
    let lineSpacing = 360; // Default 1.5 (240 * 1.5)
    if (lowerReqs.includes("interlineado: 2") || lowerReqs.includes("doble espacio") || lowerReqs.includes("interlineado doble")) lineSpacing = 480;
    else if (lowerReqs.includes("interlineado: 1.0") || lowerReqs.includes("espacio sencillo")) lineSpacing = 240;
    else if (lowerReqs.includes("interlineado: 1.15")) lineSpacing = 276;

    const paragraphs: Paragraph[] = [];

    // --- PORTADA APA 7 ---
    for(let i=0; i<4; i++) {
      paragraphs.push(new Paragraph({ text: '', spacing: { line: 480 } }));
    }

    paragraphs.push(new Paragraph({
      children: [new TextRun({ text: displayTitle, font: docFont, size: 24, bold: true })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 360, line: lineSpacing }
    }));

    if (author) {
      paragraphs.push(new Paragraph({
        children: [new TextRun({ text: author, font: docFont, size: 24 })],
        alignment: AlignmentType.CENTER,
        spacing: { line: lineSpacing }
      }));
    }

    paragraphs.push(new Paragraph({
      text: '',
      pageBreakBefore: true
    }));

    paragraphs.push(new Paragraph({
      children: [new TextRun({ text: displayTitle, font: docFont, size: 24, bold: true })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 360, line: lineSpacing }
    }));

    const contentParagraphs = generatedContent.split('\n').map(text => {
      if (text.trim() === '') return new Paragraph({ text: '', spacing: { line: lineSpacing } });
      
      if (text.startsWith('### ')) {
        return new Paragraph({
          children: [new TextRun({ text: text.replace('### ', ''), font: docFont, size: 24, bold: true, italics: true })],
          spacing: { line: lineSpacing },
          alignment: AlignmentType.LEFT,
        });
      } else if (text.startsWith('## ')) {
        return new Paragraph({
          children: [new TextRun({ text: text.replace('## ', ''), font: docFont, size: 24, bold: true })],
          spacing: { line: lineSpacing },
          alignment: AlignmentType.LEFT,
        });
      } else if (text.startsWith('# ')) {
        return new Paragraph({
          children: [new TextRun({ text: text.replace('# ', ''), font: docFont, size: 24, bold: true })],
          spacing: { line: lineSpacing },
          alignment: AlignmentType.CENTER,
        });
      }

      return new Paragraph({
        children: [new TextRun({ text: text.trim(), font: docFont, size: 24 })],
        spacing: { line: lineSpacing },
        alignment: AlignmentType.LEFT,
        indent: { firstLine: 720 },
      });
    });

    paragraphs.push(...contentParagraphs);

    const currentVersion = activeVersions.find(v => v.id === activeVersionId);
    if (currentVersion?.changeSummary) {
      paragraphs.push(new Paragraph({
        text: '',
        pageBreakBefore: true
      }));

      paragraphs.push(new Paragraph({
        children: [new TextRun({ text: "REPORTE DE ATENCIÓN A OBSERVACIONES", font: docFont, size: 28, bold: true })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 360, line: lineSpacing }
      }));

      if (currentVersion.observationUsed) {
        paragraphs.push(new Paragraph({
          children: [new TextRun({ text: "OBSERVACIÓN RECIBIDA:", font: docFont, size: 24, bold: true })],
          spacing: { before: 240, line: lineSpacing }
        }));
        paragraphs.push(new Paragraph({
          children: [new TextRun({ text: currentVersion.observationUsed, font: docFont, size: 24, italics: true })],
          spacing: { after: 240, line: lineSpacing }
        }));
      }

      paragraphs.push(new Paragraph({
        children: [new TextRun({ text: "CÓMO SE ATENDIÓ:", font: docFont, size: 24, bold: true })],
        spacing: { before: 240, line: lineSpacing }
      }));

      const summaryParagraphs = currentVersion.changeSummary.split('\n').map(text => {
        return new Paragraph({
          children: [new TextRun({ text: text.trim(), font: docFont, size: 24 })],
          spacing: { line: lineSpacing },
          alignment: AlignmentType.LEFT,
          indent: { firstLine: 720 },
        });
      });
      paragraphs.push(...summaryParagraphs);
    }

    const doc = new Document({
      sections: [{
        properties: {
          page: {
            size: {
              width: PAGE_SIZES[pageSize].width,
              height: PAGE_SIZES[pageSize].height,
            },
            margin: {
              top: 1417,
              right: 1417,
              bottom: 1417,
              left: 1417,
            },
            pageNumbers: {
              start: 1,
              formatType: "decimal",
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: docFont,
                    size: 24,
                  }),
                ],
              }),
            ],
          }),
        },
        children: paragraphs,
      }],
    });

    const blob = await Packer.toBlob(doc);
    
    const versionIndex = activeVersions.findIndex(v => v.id === activeVersionId) + 1;
    const dateStr = new Date().toLocaleDateString('es-ES').replace(/\//g, '-');
    const safeTopic = (topic || 'Marco_Teorico').replace(/[^a-z0-9]/gi, '_').substring(0, 20);
    
    let fileName = \`\${safeTopic}_v\${versionIndex}_\${dateStr}.docx\`;
    if (author && country) {
      const safeAuthor = author.replace(/[^a-zA-Z0-9]/g, '_');
      const safeCountry = country.replace(/[^a-zA-Z0-9]/g, '_');
      fileName = \`\${safeAuthor}_\${safeCountry}.docx\`;
    }
    
    saveAs(blob, fileName);
  };

  const exportToLatex = (params: ExportParams) => {
    const { generatedContent, displayTitle, author, country, activeVersions } = params;
    if (!generatedContent) return;

    let latexContent = generatedContent;

    latexContent = latexContent
      .replace(/### (.*?)\n/g, '\\subsubsection{$1}\n')
      .replace(/## (.*?)\n/g, '\\subsection{$1}\n')
      .replace(/# (.*?)\n/g, '\\section{$1}\n')
      .replace(/\*\*(.*?)\*\*/g, '\\textbf{$1}')
      .replace(/\*(.*?)\*/g, '\\textit{$1}');

    const latexTemplate = \`\\documentclass[12pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[spanish]{babel}
\\usepackage{amsmath}
\\usepackage{graphicx}
\\usepackage{hyperref}

\\title{\${displayTitle}}
\\author{\${author || 'Autor'} \\\\ \${country || ''}}
\\date{\\today}

\\begin{document}

\\maketitle

\${latexContent}

\\end{document}\`;

    const blob = new Blob([latexTemplate], { type: 'text/plain;charset=utf-8' });
    const fileName = \`\${displayTitle.substring(0, 30).replace(/[^a-z0-9]/gi, '_')}_V\${activeVersions.length}.tex\`;
    saveAs(blob, fileName);
  };

  const exportToPdf = (params: ExportParams) => {
    const { generatedContent, pageSize, displayTitle, author, country, activeVersions } = params;
    if (!generatedContent) return;
    
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: pageSize === 'LETTER' ? 'letter' : 'a4'
    });

    const margin = 25.4;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const contentWidth = pageWidth - (margin * 2);

    doc.setFont('times', 'bold');
    doc.setFontSize(18);
    const titleLines = doc.splitTextToSize(displayTitle.toUpperCase(), contentWidth);
    doc.text(titleLines, pageWidth / 2, 80, { align: 'center' });

    if (author) {
      doc.setFont('times', 'normal');
      doc.setFontSize(14);
      doc.text(author, pageWidth / 2, 120, { align: 'center' });
    }

    if (country) {
      doc.setFontSize(12);
      doc.text(country, pageWidth / 2, 130, { align: 'center' });
    }

    const today = new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
    doc.text(today, pageWidth / 2, pageHeight - 40, { align: 'center' });

    doc.addPage();

    doc.setFont('times', 'normal');
    doc.setFontSize(12);
    
    const cleanText = generatedContent
      .replace(/### (.*?)\\n/g, '\\n$1\\n')
      .replace(/## (.*?)\\n/g, '\\n$1\\n')
      .replace(/# (.*?)\\n/g, '\\n$1\\n')
      .replace(/\\*\\*(.*?)\\*\\*/g, '$1')
      .replace(/\\*(.*?)\\*/g, '$1');

    const lines = doc.splitTextToSize(cleanText, contentWidth);
    
    let y = margin;
    lines.forEach((line: string) => {
      if (y + 7 > pageHeight - margin) {
        doc.addPage();
        y = margin;
      }
      
      if (line.trim().length > 0 && line === line.toUpperCase() && line.length < 100) {
        doc.setFont('times', 'bold');
      } else {
        doc.setFont('times', 'normal');
      }
      
      doc.text(line, margin, y);
      y += 7;
    });

    const fileName = \`\${displayTitle.substring(0, 30).replace(/[^a-z0-9]/gi, '_')}_V\${activeVersions.length}_\${new Date().toISOString().split('T')[0]}.pdf\`;
    doc.save(fileName);
  };

  return { exportToWord, exportToLatex, exportToPdf };
}
