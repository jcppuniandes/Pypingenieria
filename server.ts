import express, { Request, Response, NextFunction } from "express";
import "dotenv/config";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import { google } from "googleapis";
import session from "express-session";
import cookieParser from "cookie-parser";
import crypto from "crypto";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- Simple in-memory rate limiter (no extra dependency) ---
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const entry = rateLimitMap.get(key);
    if (!entry || now > entry.resetAt) {
      rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      return res.status(429).json({ error: 'Demasiadas solicitudes. Espera un momento.' });
    }
    next();
  };
}

async function startServer() {
  const app = express();
  const PORT = parseInt(process.env.PORT || '3000', 10);

  // Trust proxy is required for secure cookies behind a reverse proxy (like AI Studio)
  app.set('trust proxy', 1);

  app.use(express.json());
  app.use(cookieParser());
  // SESSION_SECRET must be persistent — a random fallback invalidates sessions on every restart.
  if (!process.env.SESSION_SECRET && process.env.NODE_ENV === 'production') {
    console.error('FATAL: SESSION_SECRET env var is not set. All sessions will be lost on restart.');
    process.exit(1);
  }
  const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(64).toString('hex');
  app.use(
    session({
      secret: sessionSecret,
      resave: false,
      saveUninitialized: false,
      cookie: {
        secure: true,
        sameSite: "none",
        httpOnly: true,
      },
    })
  );

  const redirectUri = process.env.APP_URL 
    ? `${process.env.APP_URL}/auth/google/callback`
    : `http://localhost:3000/auth/google/callback`;

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri
  );

  console.log("🚀 Google OAuth Configuration:");
  console.log("- GOOGLE_CLIENT_ID:", process.env.GOOGLE_CLIENT_ID ? "✅ Configured" : "❌ MISSING");
  console.log("- GOOGLE_CLIENT_SECRET:", process.env.GOOGLE_CLIENT_SECRET ? "✅ Configured" : "❌ MISSING");
  console.log("- Redirect URI (Default):", redirectUri);

  // --- OAuth Routes ---

  app.get("/api/auth/google/url", (req, res) => {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return res.status(500).json({ error: "Las credenciales de Google no están configuradas en el servidor." });
    }
    
    const clientOrigin = req.query.origin as string || process.env.APP_URL || 'http://localhost:3000';
    const service = req.query.service as string || 'drive';
    
    const cleanOrigin = clientOrigin.replace(/\/$/, '');
    const redirectUri = `${cleanOrigin}/auth/google/callback`;
    
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      redirectUri
    );

    let scopes = [
      "https://www.googleapis.com/auth/userinfo.profile",
      "https://www.googleapis.com/auth/userinfo.email",
    ];

    if (service === 'gmail') {
      scopes.push(
        "https://www.googleapis.com/auth/gmail.readonly",
        "https://www.googleapis.com/auth/gmail.modify",
        "https://www.googleapis.com/auth/gmail.send"
      );
    } else {
      scopes.push("https://www.googleapis.com/auth/drive.readonly");
    }

    const stateObj = { origin: clientOrigin, service };

    const url = oauth2Client.generateAuthUrl({
      access_type: "offline",
      scope: scopes,
      prompt: "consent",
      include_granted_scopes: true,
      state: Buffer.from(JSON.stringify(stateObj)).toString('base64')
    });
    res.json({ url });
  });

  app.get("/auth/google/callback*", async (req, res) => {
    const { code, state, error } = req.query;
    
    if (error) {
      // Escape the error string to prevent XSS (this value comes from an OAuth redirect URL param)
      const safeError = String(error).replace(/[<>"'&]/g, c =>
        ({ '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '&': '&amp;' }[c] ?? c)
      );
      return res.status(400).send(`
        <html>
          <body style="font-family: sans-serif; padding: 20px; text-align: center;">
            <h2 style="color: #d32f2f;">Autenticación cancelada o fallida</h2>
            <p>Google reportó: ${safeError}</p>
            <p style="font-size: 12px; color: #666;">Por favor, cierra esta ventana e intenta nuevamente.</p>
          </body>
        </html>
      `);
    }

    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return res.status(500).send(`
        <html>
          <body style="font-family: sans-serif; padding: 20px; text-align: center;">
            <h2 style="color: #d32f2f;">Configuración incompleta</h2>
            <p>Las credenciales de Google (GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET) no están configuradas en el servidor.</p>
            <p>Si esta es una <b>App Compartida (Shared App)</b>, debes configurar los Secretos en el menú de Configuración (⚙️) de la App Compartida en AI Studio.</p>
            <p style="font-size: 12px; color: #666;">Por favor, cierra esta ventana e intenta nuevamente después de configurar las credenciales.</p>
          </body>
        </html>
      `);
    }

    // Retrieve the exact origin from the state parameter
    let clientOrigin = process.env.APP_URL || 'http://localhost:3000';
    let service = 'drive';
    
    try {
      if (state) {
        const decodedState = Buffer.from(state as string, 'base64').toString('utf-8');
        const stateObj = JSON.parse(decodedState);
        if (stateObj.origin) clientOrigin = stateObj.origin;
        if (stateObj.service) service = stateObj.service;
      }
    } catch (e) {
      // Fallback for old state format
      clientOrigin = (state as string) || clientOrigin;
    }

    // Remove any trailing slashes from clientOrigin to avoid double slashes
    const cleanOrigin = clientOrigin.replace(/\/$/, '');
    
    // IMPORTANTE: La URI de redirección aquí DEBE coincidir EXACTAMENTE con la que se usó
    // para generar la URL de autenticación en /api/auth/google/url
    const redirectUri = `${cleanOrigin}/auth/google/callback`;
    
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      redirectUri
    );

    try {
      const { tokens } = await oauth2Client.getToken(code as string);
      
      const grantedScopes = tokens.scope || '';
      if (service === 'gmail' && !grantedScopes.includes('gmail.readonly')) {
        return res.status(403).send(`
          <html>
            <body style="font-family: sans-serif; padding: 20px; text-align: center;">
              <h2 style="color: #d32f2f;">Permisos Insuficientes</h2>
              <p>No has marcado las casillas para dar acceso a Gmail.</p>
              <p>Por favor, cierra esta ventana, vuelve a hacer clic en "Conectar Google" y <b>asegúrate de marcar todas las casillas</b> en la pantalla de permisos.</p>
              <button onclick="window.close()" style="margin-top: 20px; padding: 10px 20px; background: #d32f2f; color: white; border: none; border-radius: 5px; cursor: pointer;">Cerrar ventana</button>
            </body>
          </html>
        `);
      }

      (req as any).session.tokens = tokens;
      
      // Obtener información del usuario para saber qué cuenta es
      oauth2Client.setCredentials(tokens);
      const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
      const userInfo = await oauth2.userinfo.get();
      (req as any).session.userEmail = userInfo.data.email;
      
      res.send(`
        <html>
          <body>
            <script>
              const authData = { 
                type: 'OAUTH_AUTH_SUCCESS', 
                tokens: ${JSON.stringify(tokens)}, 
                email: '${userInfo.data.email}',
                service: '${service}'
              };
              
              // 1. Intenta usar localStorage como fallback robusto (mismo origen)
              try {
                localStorage.setItem('oauth_auth_success', JSON.stringify(authData));
              } catch (e) {
                console.error('Error saving to localStorage', e);
              }

              // 2. Intenta enviar el mensaje a window.opener (si se abrió como popup)
              const targetOrigin = window.location.origin;
              if (window.opener) {
                window.opener.postMessage(authData, targetOrigin);
              }
              // 3. También intenta enviarlo al padre (si se abrió en un iframe o similar)
              if (window.parent && window.parent !== window) {
                window.parent.postMessage(authData, targetOrigin);
              }
              
              // Cierra la ventana si es un popup
              if (window.opener) {
                window.close();
              } else {
                // Si no se puede cerrar, redirige a la raíz
                window.location.href = '/';
              }
            </script>
            <p>Autenticación exitosa. Esta ventana se cerrará automáticamente.</p>
          </body>
        </html>
      `);
    } catch (error: any) {
      console.error("Error exchanging code for tokens:", error);
      const errorMessage = error?.message || "Error desconocido";
      res.status(500).send(`
        <html>
          <body style="font-family: sans-serif; padding: 20px; text-align: center;">
            <h2 style="color: #d32f2f;">Error en la autenticación</h2>
            <p>${errorMessage}</p>
            <p style="font-size: 12px; color: #666;">Por favor, cierra esta ventana e intenta nuevamente.</p>
          </body>
        </html>
      `);
    }
  });

  app.get("/api/auth/google/status", (req, res) => {
    const tokens = (req as any).session.tokens || null;
    const email = (req as any).session.userEmail;
    res.json({ 
      connected: !!tokens,
      email: email || null,
      tokens: tokens
    });
  });

  app.get("/api/auth/google/logout", (req, res) => {
    (req as any).session.destroy(() => {
      res.json({ success: true });
    });
  });

  // --- Helper to get tokens ---
  function getTokens(req: any) {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const tokenPart = authHeader.substring(7);
      let rawToken = tokenPart;
      
      // Try to decode URI component first (as sent by current getAuthHeaders)
      try {
        rawToken = decodeURIComponent(tokenPart);
      } catch (e) {
        // Not a URI encoded string, keep as is
      }

      // Try to decode base64 (alternative encoding)
      try {
        if (!rawToken.startsWith('{')) {
          const decoded = Buffer.from(rawToken, 'base64').toString();
          if (decoded.startsWith('{')) {
            rawToken = decoded;
          }
        }
      } catch (e) {
        // Not base64, keep as is
      }

      try {
        const parsed = JSON.parse(rawToken);
        return parsed;
      } catch (e) {
        // If it's not JSON, it's likely a raw access token string
        return { access_token: rawToken };
      }
    }
    return req.session?.tokens;
  }

  // --- Google Drive Proxy API ---

  app.get("/api/drive/search", async (req, res) => {
    try {
      const tokens = getTokens(req);
      if (!tokens) return res.status(401).json({ error: "No conectado" });

      if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return res.status(500).json({ error: "Las credenciales de Google no están configuradas en el servidor." });
      }

      const clientOrigin = req.headers.origin || process.env.APP_URL || 'http://localhost:3000';
      const localRedirectUri = `${clientOrigin}/auth/google/callback`;

      const localOauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        localRedirectUri
      );
      localOauth2Client.setCredentials(tokens);
      const drive = google.drive({ version: "v3", auth: localOauth2Client });

      const query = req.query.q ? String(req.query.q) : "";
      
      let driveQuery = "";
      if (query) {
        // Sanitize input: allow only alphanumeric, spaces, and basic punctuation
        const sanitizedQuery = query.replace(/[^\w\s\-\.]/gi, '').trim();
        const terms = sanitizedQuery.split(/\s+/).filter(t => t.length > 0);
        
        if (terms.length > 0) {
          const termQueries = terms.map(t => {
            const sanitized = t.replace(/'/g, "\\'");
            return `(name contains '${sanitized}' or fullText contains '${sanitized}')`;
          });
          driveQuery = `(${termQueries.join(' or ')}) and (mimeType = 'application/pdf' or mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')`;
        } else {
          driveQuery = "mimeType = 'application/pdf' or mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'";
        }
      } else {
        driveQuery = "mimeType = 'application/pdf' or mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'";
      }

      const response = await drive.files.list({
        q: driveQuery,
        pageSize: 30,
        fields: "files(id, name, mimeType)",
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });
      res.json(response.data.files);
    } catch (error: any) {
      if (error.message === 'invalid_grant' || error.response?.data?.error === 'invalid_grant') {
        console.warn("Drive API: invalid_grant (token expired or revoked)");
        return res.status(401).json({ error: "invalid_grant", details: "invalid_grant" });
      }
      console.error("Error searching drive:", error.message || error);
      if (error.response && error.response.data) {
        console.error("Drive API Error details:", JSON.stringify(error.response.data));
      }
      res.status(500).json({ error: "Error al buscar en Drive", details: error.message });
    }
  });

  app.get("/api/drive/read/:fileId", async (req, res) => {
    try {
      const tokens = getTokens(req);
      if (!tokens) return res.status(401).json({ error: "No conectado" });

      if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return res.status(500).json({ error: "Las credenciales de Google no están configuradas en el servidor." });
      }

      const clientOrigin = req.headers.origin || process.env.APP_URL || 'http://localhost:3000';
      const localRedirectUri = `${clientOrigin}/auth/google/callback`;

      const localOauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        localRedirectUri
      );
      localOauth2Client.setCredentials(tokens);
      const drive = google.drive({ version: "v3", auth: localOauth2Client });

      const { fileId } = req.params;
      const file = await drive.files.get({ fileId, fields: "name, mimeType" });
      
      let content = "";
      let base64 = "";

      if (file.data.mimeType === "application/vnd.google-apps.document") {
        const doc = await drive.files.export({
          fileId,
          mimeType: "text/plain",
        });
        content = doc.data as string;
      } else if (file.data.mimeType === "application/pdf" || 
                 file.data.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
        const response = await drive.files.get(
          { fileId, alt: "media" },
          { responseType: "arraybuffer" }
        );
        const buffer = Buffer.from(response.data as ArrayBuffer);
        base64 = buffer.toString("base64");
      } else {
        content = `[Archivo: ${file.data.name}, Tipo: ${file.data.mimeType}. El contenido binario no se puede leer directamente como texto plano en este prototipo.]`;
      }
      
      res.json({ name: file.data.name, content, base64, mimeType: file.data.mimeType });
    } catch (error: any) {
      if (error.message === 'invalid_grant' || error.response?.data?.error === 'invalid_grant') {
        console.warn("Drive API: invalid_grant (token expired or revoked)");
        return res.status(401).json({ error: "invalid_grant", details: "invalid_grant" });
      }
      console.error("Error reading file:", error.message || error);
      res.status(500).json({ error: "Error al leer el archivo", details: error.message });
    }
  });
  
  // --- Gmail Proxy API ---

  app.get("/api/gmail/list", async (req, res) => {
    try {
      const tokens = getTokens(req);
      if (!tokens) return res.status(401).json({ error: "No conectado" });

      if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return res.status(500).json({ error: "Las credenciales de Google no están configuradas en el servidor." });
      }

      const clientOrigin = req.headers.origin || process.env.APP_URL || 'http://localhost:3000';
      const localRedirectUri = `${clientOrigin}/auth/google/callback`;

      const localOauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        localRedirectUri
      );
      localOauth2Client.setCredentials(tokens);
      const gmail = google.gmail({ version: "v1", auth: localOauth2Client });

      const q = req.query.q ? String(req.query.q) : "is:unread";
      
      const response = await gmail.users.messages.list({
        userId: "me",
        q,
        maxResults: 20,
      });

      if (!response.data.messages) {
        return res.json([]);
      }

      const messages = await Promise.all(
        response.data.messages.map(async (msg) => {
          const details = await gmail.users.messages.get({
            userId: "me",
            id: msg.id!,
            format: "metadata",
            metadataHeaders: ["Subject", "From", "Date"],
          });
          
          const headers = details.data.payload?.headers || [];
          const subject = headers.find(h => h.name === "Subject")?.value || "(Sin asunto)";
          const from = headers.find(h => h.name === "From")?.value || "(Desconocido)";
          const date = headers.find(h => h.name === "Date")?.value || "";

          return {
            id: msg.id,
            threadId: msg.threadId,
            subject,
            from,
            date,
            snippet: details.data.snippet,
          };
        })
      );

      res.json(messages);
    } catch (error: any) {
      if (error.message === 'invalid_grant' || error.response?.data?.error === 'invalid_grant') {
        console.warn("Gmail API: invalid_grant (token expired or revoked)");
        return res.status(401).json({ error: "invalid_grant", details: "invalid_grant" });
      }
      console.error("Error listing emails:", error.message || error);
      res.status(500).json({ error: "Error al listar correos", details: error.message });
    }
  });

  app.get("/api/gmail/read/:messageId", async (req, res) => {
    try {
      const tokens = getTokens(req);
      if (!tokens) return res.status(401).json({ error: "No conectado" });

      if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return res.status(500).json({ error: "Las credenciales de Google no están configuradas en el servidor." });
      }

      const clientOrigin = req.headers.origin || process.env.APP_URL || 'http://localhost:3000';
      const localRedirectUri = `${clientOrigin}/auth/google/callback`;

      const localOauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        localRedirectUri
      );
      localOauth2Client.setCredentials(tokens);
      const gmail = google.gmail({ version: "v1", auth: localOauth2Client });

      const { messageId } = req.params;
      const response = await gmail.users.messages.get({
        userId: "me",
        id: messageId,
      });

      // Helper to extract body
      const getBody = (payload: any): string => {
        let body = "";
        if (payload.mimeType === 'text/plain' && payload.body?.data) {
          return Buffer.from(payload.body.data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8');
        } else if (payload.mimeType === 'text/html' && payload.body?.data) {
          body = Buffer.from(payload.body.data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8');
        }
        
        if (payload.parts) {
          for (const part of payload.parts) {
            const partBody = getBody(part);
            if (partBody) return partBody;
          }
        }
        return body;
      };

      const attachments: any[] = [];
      const extractAttachments = async (payload: any) => {
        if (payload.filename && payload.body?.attachmentId) {
          try {
            const attachment = await gmail.users.messages.attachments.get({
              userId: 'me',
              messageId: messageId,
              id: payload.body.attachmentId
            });
            attachments.push({
              filename: payload.filename,
              mimeType: payload.mimeType,
              data: attachment.data.data // base64url encoded
            });
          } catch (e) {
            console.error("Error fetching attachment:", e);
          }
        }
        if (payload.parts) {
          for (const part of payload.parts) {
            await extractAttachments(part);
          }
        }
      };
      
      await extractAttachments(response.data.payload);

      const body = getBody(response.data.payload);
      const headers = response.data.payload?.headers || [];
      const subject = headers.find(h => h.name === "Subject")?.value || "(Sin asunto)";
      const from = headers.find(h => h.name === "From")?.value || "(Desconocido)";
      const date = headers.find(h => h.name === "Date")?.value || "";

      res.json({
        id: response.data.id,
        subject,
        from,
        date,
        body,
        snippet: response.data.snippet,
        threadId: response.data.threadId,
        attachments
      });
    } catch (error: any) {
      if (error.message === 'invalid_grant' || error.response?.data?.error === 'invalid_grant') {
        console.warn("Gmail API: invalid_grant (token expired or revoked)");
        return res.status(401).json({ error: "invalid_grant", details: "invalid_grant" });
      }
      console.error("Error reading email:", error.message || error);
      res.status(500).json({ error: "Error al leer el correo", details: error.message });
    }
  });

  app.post("/api/gmail/send", async (req, res) => {
    try {
      const tokens = getTokens(req);
      if (!tokens) return res.status(401).json({ error: "No conectado" });

      const { to, subject, body, threadId, messageId } = req.body;

      const clientOrigin = req.headers.origin || process.env.APP_URL || 'http://localhost:3000';
      const localRedirectUri = `${clientOrigin}/auth/google/callback`;

      const localOauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        localRedirectUri
      );
      localOauth2Client.setCredentials(tokens);
      const gmail = google.gmail({ version: "v1", auth: localOauth2Client });

      const utf8Subject = `=?utf-8?B?${Buffer.from(subject).toString('base64')}?=`;
      const messageParts = [
        `To: ${to}`,
        'Content-Type: text/html; charset=utf-8',
        'MIME-Version: 1.0',
        `Subject: ${utf8Subject}`,
        '',
        body,
      ];
      const message = messageParts.join('\n');

      const encodedMessage = Buffer.from(message)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');

      const sendResponse = await gmail.users.messages.send({
        userId: 'me',
        requestBody: {
          raw: encodedMessage,
          threadId: threadId
        },
      });

      // Mark original as read if messageId provided
      if (messageId) {
        try {
          await gmail.users.messages.batchModify({
            userId: 'me',
            requestBody: {
              ids: [messageId],
              removeLabelIds: ['UNREAD']
            }
          });
        } catch (modifyError) {
          console.error("Error marking message as read:", modifyError);
        }
      }

      res.json(sendResponse.data);
    } catch (error: any) {
      if (error.message === 'invalid_grant' || error.response?.data?.error === 'invalid_grant') {
        console.warn("Gmail API: invalid_grant (token expired or revoked)");
        return res.status(401).json({ error: "invalid_grant", details: "invalid_grant" });
      }
      console.error("Error sending email:", error.message || error);
      res.status(500).json({ error: "Error al enviar el correo", details: error.message });
    }
  });

  // --- Gemini Proxy API ---
  // Rate limit: max 30 requests per minute per IP to protect API key costs.
  const geminiRateLimit = rateLimit(30, 60 * 1000);
  app.post("/api/gemini/generateContent", geminiRateLimit, async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: "GEMINI_API_KEY no está configurada en el servidor." });
      }
      const { GoogleGenAI } = await import("@google/genai");
      const genai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await genai.models.generateContent(req.body);
      res.json({ 
        text: response.text,
        functionCalls: response.functionCalls,
        candidates: response.candidates,
        usageMetadata: response.usageMetadata
      });
    } catch (error: any) {
      console.error("Gemini API Error:", error);
      res.status(500).json({ error: error.message || "Error al llamar a Gemini" });
    }
  });

  app.post("/api/gemini/embedContent", geminiRateLimit, async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: "GEMINI_API_KEY no está configurada en el servidor." });
      }
      const { GoogleGenAI } = await import("@google/genai");
      const genai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await genai.models.embedContent(req.body);
      res.json({ embeddings: response.embeddings });
    } catch (error: any) {
      console.error("Gemini API Error:", error);
      res.status(500).json({ error: error.message || "Error al generar embeddings" });
    }
  });

  // --- Vite Middleware ---

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    if (!process.env.SESSION_SECRET) {
      console.warn('WARNING: SESSION_SECRET is not set. Sessions will be lost on server restart.');
    }
  });
}

startServer();
