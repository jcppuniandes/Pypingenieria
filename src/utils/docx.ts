import JSZip from 'jszip';

export const extractCommentsFromDocx = async (file: File): Promise<string> => {
  console.log(`Procesando archivo Word: ${file.name}`);
  try {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);
    
    const commentsXml = await zip.file("word/comments.xml")?.async("string");
    const documentXml = await zip.file("word/document.xml")?.async("string");
    
    let extractedText = "";

    if (commentsXml) {
      console.log("Archivo comments.xml encontrado, extrayendo...");
      const parser = new DOMParser();
      const xmlComments = parser.parseFromString(commentsXml, "text/xml");
      
      const commentContexts: Record<string, string> = {};
      
      if (documentXml) {
        const xmlDoc = parser.parseFromString(documentXml, "text/xml");
        let activeCommentIds: string[] = [];
        
        const traverse = (node: Node) => {
          if (node.nodeName === "w:commentRangeStart") {
            const id = (node as Element).getAttribute("w:id");
            if (id) {
              activeCommentIds.push(id);
              if (!commentContexts[id]) commentContexts[id] = "";
            }
          } else if (node.nodeName === "w:commentRangeEnd") {
            const id = (node as Element).getAttribute("w:id");
            if (id) {
              activeCommentIds = activeCommentIds.filter(activeId => activeId !== id);
            }
          } else if (node.nodeName === "w:t") {
            if (activeCommentIds.length > 0 && node.textContent) {
              activeCommentIds.forEach(id => {
                commentContexts[id] += node.textContent;
              });
            }
          }
          
          for (let i = 0; i < node.childNodes.length; i++) {
            traverse(node.childNodes[i]);
          }
        };
        
        traverse(xmlDoc.documentElement);
      }

      const comments = xmlComments.getElementsByTagName("w:comment");
      for (let i = 0; i < comments.length; i++) {
        const commentId = comments[i].getAttribute("w:id");
        const author = comments[i].getAttribute("w:author");
        const textNodes = comments[i].getElementsByTagName("w:t");
        let commentText = "";
        for (let j = 0; j < textNodes.length; j++) {
          commentText += textNodes[j].textContent;
        }
        
        if (commentText.trim()) {
          const context = commentId ? commentContexts[commentId] : "";
          extractedText += `[Comentario de ${author || 'Autor'}]: "${commentText}" ${context ? `(Sobre el texto: "${context}")` : ''}\n\n`;
        }
      }
    }

    if (!extractedText) {
      console.log("No se encontraron comentarios en el archivo Word.");
    }

    return extractedText;
  } catch (err) {
    console.error("Error al extraer comentarios de Word:", err);
    return "";
  }
};
