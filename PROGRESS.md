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

## Reconstrucción Studio (misión actual, 2026-12-13)

| Bloque | Estado |
| --- | --- |
| Inspección y mapa de funciones | ✅ Referencia revisada como invitado (escritorio y móvil); solo estructura funcional, sin copiar código, estilos ni recursos |
| Bypass local | ✅ `ACCESS_DEV_BYPASS=1` solo con conexión directa a localhost y sin cabeceras de proxy; desactivado por defecto; pruebas: off → 401, proxy/host remoto → 401, local → 200 |
| Backend histórico | ✅ `/api/v1/betpractice/league-history` y `/leagues` con APIQuotaManager, sesión, límite por cliente, caché LRU y coalescencia; agenda con `league_id`, `league_season`, `halftime` (aditivo) |
| Diseño y navegación | ✅ Barra superior con iconos, azul marino y acento turquesa propios, cajón móvil, tira de países, error boundary por página |
| Dashboard / Prepartido | ✅ Datos reales; ~36 mercados como columnas; probabilidad, cuota real, mejor cuota y valor; filtros estadísticos; presets; paginación |
| Explorador | ✅ Partido (mercados, forma, H2H 10 con muestra parcial marcada, rachas, distribución, evolución, estadísticas, cuotas) y liga |
| Cuota Real | ✅ Perfiles CRUD/duplicar/activar y vista previa real |
| En vivo | ✅ Listado real, filtros, auto-actualización 60 s con tope 15 min |
| Backtesting | ✅ Constructor y sistemas CRUD; verificado con Serie A 2025 (380 partidos reales, 316 selecciones, cifras coherentes) |
| Perfiles / preferencias / respaldo | ✅ Respaldo `bet-practice-studio-backup-v1` validado (acepta el formato anterior) |
| Pruebas | ✅ Backend 204 OK · Bet Practice 48 vitest + build · Escáner frontend build OK · validación en navegador local 1366×800 y 375×812 |

Correcciones tras la validación visual: desbordamiento horizontal de la grilla, hamburguesa visible en escritorio, capa del menú móvil, panel de filtros sin cierre, cola de peticiones que superaba 5/s (ahora espaciada ≤4/s con reintento corto), H2H vacío con perfil de temporada actual.

Limitaciones del proveedor: sin cuotas históricas (backtesting con cuota fija declarada), sin córners/tarjetas/xG/eventos por minuto, En vivo solo estado/minuto/marcador, partidos sin cuotas publicadas o sin HT.

## Acceso personal y pulido visual (2026-12-13)

| Bloque | Estado |
| --- | --- |
| Modo personal | ✅ Predeterminado; solicitudes/verificación → 403; sesiones de usuarios previas no aceptadas (datos conservados); `ACCESS_PUBLIC_REQUESTS=1` lo revierte |
| Sesión de propietario | ✅ 30 días, HttpOnly/Secure/Partitioned, hash en `owner_sessions` (migración aditiva v2); sobrevive a reinicios (verificado en local); no abre endpoints administrativos |
| Interfaz | ✅ Ambas apps muestran solo «Ingreso del propietario»; tema del Studio en BET PRACTICE |
| Pulido visual | ✅ Encabezados de mercado rellenos, código de liga + bandera, tira compacta, totales del día, interruptor modo liga/partido, selector de ligas por país, Mis partidos rehecho, estados aplazado/cancelado |
| Verificación | ✅ Backend 224 · BET PRACTICE 48 + build · Escáner build · flujo local: ingreso, reinicio, registro, liquidación, favoritos, presets |

## Reconstrucción según la referencia Tano (2026-12-14)

| Bloque | Estado |
| --- | --- |
| Shell | ✅ Barra superior oscura con pastillas (Pre partido, En vivo, Favoritos, Mis partidos, Explorador, Backtesting, Panel, Perfil), perfil activo, insignia de datos reales, Ajustes; Pre partido es la página inicial |
| Pre partido | ✅ Barra de día, chips de estado y países, ayuda, panel lateral completo, tabla de tarjetas con cuota real/casa/valor, estadísticas, rachas y criterios, ventanas Partidos/Muestra/Añadir filtros, presets, orden, carga de cuotas y «Analizar como el Escáner» |
| Perfil | ✅ Perfiles de usuario y subperfiles, criterios, favoritos |
| En vivo / Favoritos | ✅ Rehechos con datos reales (xG/tiros/corners en vivo no disponibles) |
| Verificación | ✅ 48 pruebas + tsc + build; prueba local con datos reales (128 partidos, cuotas reales, Escáner, filtros) a 1366×800 y 375×812 |
| No replicado | Favoritos VIP (segunda lista), estadísticas de corners/tiros/tarjetas, umbrales de xG/tiros en vivo, vista móvil de la referencia (no se pudo observar) |

## Escáner integrado y motor de rachas (2026-12-14)

