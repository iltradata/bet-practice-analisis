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
- Preset predeterminado 7 CRITERIOS (perfil de siete criterios equiponderados, solo controles de criterios, sin límites). Se agregan si faltan y nunca sobrescriben lo guardado. Gestión: cargar, guardar cambios (mismo id), guardar como nuevo, crear vacío, renombrar y eliminar (personalizados), duplicar; último preset recordado; también en Perfil → Presets.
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

## Auditoría de filtros vs referencia (12/12/2026)

- **Diferencias de motor corregidas:** AVG Ambos pasa a (AVG L + AVG V)/2 (antes muestra combinada: Dresden 3,18/1,53 → ahora 3,27/1,50 como la referencia); el filtro compara el valor mostrado (1,4955 se muestra 1,50 y cumple ≥ 1,5, como en la referencia); nuevo filtro «Muestra de la cuota real (n)».
- **Interfaz:** Backtesting fuera de la navegación (ruta y datos conservados); panel «Casa de apuestas» reemplazado por selector compacto sobre la tabla.
- **Pruebas:** `filters.audit.test.ts` (10) → 130 frontend.

## Refinamiento visual de 1 GOL PRIMER TIEMPO (2026-12-15)

- «Cuota real» → **«Cuota justa»** en toda la interfaz (nombres internos, rutas y contratos sin cambios). Celda: `CJ 1.19 · 84% · n 62` = cuota justa, **Prob. estimada** (= 1 / cuota justa, sin redondeo interno; ayuda: «probabilidad histórica estimada a partir de la muestra; no garantiza el resultado») y **Muestra (n)** del mismo cálculo. Filtro «Muestra de la cuota justa (n)».
- Recuadro **MISMA COMP.** con nombre corto de catálogo (`competitionShort`: por id oficial verificado o nombre exacto del proveedor; sin entrada → nombre completo, nunca recortado por palabras); al pasar el cursor, nombre oficial e ID; al hacer clic, competición, ID, temporadas, partidos únicos, aciertos, % y los siete tramos. Cálculo de Solo competición sin cambios.
- Franja superior: selector compacto (Mejor cuota / Betano / Rushbet / BetPlay / 1xBet), «Solo con cuota» y «MÁS DE 0,5 HT · CASAS: BETANO, RUSHBET, BETPLAY Y 1XBET». Explicación metodológica solo en «¿Qué partidos usa?». Panel lateral «Mercado» retirado (motor multi-mercado intacto). Nav: TENDENCIAS DE LOS EQUIPOS.
- **Futuro Más de 2,5 goles (no implementado):** se agregará como pestaña propia con su `MarketDef` (FT, no HT), su propia cuota justa/prob./muestra, filtros (`m:over25:*`) y presets separados; el motor (`estimate`, `MarketDef`, `bookmakers`) ya es por mercado y no comparte fórmulas HT con FT.
- Pruebas: 132 (nuevas `presentation.test.ts`; etiquetas del Escáner actualizadas a «MISMA COMP. · …»).

## Identidad visual negro/naranja y ajustes funcionales (2026-12-14)

- Referencia estética inspeccionada en solo lectura: **alphametri.co** (sesión del propietario; sin ejecutar Estudios ni consumir tokens). Observado: fondo #0A0A0A, naranja activo #E06A00 / destacados #FE921F, tinte de fila naranja al 10 %, bordes blancos al 5–10 %, esquinas 0–4 px, botones de 30 px, sans para texto y monoespaciada para cifras. Implementación propia: Inter + JetBrains Mono (Google Fonts), números tabulares, paleta #050505 / #0C0C0C / #111111 / #292929 / texto #D6D6D6 / secundario #929292 / naranja #F59E0B y #D97706.
- **Colores estadísticos protegidos sin cambios**: `.bp-stat b.rk1–rk4`, `.bp-ppg`, rachas, % ESCÁNER / MISMA COMP. y `--good/--warn/--bad`. El recuadro ESCÁNER conserva su azul de origen.
- Navegación: 1 GOL PRIMER TIEMPO · TENDENCIAS DE LOS EQUIPOS · FAVORITOS · AJUSTES · PERFIL (Ajustes pasa a la barra; rutas retiradas siguen abriendo por enlace, sin borrar datos).
- Celda Más de 0,5 HT: «Cuota justa 1.19» / «Prob. estimada 84% (62)» / mejor cuota con el nombre de la casa y el valor %. Sin la letra n en las muestras (también en filtros y Tendencias).
- Franja superior eliminada (selector de casa, «Solo con cuota», texto de mercado): la mejor cuota entre Betano, Rushbet, BetPlay y 1xBet es automática. Los presets antiguos conservan sus campos `book`/`hideNoOdds`, que ya no tienen efecto.
- Tendencias: remates, córners y tarjetas siguen como NO DISPONIBLE (el backend no consulta estadísticas por partido; no se inventan).
- Pruebas: 134; verificación visual en 1366×800 y 375×812.

