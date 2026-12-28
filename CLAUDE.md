# Instrucciones del proyecto

## Publicación (orden permanente del dueño del proyecto, 23-12-2026)

Cada vez que se hagan cambios:

1. Probar (`npm run typecheck`, `npx vitest run` y las pruebas e2e que correspondan).
2. Hacer commit en la rama `claude/trabajo-diario`, subirla y abrir el PR a `main`.
3. **Unir el PR a `main` sin volver a preguntar.** Vercel publica `main` en producción (https://sistema-halcones.vercel.app; también responde en https://proyecto-halcones.vercel.app).
4. Confirmar que el despliegue de Vercel quedó en `READY`.

## Datos

- Nunca subir secretos ni claves; `.env` en `.gitignore` y `.env.example` sin valores.
- La Planilla central de Google Sheets (datos reales) solo se lee; NOMBRE, RUN y TELÉFONO del vecino nunca entran a la plataforma.