| Bloque | Estado |
| --- | --- |
| Causa de diferencias de rachas | (1) el visitante se orientaba desde el rival en rachas de resultado/valla; (2) el índice mezclaba todas las ligas cargadas (liga + copa); (3) «racha actual» del Panel se cortaba con un HT ausente. Corregido; Espanyol–Celta (La Liga, 14/12/26) coincide con la referencia: 1 (máx 10) / 3 (máx 9), 0 (máx 6) / 0 (máx 5), solo liga 49 %, cuota real 1,63 (104) |
| Escáner | 53 % (motor original; 55/40/33/55/50/67/70). La referencia muestra 56 % con su propio cálculo; no se ajustó |
| Pruebas | Backend 227 · BET PRACTICE 63 + tsc + build · Escáner build |

## Tabla Más de 0,5 HT, cuatro casas y buscador en español (2026-12-14)

| Bloque | Estado |
| --- | --- |
| Tabla principal | 7 columnas fijas: Partido · Más de 0,5 HT · Goles tot. · Goles 1T · HT Over 0,5 · HT Under 0,5 · Criterios (con Escáner, Solo competición, Partidos, Muestra). Sin mercados FT ni 1X2 |
| Cuotas | Solo Betano, Rushbet, BetPlay y 1xBet (`src/studio/bookmakers.ts`), por nombre exacto del proveedor; mercado exacto «Goals Over/Under First Half» (id 6) + «Over 0.5». Mejor cuota = precio más alto de las cuatro. Valor = (casa / justa − 1) × 100 |
| Disponibilidad real (14/12/26, Espanyol–Celta y Eldense–Andorra) | Betano (id 32) y 1xBet (id 11) sí; Rushbet y BetPlay no aparecen en la respuesta de API-Football → «NO DISPONIBLE» |
| Buscador | `src/studio/competitions.ts`: catálogo por league.id (nombre en español solo si id y nombre del proveedor coinciden), países en español, alias y gentilicios, sin acentos ni mayúsculas |
| Tarjetas del Escáner | Racha máxima con gol 1T añadida (campo `goal_record` del backend, misma muestra que el récord sin gol) |
| Pruebas | Backend 228 · BET PRACTICE 77 + tsc + build · Escáner build |

## Cómo continuar## Cómo continuar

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

## Análisis general por jornada — botón ANALIZAR (2026-12-14)

- Botón único **ANALIZAR** en la barra de fecha de Pre partido: procesa todos los partidos jugables de la fecha elegida (no favoritos, no una liga, no solo hoy). Habilitado siempre que haya partidos; mientras corre muestra `■ x/N` y permite cancelar. Se eliminaron «Analizar como el Escáner» y «Cargar cuotas de la casa» (la causa del botón bloqueado era que solo se calculaban los 40 visibles o las ligas elegidas).
- `src/studio/dayAnalysis.ts`: plan deduplicado (históricos por competición y temporada, un Escáner por partido, cuotas solo de partidos no iniciados; excluye CANC/ABD/AWD/WO); tres carriles en paralelo con espaciado acorde a los límites por cliente del backend (históricos 90/min, análisis 15/min con 2 en curso, cuotas 30/min); lo ya guardado no espera turno; reintentos solo ante límites cortos o conexión; detención ante sesión no autorizada o límite largo del proveedor; cancelación al cambiar de fecha.
- Dos porcentajes independientes por fila: **Escáner** (motor original del backend, sin recalcular) y **Solo competición** (id exacto; liga = temporada actual + anterior; copa = actual + 4 anteriores). Las columnas de cuota real, goles y rachas siguen el perfil del usuario.
- Persistencia: Escáner 24 h y cuotas 15 min en IndexedDB; al volver a la fecha se restauran ambos porcentajes y la cuota justa sin consultas al proveedor (solo la lista de partidos).
- Panel de estado: encontrados, procesados, pendientes, parciales, sin datos, errores reales y progreso «ANALIZANDO JORNADA x / N PARTIDOS»; resumen final.
- «pocos datos (local/visitante)» en lugar de «sin aciertos» cuando la muestra no alcanza el mínimo del perfil.
- Verificación real 15/12/2026 (backend local, bases temporales): 149 partidos en 55 competiciones (148 NS + 1 CANC de Liga Alef, que no se analiza → 148, igual que la referencia). 148/148 procesados; Escáner con % en 148 (121 con muestra parcial); solo competición en 148; cuotas de las 4 casas en 68 (Betano 54, 1xBet 14; 80 sin cuotas: Rushbet y BetPlay no llegan del proveedor). Consumo ≈ 1.454 solicitudes del gestor de cuota para la jornada completa.
- Pruebas: `dayAnalysis.test.ts` (plan, copas, cuotas solo NS, reintento, límite largo, error por partido, cancelación, caché); 86 pruebas vitest, tsc y build correctos. Backend sin cambios.

