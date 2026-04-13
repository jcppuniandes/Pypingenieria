# Guía de Migración - P&P Ingeniería y Proyectos SAS

Para migrar este proyecto a otra cuenta de AI Studio, sigue estos pasos:

## 1. Exportar el Código
- Usa la opción **"Export to GitHub"** en el menú Settings para vincularlo a tu repositorio.
- O descarga el proyecto como **ZIP** y súbelo a la nueva cuenta.

## 2. Configuración de Secretos (Environment Variables)
En la nueva cuenta, ve a **Settings -> Secrets** y añade:

| Variable | Descripción |
|----------|-------------|
| `GEMINI_API_KEY` | Tu llave de API de Google AI Studio. |
| `GOOGLE_CLIENT_ID` | ID de cliente OAuth de Google Cloud Console. |
| `GOOGLE_CLIENT_SECRET` | Secreto de cliente OAuth de Google Cloud Console. |
| `APP_URL` | La URL de la **nueva** aplicación (ej. `https://ais-dev-...run.app`). |

## 3. Actualizar Google Cloud Console
Debes añadir la nueva URL de redireccionamiento en tu proyecto de Google Cloud:
1. Ve a [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
2. Edita tu ID de cliente OAuth.
3. Añade la nueva URL en **"Authorized redirect URIs"**:
   `https://<NUEVA_APP_URL>/auth/google/callback`

## 4. Verificación
Una vez migrado, haz clic en **"CONECTAR GOOGLE DRIVE"** en la nueva app para validar que el flujo OAuth funciona correctamente.