## Paleta naranja intensa, tres presets y RACHA SIN GOL HT 2+ (2026-12-14)

- Paleta: naranja #FF6A00 (hover #E85D04, texto blanco sobre naranja); sin ámbar/dorado decorativo (estrellas, avisos, chip de mercado, MISMA COMP.). Marca sin balón: «BET PRACTICE» gris claro + «ANÁLISIS» naranja. Colores estadísticos sin cambios.
- Celda: «Sin cuota disponible» cuando ninguna de las cuatro casas publica Más de 0,5 HT.
- Presets: el selector muestra **7 CRITERIOS**, **PARÁMETROS SNIPER** y **RACHA SIN GOL HT 2+** (después, los personales). El antiguo «SNIPER · predeterminado» queda guardado como respaldo y oculto. Migración: un PARAMETROS SNIPER propio se marca con `role: 'sniper-params'` y solo se normaliza el nombre (valores intactos); si no existe, se crea con los valores guardados del SNIPER retirado. Los iniciales se pueden renombrar, no eliminar. Duplicar / Guardar como nuevo crean personales.
- **RACHA SIN GOL HT 2+**: activa solo HT Under 0,5 «Cualquiera de los dos» ≥ 2, «Llega a su racha máxima» = Cualquiera y el nuevo filtro **Muestra HT válida por equipo** ≥ 30; universo de rachas = misma competición.
  - Universo «Misma competición» (`streakInCompetition`): índice de la competición exacta (league.id), liga = temporada actual + anterior, copa = actual + 4; solo FT/AET/PEN anteriores al partido; HT ausente no cuenta ni corta; 0-0 HT cuenta para Under.
  - «Cualquiera» + racha máxima «Cualquiera»: el MISMO equipo debe cumplir la racha actual y estar en su máximo.
  - La muestra de 30 es por equipo (no la suma); la columna HT Under muestra «HT válidos (L · V)» o «Muestra insuficiente (L · V)».
  - Selector «Rachas y muestra HT por equipo» (Período del perfil / Misma competición), guardado con el preset (`streakUniverse`).
- Verificado en local, 12/12, Bundesliga + 2. Bundesliga: 48 HT válidos por equipo (2 × 34 − jornadas restantes); Paderborn y Cottbus (ascendidos) 14 → muestra insuficiente; Dresden llega a su máximo (2) pero Cottbus no alcanza 30 → 0 de 9 cumplen. Preset y universo persisten tras recargar.
- Pruebas: 142 (nuevas en `racha.test.ts`).

## Muestras agrupadas y jerarquía de color (2026-12-14)

