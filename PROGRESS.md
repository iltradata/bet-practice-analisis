# PROGRESS — Bet Practice + Escáner (integración API-Football)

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
| GitHub Pages | ⏳ Se publica con el push a `main` (workflow `pages.yml`) |

## Cómo continuar

- Backend: `cd backend; .\.venv\Scripts\python.exe -m unittest discover -v`
- Bet Practice: `npm test; npm run build; npx vite preview --port 4173` (4173 está permitido por CORS).
- Verificar despliegue: `GET https://industrious-expression-production-a0ae54aa.up.railway.app/api/v1/betpractice/capabilities` (sin consumo de cuota).
- No consumir cuota en pruebas: usar `httpx.MockTransport` (backend) y `vi.stubGlobal('fetch')` (frontend).

## Pendientes conocidos

- Mercados distintos de Más de 0,5 HT se muestran como no disponibles (el backend no calcula muestra real para ellos).
- En vivo real no tiene xG/tiros: solo estado, minuto y marcador.
- El respaldo JSON no incluye todavía los favoritos reales ni el modo seleccionado (se guardan en IndexedDB).