## Rediseño final: 1 GOL PRIMER TIEMPO, presets y TENDENCIAS (2026-12-15)

- Navegación: 1 GOL PRIMER TIEMPO · TENDENCIAS · Favoritos · Favoritos VIP · Backtesting · Perfil · Ajustes. En vivo, Mis partidos, Explorador y Panel fuera de la navegación, con rutas y datos intactos (apuestas, favoritos, registros).
- Favoritos VIP: marca ♛ en cada partido (`pick.vip`), misma base de favoritos; quitar la marca no borra el favorito; el refresco de resultados trabaja siempre sobre la base completa.
- Tema negro (#050505 / paneles #0d0d0d, texto blanco, secundario gris claro); tamaños de letra de las hojas ×0,94 (base 14 → 13 px).
- `src/studio/filters.ts`: catálogo único (Mercado: cuota real, casa, valor %; Goles totales y Goles 1T: AVG, local, visitante, n; HT Over/Under 0,5: racha local, visitante, cualquiera, «llega a su racha máxima» sin filtro/local/visitante/cualquiera; Criterios: todos activos, promedio %, mínimo %). Sin «Varios» (PPG y muestra eran redundantes; el PPG interno se conserva).
- Presets predeterminados SNIPER (todo el catálogo activo, rangos vacíos) y 7 CRITERIOS (perfil de siete criterios equiponderados, solo controles de criterios, sin límites). Se agregan si faltan y nunca sobrescriben lo guardado. Gestión: cargar, guardar cambios (mismo id), guardar como nuevo, crear vacío, renombrar y eliminar (personalizados), duplicar; último preset recordado; también en Perfil → Presets.
- AVG combinado de estadísticas = suma de todos los registros válidos de ambos equipos / total de observaciones (antes media de las dos medias). HT faltante excluido, nunca 0-0.
- Orden: Por hora · Cuota de la casa (mayor primero) · Cuota real (mayor primero) · Criterios promedio (mayor primero); sin dato al final; empates por horario.
- TENDENCIAS: General = universo del Escáner (indicador «últimos 20» de cada lado, reutilizado de la caché, sin amistosos) → últimos 10; Misma competición = índice de la competición exacta (liga actual+anterior, copa actual+4). Indicadores: goles totales/a favor/en contra/1T, Over 0,5 HT, Over 1,5 y 2,5 FT, ambos marcan, sin gol HT y forma G/E/P con aciertos/n. Remates, córners y tarjetas: NO DISPONIBLE (el backend no consulta estadísticas por partido; no se inventan).
- Corregido: bucle de renderizado («Maximum update depth exceeded») introducido al restaurar Escáner/cuotas guardados: ahora el estado solo cambia si hay datos nuevos (`mergeMap`).
- Pruebas: `filters.test.ts` (presets, persistencia JSON, cada filtro, orden, AVG combinado, rachas HT, Tendencias, mergeMap); 101 pruebas vitest, tsc y build correctos. Verificación local 15/12/2026: SNIPER con rango guardado sobrevive a la recarga, 7 CRITERIOS no lo altera, órdenes descendentes, Tendencias 10/10 en ambos universos, móvil sin desborde, consola sin errores. Consumo de esa verificación: 60 solicitudes (históricos y agenda). Escáner y backend sin cambios.

## Presets que filtran de verdad, barra limpia, Por jugar por hora y contador de API (2026-12-15)

- **Causa del fallo de filtros:** el motor solo podía evaluar las filas «calculadas» (ligas elegidas o los 40 primeros visibles); el resto quedaba sin datos y se excluía o el conteo no correspondía a la fecha. Además los criterios del preset usaban el % «solo competición», no el % ESCÁNER que muestra la tabla, y no había separación entre guardar y aplicar.
- **Corrección:** estado `applied`; Aplicar calcula todos los partidos de la fecha y evalúa cada uno con `passes` (AND, inclusivo, vacío = sin límite, sin dato = no cumple, filtro inactivo no interviene); banner «N de M cumplen» con pendientes/sin Escáner; «Quitar filtros». Nuevos filtros `e:avg`/`e:min` (Escáner general). `parseNum` acepta coma/punto y nunca da 0/NaN por vacío.
- **Barra:** fuera En juego, Terminados, ★ Favoritos y Favoritos VIP (nav y botón ♛). Datos conservados.
- **Por jugar:** `isUpcoming(status, kickoff, now)` = NS/TBD y hora de inicio futura.
- **Contador:** backend `GET /api/v1/betpractice/usage` (sesión Bet Practice + 20/min por cliente) → `{used, limit, remaining, source, period, reset_timezone, provider_updated_at}` desde `APIQuotaManager.admin_snapshot()` sin modificarlo; frontend `usage.ts` + insignia.
- **Pruebas:** `filters.apply.test.ts` (casos 1-10, Por jugar, contador) → 120 frontend; backend `test_betpractice_usage.py` → 233.