- Celda Más de 0,5 HT: Cuota justa · Prob. estimada · «Muestra cuota justa (72)» · «HT válidos L (31) · V (42)» (o «Muestra insuficiente» en rojo si no llega al mínimo del preset) · mejor cuota. El indicador ya no está debajo de la columna de rachas.
- Auditoría de muestras (sin cambiar cálculos): la muestra de la cuota justa (método pooled) son los partidos ÚNICOS con HT válido de la muestra del local ∪ la del visitante; los HT válidos L/V se cuentan por equipo. Un enfrentamiento entre ambos dentro del período aparece en las dos muestras y la cuota justa lo cuenta una vez: 72 = 31 + 42 − 1. Verificado con datos reales: 48 + 48 − 2 = 94; Dresden–Cottbus 48 + 14 = 62. Con el universo «misma competición» (RACHA SIN GOL HT 2+) los HT válidos usan otro período. Los tooltips muestran el desglose exacto y el universo.
- Color: ANALIZAR es la única acción con relleno naranja (#FF6A00, texto blanco). Navegación activa: fondo negro, texto gris claro, borde discreto. Todos y Filtros: fondo negro, texto naranja, borde gris. Marca en blanco grisáceo. Encabezados, cuota justa, enlaces, ayuda y selecciones pasan a grises. Colores estadísticos sin cambios.

## Frecuencia HT por equipo en las tarjetas y celda compacta (2026-12-14)

- PPG retirado de las tarjetas. Origen confirmado: `ppg(teamSample(índice de la competición, equipo, 'current'))` = puntos por partido en la temporada actual de esa competición (el cálculo se conserva para el orden por PPG).
- Nuevo indicador por equipo: **HT Over 0,5 · últimos 10 válidos de la misma competición** (`htOverLastN`): índice por league.id, liga = actual + anterior, copa = criterio de la competición, solo FT/AET/PEN anteriores al partido con HT; 0-0 = fallo; si hay menos de 10, la cantidad real; sin datos → «No disponible». Formato «8/10 · 80%» con los colores de % ya existentes (sin umbrales nuevos). Verificado con datos reales del 12/12 (Bundesliga y 2. Bundesliga).
- Celda: «Cuota justa 1.19» · «Prob. estimada 84% (62)» · «HT válidos L (48) · V (14)». El paréntesis es solo la muestra de la cuota justa. Tooltips breves con el desglose (L + V − partidos entre ambos) e indicación de si los HT válidos comparten el período de la cuota justa.
- Auditoría 76 vs 41 + 38: la muestra de la cuota justa cuenta partidos únicos; un enfrentamiento entre ambos equipos está en las dos muestras individuales y se cuenta una vez (79 − 3 = 76). Sin error de origen.
- Logo: «BET PRACTICE» gris claro + «ANÁLISIS» #FF6A00.
- Pruebas: 144.

## Frecuencia sin porcentaje, tabla a todo el ancho y presets compactos (2026-12-15)

- Tarjetas: HT Over 0,5 por equipo solo como «8/10» (aciertos / partidos válidos, últimos 10 de la misma competición), con los mismos colores. Tooltip: definición, temporadas, exclusiones, diferencia con % ESCÁNER, % MISMA COMP. y Prob. estimada, y «Muestra utilizada: n/10 partidos válidos» con el tamaño real.
- Eliminado el aviso «Pulsá ANALIZAR…» y su espacio (ANALIZAR y «¿Qué partidos usa?» se conservan).
- Tabla: columnas con `minmax(..fr)`: ocupan todo el ancho disponible (1600 px: borde derecho a 4 px del contenedor) con encabezados y datos alineados; panel lateral de 260 px para que a 1366 px no haya desplazamiento horizontal.
- Celda de cuota: «Cuota justa» · «Prob. estimada 84% (62)» · «HT válidos L (48) · V (14)» (sin cambios de cálculo).
- Panel de presets: selector + Guardar cambios / Duplicar; «Administrar preset» desplegable (nombre, Guardar como nuevo, Renombrar, Crear vacío, Eliminar); grupo de filtros con «＋ Filtros · N activos», Aplicar y Quitar.
- Pruebas: 148 (casos 10/10, 8/10 con 0-0, muestra parcial y sin HT válido).

## Escritorio compacto (media pantalla) y orden por criterios (2026-12-15)

- Referencia Tano (solo lectura, Chrome): su pestaña estaba al 67 % de zoom (devicePixelRatio 0,667): media pantalla de 1920 = 1440 px CSS; columnas ≈ 330/180/108/108/140/140/150. En 960 px CSS reales no le entrarían; nuestra app debe entrar en 960 px reales al 100 %.
- Tabla: el `minWidth` fijo de 1066 px se reemplazó por anchos mínimos en variables CSS (`--card-w`, `--w-mk`, `--w-g`, `--w-s`, `--w-c`, `--tbl-min`). ≥ 780 px no hay desplazamiento horizontal; < 780 px (móvil) la tabla conserva su desplazamiento interno.
- 861–1100 px: panel lateral convertido en desplegable («Filtros, mercados y orden», cerrado por defecto, en dos columnas al abrirse); columnas 200/140/54/54/88/88/172 + fr, separación 6 px; navegación compacta sin cortes. 780–900 px: 188/132/52/52/84/84/164.
- Medido (encabezados alineados con las filas en todos): 1920 (1609/1609), 1366 (1055/1055), 960 (925/925), 850 (815/815), 390 (móvil con desplazamiento interno).
- Orden predeterminado: «Criterios: promedio descriptivo (mayor primero)» al entrar, recargar o volver a 1 GOL PRIMER TIEMPO; ya no lo cambia el preset ni lo marca como modificado; sin dato al final, empates por horario. Cambio manual verificado.
- ESCÁNER en #FF6A00 sobre fondo negro (antes azul). Punto de estado: verde disponible, ámbar muestra parcial / solo referencia histórica, rojo sin datos o error, gris sin consultar: se conserva.

## Filtros en dos columnas independientes y punto de disponibilidad del Escáner (2026-12-15)

- 861–1100 px: filtros en dos columnas independientes (izquierda Ligas + Perfil; derecha Ordenar + Preset con «＋ Filtros», Aplicar y Quitar). Antes compartían filas de la grilla y Ligas se estiraba al alto de Ordenar; ahora cada columna apila sus paneles sin huecos y con menos relleno vertical. Cada sección sigue abriéndose y cerrándose por separado; «Ocultar filtros» se conserva. En escritorio ancho y móvil el orden visual sigue siendo Ligas, Ordenar, Perfil, Preset.
- Punto junto a ESCÁNER (`scannerStatus`, data_status del backend): gris = sin consultar; verde = `available`; naranja #FF6A00 = `partial` o `historical_reference_only`; rojo = `unavailable` (sin datos) o error de la consulta. Tooltip con el texto del estado real. Lógica sin cambios.
- Verificado: 1920 (1609/1609), 1366 (1055/1055), 960 (925/925), 850 (815/815) sin desplazamiento horizontal; 390 con desplazamiento interno de la tabla.

## Cuotas prematch: Bet365 como quinta casa y motivo de ausencia (2026-12-15)

- Auditoría con 148 respuestas reales de `/odds` ya en caché (detalle en `docs/AUDITORIA_CUOTAS.md`): 68 con cuotas, las 68 con el mercado HT Over 0,5 y al menos una casa autorizada; 80 sin cuota, todas porque el proveedor no devolvió cuotas prematch (ligas menores, juveniles, femeninas, copas menores). 0 errores internos de identificación, 0 cuotas descartadas por el parser.
- Catálogo del proveedor (1 consulta, 2 solicitudes): Bet365 = 8, 1xBet = 11, Betano = 32; Rushbet y BetPlay no existen en API-Football. Mercado id 6 «Goals Over/Under First Half», selección «Over 0.5».
- Bet365 incorporada (id 8 + nombre exacto). Las casas se identifican por id oficial + nombre exacto; un id distinto con el mismo nombre se rechaza. El mercado se reconoce por id 6 o nombre exacto; nunca FT.
- Celda: «BETANO · 1.28 · +5.1%» (casa ganadora, precio, valor = (cuota / cuota justa − 1) × 100). Sin precio: «SIN CUOTA DISPONIBLE» con motivo (sin cuotas prematch / casa no disponible / sin mercado HT / sin línea Over 0,5 / error) o «— —» si el partido ya empezó o todavía no se consultó.
- Ventana documentada de API-Football (1–14 días antes, actualización cada 3 h): no se piden cuotas de partidos iniciados ni a más de 14 días; la caché local de cuotas pasa de 15 min a 3 h.
- Backend (escaner `e86df22`): `/api/v1/betpractice/odds/catalog` (caché 24 h, `APIQuotaManager`, sesión y límite por cliente) y descarte de precios suspendidos.
- Pruebas: 167 frontend (19 nuevas), 236 backend (3 nuevas).

## Rushbet y BetPlay retiradas (2026-12-15)

- Casas autorizadas: Betano (32), 1xBet (11) y Bet365 (8). Rushbet y BetPlay se quitaron por pedido del propietario: no existen en el catálogo de API-Football y nunca tuvieron precio en la auditoría, así que ningún partido pierde cuota.
- Los perfiles guardados no se modifican; si tenían una de esas casas como favorita, no tiene efecto.
- Pruebas: 166.

## Caché persistente, Favoritos con estrategia y barra sin perfil (2026-12-15)

- Backend (escaner `4117465`): `app/services/api_cache.py` guarda en SQLite las respuestas de API-Football delante de `APIQuotaManager` (sin cambios), con vencimiento por tipo de dato, un solo pedido simultáneo por clave y contadores en `/api/v1/betpractice/cache-stats`.
- Navegador: partidos, históricos, análisis, cuotas y estadísticas en IndexedDB con el vencimiento del servidor; `trace.ts` cuenta el origen de cada lectura.
- Favoritos: `computeRow` y `MatchRow` compartidos con Pre partido; `favorites.ts` registra uno o varios orígenes por partido con preset, filtros, fecha y datos.
- Se quitó «Perfil activo» de la barra superior; el sistema de perfiles no cambió.
- Pruebas: 188 frontend, 258 backend. Revisión visual en 1920, 1366, 960 y 390 px con proveedor simulado (sin consumir cuota).

## Barra superior y panel lateral más limpios (2026-12-15)

- Se quitó el indicador «Datos reales (API-Football)»; el contador de consultas y la salida siguen igual.
- Países: botón «PAÍSES (n)» con la lista cerrada al entrar; «Limpiar» solo dentro de la lista.
- Preset: visibles el selector y «Guardar cambios»; «Duplicar» pasó a «Administrar preset». Un solo indicador «FILTROS (n ACTIVOS)»; el detalle de límites está en el panel de filtros.
- El bloque lateral Perfil aparece solo con dos perfiles o más.
- Zona central sin cambios: HTML, posiciones, estilos y píxeles idénticos en 1920, 1366, 960 y 390 px. 192 pruebas.

## Nueva identidad del ingreso y acceso con aprobación (2026-12-15)

- Ingreso en negro, blanco y naranja; monograma BP nuevo en la pantalla, el favicon, el icono de Apple y el manifiesto. El panel autenticado no cambió.
- «Solicitar acceso» con el correo, confirmación del propietario y enlace personal de un solo uso. La credencial del propietario queda solo en `#/propietario`.
- `#/accesos` (propietario) gestiona solo BET PRACTICE: aprobar, rechazar, revocar, crear enlace y ver el registro.
- Backend publicado y Gmail configurado en Railway. Las solicitudes siguen apagadas (`BETPRACTICE_ACCESS_ENABLED=0`) hasta activarlas y probar una solicitud real.
- La prueba intermitente de `cache.test.ts` (un temporizador real cruzaba de una prueba a otra) quedó aislada.

## Preset privado, colores de la cuota y ACCESOS (2026-12-15)

- **Preset privado:** sus parámetros dejan de estar en el código, las pruebas y estas notas. Los entrega `GET/PUT /api/v1/betpractice/private-presets` solo a los correos autorizados del backend, con la identidad de la sesión por correo (la sesión con token no tiene correo: no lo recibe). `src/studio/privatePresets.ts` aparta las copias antiguas de cada navegador sin borrarlas ni mostrarlas, y la copia propia del propietario se sube una vez sin cambios. Hay **una sola copia compartida** por los correos autorizados: lo que guarda uno lo ve el otro al volver a la pestaña (o en menos de un minuto con la página a la vista), y un guardado hecho sobre una versión vieja se rechaza (409) y carga la más reciente. Duplicados y «guardar como nuevo» de un preset privado también son privados.
- Los respaldos JSON no incluyen lo privado salvo que una sesión autorizada lo marque en Ajustes; al restaurarlos se conserva la configuración que ya tenía cada favorito.
- Sin permiso: no aparece en selectores ni en Perfil, no se exporta, y «Origen» en Favoritos muestra «Configuración privada». Los favoritos guardados no cambian.
- **Colores:** cuota justa #FF6A00; Prob. estimada (según el porcentaje mostrado) verde desde 80, amarillo de 51 a 79, rojo hasta 50. Solo presentación.
- **ACCESOS** en mayúsculas con la misma clase que las demás pestañas. La ven la credencial del propietario y los correos de propietario que define el backend (`can_manage`); estar aprobado para usar la app no alcanza. El enlace del correo funciona aunque esté abierta la sesión con token, y «Cerrar sesión» cierra las dos.
