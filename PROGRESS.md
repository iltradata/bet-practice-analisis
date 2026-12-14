# PROGRESS — Bet Practice + Escáner (integración API-Football + gestión de accesos)

Última actualización: 2026-12-13 (America/Bogota)

## Estado por fase

| Fase | Estado |
| --- | --- |
| Respaldos | ✅ `backup/pre-h2h10-1b051aa` (escaner), `backup/pre-api-integration-aba5349` (bet-practice) — locales |
| H2H de 10 (Escáner) | ✅ El código ya usaba 10 H2H finalizados con HT válido; se añadieron 2 pruebas y se corrigió AGENTS.md (decía 8) y README |
| Backend aditivo | ✅ `/api/v1/betpractice/capabilities`, `/api/v1/betpractice/odds` (APIQuotaManager, caché 15 min, 30 req/min por cliente); CORS para `https://iltradata.github.io` |
| Bet Practice modo real | ✅ `src/realApi.ts`, `src/components/RealDataView.tsx`; selector Demo/Reales en barra y Perfil |
| Pruebas | ✅ Backend 153 OK · Bet Practice 29 OK (vitest) + build · Escáner frontend build OK |
| Railway | ✅ Auto-deploy desde `main` de `iltradata/escaner` (servicio `industrious-expression`, root `/backend`) |
| GitHub Pages | ✅ Workflow `pages.yml` exitoso (commit 937862c); verificado en https://iltradata.github.io/bet-practice-analisis/ con datos reales |
| Accesos (misión final) | ✅ Backend: solicitud por correo con código de un solo uso, estado PENDIENTE, aprobación independiente por plataforma, suspender/reactivar/revocar, historial, export y respaldo; base `access_control.sqlite3` independiente; cookies HttpOnly/Secure/SameSite=None/Partitioned; CSRF por Origin; límites por cliente en todos los endpoints del proveedor |
| Frontends con acceso | ✅ Pantalla de solicitud/espera/bloqueo y sección **Gestión de accesos** (solo propietario) en Escáner y Bet Practice; Bet Practice usa `/api/v1/betpractice/*` con `credentials: 'include'` |
| Respaldo JSON | ✅ Incluye favoritos reales y modo Demo/Reales; compatible con respaldos previos; validación completa antes de escribir |
| Pruebas misión final | ✅ Backend unittest completo (incluye 17 de accesos) · Bet Practice 32 vitest + build · Escáner build · flujo local en navegador (solicitud → código → pendiente → aprobación solo BP → acceso → revocación → bloqueo 401; presets en modo real; export/import válido y corrupto; persistencia; móvil) |
| Correo Gmail y avisos | ✅ Proveedor `smtp` (Gmail, STARTTLS) y `gmail_api` (HTTPS); Resend eliminado; aviso al propietario por cada solicitud verificada y al solicitante al aprobar/rechazar; resultado en el historial; backend 196 pruebas OK con correo simulado |
| Verificación producción | ✅ H2H: `head_to_head` requested_size 10, sample 10; `/api/v1/quota` y `/api/v1/admin/quota` → 401; odds con parámetro inválido → 422; Escáner frontend carga 829 partidos |

## Cómo continuar

- Backend: `cd backend; .\.venv\Scripts\python.exe -m unittest discover -v`
- Bet Practice: `npm test; npm run build; npx vite preview --port 4173` (4173 está permitido por CORS).
- Verificar despliegue: `GET https://industrious-expression-production-a0ae54aa.up.railway.app/api/v1/betpractice/capabilities` (sin consumo de cuota).
- No consumir cuota en pruebas: usar `httpx.MockTransport` (backend) y `vi.stubGlobal('fetch')` (frontend).

## Pendientes conocidos

- Mercados distintos de Más de 0,5 HT se muestran como no disponibles (el backend no calcula muestra real para ellos).
- En vivo real no tiene xG/tiros: solo estado, minuto y marcador.
- Envío de correos (Gmail del propietario, sin Resend ni dominio): configurar en Railway `ACCESS_EMAIL_PROVIDER=smtp`, `ACCESS_EMAIL_FROM`, `ACCESS_ADMIN_EMAIL`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_SECURITY=starttls`, `SMTP_USERNAME`, `SMTP_PASSWORD` (contraseña de aplicación). Railway Hobby bloquea SMTP saliente: si falla, usar `ACCESS_EMAIL_PROVIDER=gmail_api` con `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`. Sin configuración la solicitud responde 503 y la pantalla lo indica (detalle en README del Escáner).
- Safari / bloqueo total de cookies de terceros: la sesión puede no persistir; solución definitiva: dominio propio común.
- El ingreso del propietario en producción usa la credencial privada existente (`ILTRA_DATA_ADMIN_TOKEN`); no se probó en producción porque no se leyó el secreto.
