<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />

# P&P Ingeniería — Plataforma de IA para Ingeniería y Proyectos

**Análisis de reclamaciones contractuales · Redacción académica · Control de proyectos · BIM**

[![Node.js](https://img.shields.io/badge/Node.js-20+-green)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)](https://typescriptlang.org)
[![React](https://img.shields.io/badge/React-19-61DAFB)](https://react.dev)
[![Gemini](https://img.shields.io/badge/Google%20Gemini-AI-orange)](https://ai.google.dev)
[![Firebase](https://img.shields.io/badge/Firebase-12-yellow)](https://firebase.google.com)

</div>

---

## Tabla de contenido

1. [Descripción](#descripción)
2. [Módulos principales](#módulos-principales)
3. [Arquitectura](#arquitectura)
4. [Requisitos previos](#requisitos-previos)
5. [Instalación y ejecución local](#instalación-y-ejecución-local)
6. [Despliegue en producción](#despliegue-en-producción)
7. [Variables de entorno](#variables-de-entorno)
8. [Configuración de Firebase](#configuración-de-firebase)
9. [Configuración de Google OAuth](#configuración-de-google-oauth)
10. [Estructura del proyecto](#estructura-del-proyecto)
11. [Guía de uso](#guía-de-uso)
12. [Roadmap](#roadmap)

---

## Descripción

Plataforma web full-stack con inteligencia artificial para profesionales de ingeniería civil, gerencia de proyectos y contratación pública en Colombia. Integra análisis de reclamaciones contractuales (metodología AACE), generación de documentos académicos con RAG, control de cronograma (CPM/Gantt), monitoreo de correo y procesamiento de modelos BIM.

**Contexto de negocio:** P&P Ingeniería y Proyectos SAS — Colombia.

---

## Módulos principales

| Módulo | Pestaña | Descripción |
|--------|---------|-------------|
| **Identificación de Eventos** | `review` / `discovery` | Carga documentos contractuales y la IA identifica eventos de reclamación. Permite comparar la lista del cliente vs. la detectada por IA (AACE 120R-21 / 130R-23). |
| **Análisis de Retraso** | `delay` | Análisis CPM, diagrama de Gantt, delay impacto con método GPM. Soporta schedules de Primavera P6 y MS Project en PDF. |
| **Redacción Académica** | `academic` | Generación de documentos académicos (artículos científicos, tesinas, marcos teóricos) con RAG, auditorías de jurado/citación/riesgo y exportación PDF/DOCX. |
| **Defensa / Réplica** | `rebuttal` / `shielding` | Análisis de réplicas y construcción de escudos defensivos para reclamaciones contractuales. |
| **Base de Conocimiento** | `knowledge` | Indexa documentos en IndexedDB para alimentar el RAG de todos los módulos. |
| **Monitor de Correo** | `email` | Conecta Gmail vía OAuth para monitorear correos de proyecto y responder con IA. |
| **BIM a Cronograma** | `bim` | Extrae cantidades de un modelo BIM (IFC) y genera un cronograma con duraciones basadas en rendimientos. |
| **Pérdida de Productividad** | `productivity` | Calcula impacto de factores de productividad (curvas de aprendizaje, clima, interferencias). |
| **Chat RAG** | `rag` | Chat conversacional sobre los documentos indexados en la base de conocimiento. |
| **Uso de API** | `usage` | Dashboard de tokens y costos de Gemini consumidos en la sesión. |

---

## Arquitectura

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser (React 19 + TypeScript + Tailwind CSS)                  │
│  ├── components/     UI de cada módulo                           │
│  ├── hooks/          Lógica de negocio (React hooks)             │
│  ├── services/       Llamadas a Firebase, RAG, Gemini            │
│  └── lib/            Constantes académicas, monitoreo de uso     │
└────────────────────────┬────────────────────────────────────────┘
                         │ HTTP / WebSocket
┌────────────────────────▼────────────────────────────────────────┐
│  Express.js (Node 20) — server.ts                                │
│  ├── /api/gemini/*   Proxy a Gemini API (con rate limiting)      │
│  ├── /api/drive/*    Proxy a Google Drive API                    │
│  ├── /api/gmail/*    Proxy a Gmail API                           │
│  └── /auth/google/*  Flujo OAuth 2.0                             │
└──────────┬──────────────────────┬───────────────────────────────┘
           │                      │
    ┌──────▼──────┐        ┌──────▼──────┐
    │  Gemini AI   │        │  Firebase    │
    │  (Google)    │        │  Auth +      │
    │              │        │  Firestore   │
    └─────────────┘        └─────────────┘
```

**Persistencia en cliente:**
- `IndexedDB` — base de conocimiento RAG (embeddings de documentos locales)
- `Firestore` — documentos generados, biblioteca de referencias, historial de análisis

---

## Requisitos previos

- **Node.js** ≥ 20 LTS
- **npm** ≥ 10
- Cuenta de **Google Cloud** con los siguientes servicios habilitados:
  - Gemini API (AI Studio o Vertex AI)
  - Google Drive API
  - Gmail API
  - Firebase (Authentication + Firestore)
- Credenciales OAuth 2.0 de tipo "Aplicación web"

---

## Instalación y ejecución local

```bash
# 1. Clonar el repositorio
git clone https://github.com/TU_USUARIO/Pypingenieria.git
cd Pypingenieria

# 2. Instalar dependencias
npm install

# 3. Configurar variables de entorno
cp .env.example .env.local
# Edita .env.local con tus claves (ver sección Variables de entorno)

# 4. Iniciar el servidor de desarrollo
npm run dev
```

La aplicación estará disponible en `http://localhost:3000`.

> **Nota:** En desarrollo, Vite actúa como middleware del servidor Express. No necesitas ejecutar `vite` por separado.

---

## Despliegue en producción

### Opción A — Google AI Studio (recomendado)

1. Exporta el proyecto a GitHub desde AI Studio.
2. En la configuración de la app (⚙️), agrega los secretos del entorno (ver tabla abajo).
3. AI Studio construye y despliega automáticamente en Cloud Run.

### Opción B — Cualquier servidor Node.js (VPS, Railway, Render, etc.)

```bash
# Construir
npm run build

# Iniciar en producción
NODE_ENV=production npm start
```

Asegúrate de que el proceso tenga las variables de entorno configuradas y que el puerto `PORT` esté expuesto públicamente.

### Opción C — Docker

```dockerfile
FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN npm run build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "dist/server.js"]
```

```bash
docker build -t pypingenieria .
docker run -p 3000:3000 --env-file .env.local pypingenieria
```

---

## Variables de entorno

Copia `.env.example` a `.env.local` (desarrollo) o configúralas como secretos en tu plataforma de hosting.

| Variable | Obligatoria | Descripción |
|----------|-------------|-------------|
| `GEMINI_API_KEY` | Sí | API Key de Google Gemini (AI Studio). |
| `GOOGLE_CLIENT_ID` | Para Drive/Gmail | Client ID de OAuth 2.0 de Google Cloud Console. |
| `GOOGLE_CLIENT_SECRET` | Para Drive/Gmail | Client Secret del mismo OAuth. |
| `SESSION_SECRET` | Sí en producción | Cadena aleatoria de al menos 64 caracteres. **Si no se configura en producción, el servidor falla al arrancar**. |
| `APP_URL` | Sí en producción | URL pública de la app (ej. `https://mi-app.run.app`). Usada como redirect URI en OAuth. |
| `SHARED_APP_URL` | No | URL alternativa para app compartida de AI Studio. |
| `PORT` | No | Puerto del servidor (default: `3000`). |

**Generar SESSION_SECRET:**
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

---

## Configuración de Firebase

1. Crea un proyecto en [Firebase Console](https://console.firebase.google.com).
2. Activa **Authentication** → Proveedor: Google.
3. Activa **Firestore Database** en modo de producción.
4. Ve a Configuración del proyecto → "Tus apps" → Web → copia la configuración.
5. Reemplaza el contenido de `firebase-applet-config.json` con tu configuración.
6. Despliega las reglas de seguridad:
   ```bash
   firebase deploy --only firestore:rules
   ```

> El archivo `firebase-applet-config.json` contiene las claves públicas del cliente Firebase. Aunque son visibles en el código, la seguridad real la proveen las **Firestore Rules** (ya configuradas en `firestore.rules`).

---

## Configuración de Google OAuth

Para habilitar la integración con **Google Drive** y **Gmail**:

1. Ve a [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
2. Crea credenciales → OAuth 2.0 → Tipo: "Aplicación web".
3. En **URIs de redirección autorizados**, agrega:
   - `http://localhost:3000/auth/google/callback` (desarrollo)
   - `https://TU_APP_URL/auth/google/callback` (producción)
4. Habilita las APIs:
   - [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com)
   - [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com)
5. Copia `Client ID` y `Client Secret` a tus variables de entorno.

---

## Estructura del proyecto

```
Pypingenieria/
├── src/
│   ├── components/           # Componentes React (un archivo por módulo)
│   │   ├── AcademicWriter.tsx        # Redacción académica con RAG
│   │   ├── ClientEventsInput.tsx     # Ingesta de eventos del cliente
│   │   ├── Dashboard.tsx             # Visualización de reclamaciones
│   │   ├── DelayAnalysis.tsx         # CPM, Gantt, análisis de retrasos
│   │   ├── ProductivityLoss.tsx      # Cálculo de pérdida de productividad
│   │   ├── BIMToSchedule.tsx         # Conversión BIM → cronograma
│   │   ├── EmailMonitor.tsx          # Monitor de correo Gmail
│   │   ├── RagChat.tsx               # Chat sobre base de conocimiento
│   │   └── UsageDashboard.tsx        # Consumo de API Gemini
│   ├── hooks/                # Lógica de negocio (custom hooks)
│   │   ├── useDocumentGenerator.ts   # Orquestación de generación de documentos
│   │   ├── useAcademicAudit.ts       # Auditorías jurado/citación/riesgo
│   │   └── useExport.ts              # Exportación PDF / DOCX
│   ├── services/             # Integraciones externas
│   │   ├── gemini.ts                 # Llamadas al modelo Gemini
│   │   ├── rag.ts                    # RAG con embeddings + IndexedDB
│   │   └── firebase.ts (service)    # CRUD Firestore
│   ├── lib/
│   │   ├── academic-constants.ts     # Reglas de redacción, estilos, tipos de doc
│   │   └── gemini-monitor.ts         # Wrapper Gemini con tracking de uso
│   ├── utils/
│   │   ├── cpm.ts                    # Motor de Ruta Crítica (CPM)
│   │   └── docx.ts                   # Parser de comentarios DOCX
│   ├── types.ts              # Interfaces TypeScript globales
│   ├── firebase.ts           # Inicialización Firebase + manejo de errores
│   └── App.tsx               # Router de pestañas principal
├── server.ts                 # Servidor Express (OAuth proxy + Gemini proxy)
├── firebase-applet-config.json  # Configuración cliente Firebase
├── firestore.rules           # Reglas de seguridad Firestore
├── .env.example              # Plantilla de variables de entorno
├── vite.config.ts            # Configuración Vite
├── tsconfig.json             # Configuración TypeScript
└── package.json              # Dependencias y scripts
```

---

## Guía de uso

### Módulo: Identificación de Eventos

1. Ve a la pestaña **Revisión** o **Descubrimiento**.
2. Sube el documento contractual principal (PDF, DOCX).
3. Opcionalmente, abre "Eventos Identificados por el Cliente" y sube o escribe la lista de eventos que ya tienes.
4. Haz clic en **Analizar** — la IA extrae eventos, los puntúa (AACE 120R) y compara con tu lista.
5. Exporta el resultado como PDF o imagen.

### Módulo: Redacción Académica

1. Ve a la pestaña **Académica**.
2. Inicia sesión con Google (necesario para guardar documentos).
3. Sube los PDFs de referencia (papers, normas, informes) a la **Base de Conocimiento**.
4. Configura el documento: tipo, nivel académico, número de páginas, autor.
5. Escribe el tema y haz clic en **Generar Estructura** para previsualizar el blueprint.
6. Haz clic en **Generar Documento** — la IA redacta sección por sección.
7. Usa las auditorías (**Jurado**, **Citas**, **Riesgo**) para validar la calidad.
8. Exporta en PDF o DOCX.

---

## Roadmap

- [ ] Tests unitarios con Vitest (cobertura crítica en `cpm.ts` y `rag.ts`)
- [ ] Migración de `firebase-applet-config.json` a variables de entorno
- [ ] Soporte multi-idioma (EN/ES)
- [ ] Modo offline con Service Worker
- [ ] Persistencia de sesión OAuth en Firestore (tokens encriptados)
- [ ] Dockerfile oficial + docker-compose de desarrollo
- [ ] CI/CD con GitHub Actions (build + type-check + lint)

---

<div align="center">
  <sub>Desarrollado por P&P Ingeniería y Proyectos SAS — Colombia</sub>
</div>
