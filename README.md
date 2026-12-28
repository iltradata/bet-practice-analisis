# BET PRACTICE ANÁLISIS

Aplicación estática e independiente de análisis estadístico de fútbol con **datos reales de API-Football**, obtenidos mediante el backend propio (FastAPI del Escáner ILTRA DATA). No es un producto comercial ni un servicio de apuestas y no ofrece recomendaciones.

> **Aviso:** Proyecto independiente de aprendizaje, sin afiliación, patrocinio ni respaldo de BetPractice o Tano. La referencia es solo funcional: la interfaz, el código, los estilos y los recursos gráficos se desarrollaron de forma independiente; no se usan sus logotipos, imágenes, textos ni código.

## Navegación actual

Plataforma especializada en **Más de 0,5 goles al primer tiempo**. Pestañas: **1 GOL PRIMER TIEMPO** (antes «Pre partido»: tabla, ANALIZAR jornada, filtros por catálogo y presets SNIPER / 7 CRITERIOS), **TENDENCIAS DE LOS EQUIPOS** (últimos 10 partidos oficiales de local y visitante, general o misma competición), **Favoritos**, **Perfil** (incluye Presets) y **Ajustes**. En vivo, Mis partidos, Explorador y Panel salieron de la navegación pero se conservan con sus datos (abren por enlace: `#/en-vivo`, `#/mis-partidos`, `#/explorar`, `#/dashboard`). Backtesting y Favoritos VIP salieron de la navegación (módulos y datos conservados; `#/backtesting` sigue abriendo). Favoritos VIP: las marcas ♛ guardadas se conservan y `#/favoritos-vip` sigue abriendo. Las secciones siguientes describen además esos módulos conservados.

**Barra del día:** ◀ fecha ▶, Hoy, Actualizar, ANALIZAR, **Todos**, **⏳ Por jugar** y 🌍 Países. «Por jugar» muestra solo partidos con estado NS/TBD cuya hora de inicio todavía no pasó (hora real; se reevalúa al pulsarlo, al actualizar y cada minuto): excluye en juego, terminados, cancelados, aplazados, suspendidos y los NS atrasados del proveedor.

**Filtros y presets:** «Guardar cambios» solo guarda el preset (mismo id, persiste al recargar); «Aplicar» ejecuta los filtros sobre **todos** los partidos de la fecha (no solo los visibles) y muestra cuántos cumplen; «Quitar filtros» restaura la lista. Reglas: AND entre filtros, rangos inclusivos, extremo vacío = sin límite, filtro activo sin dato = no cumple, decimales con coma o punto. Criterios: «Escáner · todas las competiciones» (el % ESCÁNER de la tabla) y «Solo competición». **AVG Ambos** = (AVG local + AVG visitante) / 2 con promedios sin redondear; el filtro compara el mismo valor que muestra la tabla (2 decimales). Filtro «Muestra de la cuota justa (n)» = el número entre paréntesis junto a la R. La cuota de casa es automática: la mayor entre Betano, 1xBet y Bet365 (sin selector).

**Datos guardados y consultas:** lo guardado en el navegador se muestra aunque haya vencido, con su fecha y sin consultar. ANALIZAR y el «Actualizar» de Favoritos abren primero una ventana: usar lo guardado, completar lo que falta, actualizar solo cuotas o recalcular lo vencido (pide confirmación), cada opción con su consumo estimado. Un análisis, histórico o lista guardados solo se reemplazan si la respuesta nueva llega completa. Las cuotas vencidas no se muestran.

**Contador de API** (arriba a la derecha, p. ej. «API 745 / 7.500»): consumo diario real de la cuenta compartida Escáner + Bet Practice leído de `GET /api/v1/betpractice/usage` (APIQuotaManager; no consulta al proveedor; reinicio 00:00 UTC). Verde < 75 %, naranja ≥ 75 %, rojo ≥ 90 %; «API —» si no hay dato. Se actualiza al cargar, al terminar ANALIZAR, al pulsarlo y cada 2 min.

## Módulos (Studio)

| Módulo | Qué hace | Fuente |
| --- | --- | --- |
| **Pre partido** (inicio) | Diseño de referencia Tano: barra de día (◀ fecha ▶ Hoy, Actualizar), chips Todos / Por jugar / 🌍 Países (tira con banderas y buscador), ayuda «¿Qué partidos usa?», panel lateral (Ligas, Mercados hasta 10 con principal, Estadísticas 5, Rachas 3, Casa de apuestas, Ordenar, Perfil, Presets, «Añadir filtros» por rangos). Tabla: tarjeta del partido con PPG, por mercado cuota justa (n) + casa + valor %, estadísticas L/V/Ø, rachas (actual y máx.), criterios «Escáner» y «solo liga» con 7 puntos; ventanas Partidos (equipo/enfrentamientos, últimos N, ✓/✗, ● usado) y Muestra (partidos únicos → cuota justa). Solo se calculan las ligas elegidas (países, ligas o favoritas del perfil) o los visibles a pedido | Agenda, históricos, cuotas y Escáner bajo demanda |
| **Panel** | Partidos por país del día, totales, accesos rápidos, rachas del día (FT/HT/otros) y tendencias por mercado | Agenda del día + históricos de liga |
| **Perfil** | Mis perfiles (crear, activar, renombrar, borrar) con perfil de cuota justa (tabla + crear/editar, cálculo por partidos únicos o media), PPG (ambos o local/visitante), estadísticas, rachas, criterios (Ninguno / Escáner estándar 7/7, editar activos y mínimos, duplicar) y favoritos (ligas, mercados 10, estadísticas 5, rachas 3, casas) | Local + lista de ligas |
| **Explorador · partido** | Mercados (≈36) con muestra local/visitante, forma y PPG, H2H (hasta 10, temporada actual y 3 anteriores, ampliable), rachas vigentes, distribución de marcadores, evolución, estadísticas HT y comparador de cuotas por casa | Históricos, `odds`, `stats` |
| **Explorador · liga** | Frecuencias de mercados, clasificación calculada, promedios y distribución de goles por temporada | Históricos de liga |
| **Cuota Real** | Perfiles: muestra (últimos 5/8/10/15, temporada actual, +1 o +2 anteriores), local como local/visitante/ambos, visitante igual, muestra mínima; crear, modificar, duplicar, eliminar, activar; vista previa con un partido real | Históricos de liga |
| **En vivo** | «0-0 en el 1er tiempo»: ventana de minutos, umbral (probabilidad prepartido de gol 1T y criterios, cualquiera/todas), consultas (cada N s, mínimo 60, apagado automático, sonido), ligas (todas, favoritas del perfil, elegidas); actualización manual o automática | Agenda (caché 60 s) + históricos |
| **Backtesting** | Constructor de sistemas (ligas, temporadas, mercado, perfil, filtros de probabilidad, frecuencias, rachas, PPG, equipos excluidos, importe y cuota de liquidación); informe (yield, unidades, acierto, muestra, cuota de equilibrio, drawdown, rachas), resultados por liga y temporada, curva y selecciones; guardar, cargar, editar, duplicar y eliminar | Históricos de liga |
| **Favoritos** | Próximos / Historial / Equipos, con la misma tabla de siete columnas que Pre partido. Cada partido lleva una etiqueta naranja por estrategia (SNIPER, 7 CRITERIOS, RACHA SIN GOL HT 2+, nombre de un preset propio o PERSONALIZADO); clic en la etiqueta = preset, filtros, fecha y datos del momento. Marcar de nuevo con otra estrategia la suma; con la misma, lo quita. Los guardados antes de este registro muestran ORIGEN ANTERIOR NO REGISTRADO. Por jugar = datos actuales; terminados = datos al seleccionar. Historial: períodos, tarjetas por estrategia, bank, KPI, curva y rendimiento. Sin cuota guardada no suma ni resta | Local + caché; abrir no consulta; «Actualizar» muestra antes partidos y costo estimado |
| **Mis partidos** | Registro de práctica con mercado, casa, cuota e importe; liquidación manual; rendimiento por mercado | Local |
| **Configuración** | Columnas/mercados, PPG, mejor cuota, valor, tamaño de página, respaldo JSON completo | Local |

La versión anterior (datos de demostración sintéticos) sigue disponible en `#/demo` y no se mezcla con los datos reales.

## Fórmulas

- Muestra de un equipo: partidos **finalizados** (FT/AET/PEN) de la misma competición, **anteriores** al partido analizado (sin mirar el futuro), según el perfil (temporadas, últimos N, localía).
- Frecuencia por equipo = aciertos / partidos de su muestra. **Probabilidad**: con el cálculo «partidos únicos» (predeterminado) = aciertos / partidos de la unión de ambas muestras, contando una vez los enfrentamientos directos; con «media» = media de la frecuencia del local y la del visitante. Si alguno no llega a la muestra mínima, no hay estimación.
- **Criterios solo liga**: los 7 tramos del Escáner (local últ. 20, local en casa últ. 10, local últ. 6, ídem visitante, H2H últ. 10) sobre el mercado principal con los partidos de la liga ya descargados; no cumple/cumple/sin datos. **Criterios Escáner**: el análisis completo del Escáner (Más de 0,5 HT) pedido al backend.
- Estadísticas disponibles: goles totales, a favor, en contra, 1T y 2T por equipo. Corners, tiros y tarjetas no se guardan en el backend y quedan deshabilitados.
- **Cuota justa** = 1 / probabilidad. **Valor** = cuota de la casa × probabilidad − 1.
- Los mercados de descanso usan solo partidos con marcador HT; un partido sin HT no cuenta como fallo ni como acierto.
- PPG = (3 × victorias + empates) / partidos.
- Backtesting: aciertos, fallos, rachas y cuota de equilibrio (selecciones / aciertos) son reales. Beneficio, yield y drawdown usan la **cuota fija declarada por el usuario**, porque el proveedor no conserva cuotas históricas.

### Escáner y solo competición (2026-12-14)

- **ESCÁNER · TODAS LAS COMPETICIONES**: porcentaje devuelto por el motor original del Escáner (`/api/v1/betpractice/analysis`, el mismo servicio que `/api/v1/scanner/analysis`); BET PRACTICE no lo recalcula. Tocar ESCÁNER en la fila abre las tarjetas: siete frecuencias con aciertos y muestra, tarjetas complementarias de local y visitante, H2H 10, índice, avisos y partidos usados.
- **SOLO {COMPETICIÓN}**: mismos siete tramos con partidos de la competición exacta (`league.id`) en la temporada actual y la anterior; cada cálculo usa un índice por competición, así liga y copa nunca se mezclan. Partidos sin resultado válido para el mercado se saltan y se completa con los anteriores.
- **Rachas**: siempre desde el equipo analizado (también como visitante), orden cronológico explícito, sin duplicados; un partido sin HT se excluye y un 0-0 HT válido corta. Muestra = perfil de rachas (por defecto temporada actual + anterior de esa competición, como la referencia).
- **Auditoría técnica** (plegada en el panel): A = registros del Escáner con fixture, fecha, rival, competición, id, temporada, L/V, HT, acierto e inclusión o motivo de exclusión (amistoso, sin HT, duplicado, posterior, fuera de muestra); B = lo mismo para solo competición.

## Endpoints usados (backend)

| Endpoint | Uso | Caché backend |
| --- | --- | --- |
| `GET /api/v1/betpractice/fixtures` | Agenda por fecha (incluye `league_id`, `league_season`, `halftime`); `refresh=true` = actualización manual | Hoy ≤10 min (60 s con partidos en juego); próximos 30 min; pasados 24 h y definitivo una vez resueltos |
| `GET /api/v1/betpractice/league-history?league&season` | Partidos finalizados de una temporada (FT y HT) | En curso ≤24 h o hasta el próximo resultado (mínimo 6 h); cerrada y completa 90 días |
| `GET /api/v1/betpractice/leagues` | Competiciones activas y temporada actual | 24 h |
| `GET /api/v1/betpractice/odds?fixture_id` | Cuotas prepartido por casa | Hasta la próxima actualización del proveedor: 30 min a 3 h |
| `GET /api/v1/betpractice/fixtures/{id}/stats` | Estadísticas HT por equipo | Según los históricos que usa |
| `POST /api/v1/betpractice/central/read` · `/inventory` · `GET …/summary` | Copia central: lo ya calculado u obtenido, compartido entre sesiones | No consulta al proveedor |
| `POST /api/v1/betpractice/central/import` | Subir lo guardado en un navegador (solo propietario) | No consulta al proveedor |
| `POST /api/v1/betpractice/odds/prefetch` | Cuotas agrupadas por fecha; apagado salvo `BETPRACTICE_GROUPED_ODDS=1` en el servidor | — |
| `GET /api/v1/betpractice/cache-stats` | Lecturas de caché y consultas reales del día | No consulta al proveedor |

Todas pasan por `APIQuotaManager` y requieren sesión aprobada. Las respuestas se guardan en el servidor (`api_cache.sqlite3`, sobrevive a reinicios) y en IndexedDB; cada respuesta informa su vencimiento (`expires_at`). **Ajustes → Caché y consultas** muestra lo leído de caché y lo consultado de verdad. En el navegador: cola de 3 peticiones simultáneas con espaciado (≤4/s), deduplicación de peticiones en curso, caché en memoria e IndexedDB, y carga progresiva (históricos solo de la página visible; «Calcular todas» explícito para filtros globales). Una copia guardada se muestra como **COPIA GUARDADA (NO ACTUAL)** con su hora.

**Orden de lectura:** memoria → IndexedDB → copia central del servidor → API-Football. Vencer no es borrar: lo guardado se muestra siempre con su fecha. Un análisis de las siete frecuencias no vence por reloj, sino cuando termina un partido anterior que entra en su muestra. Abrir, cambiar de fecha, filtrar o navegar no consulta al proveedor; lo que falta se informa y se pide con un botón (única excepción: la lista de una fecha que nadie abrió antes, 1 consulta). **Ajustes → Datos guardados** muestra lo que hay en el servidor y en el navegador; el propietario puede subir desde ahí lo que su navegador ya tenía (`src/studio/central.ts`).

- `POST /api/v1/betpractice/history-refresh/plan` y `/run`, y `GET /history-refresh/changes`: actualización del histórico bajo demanda.
  - Con aviso de racha incompleta, 1 GOL, FAVORITOS y TENDENCIAS ofrecen «ACTUALIZAR HISTÓRICO Y ANALIZAR», con un único servicio (`src/studio/historyRefresh.ts`).
  - Muestra la estimación, las consultas disponibles y la reserva antes de consultar; se puede cancelar.
  - Consulta solo los fixtures que faltan y guarda la corrección en la copia compartida.
  - Las demás sesiones la reciben al abrir la página. Mostrar una fila no consulta nada.

## Limitaciones del proveedor / integración

- Sin cuotas históricas: el backtesting liquida con cuota fija declarada (hipótesis visible).
- Córners, tarjetas, xG, tiros y eventos minuto a minuto no están integrados; «siguiente gol por tramo» requeriría una consulta por partido y no se calcula.
- En vivo: estado, minuto y marcador del listado diario; sin estadísticas en tiempo real.
- Algunos partidos no tienen cuotas publicadas (respuesta vacía válida) o carecen de marcador HT.

## Acceso

**Uso personal del propietario.** La app muestra solo el ingreso del propietario: la credencial privada existente se envía una vez al backend, que abre una sesión HttpOnly de 30 días (persiste tras reinicios del servidor). No hay solicitudes de visitantes, verificación de correo ni aprobaciones en esta etapa; los endpoints de datos siguen protegidos en el backend. La app no guarda credenciales ni tokens; el gestor de contraseñas del navegador puede ofrecer recordarla (usuario «propietario»).

### Bypass solo para desarrollo local

Para probar sin aprobación en tu equipo: arranca el backend con `ACCESS_DEV_BYPASS=1` y apunta el frontend a él. El backend solo lo acepta si la petición llega directamente a `localhost`/`127.0.0.1`/`::1` sin cabeceras de proxy; está **desactivado por defecto**, no existe en Railway y no afecta a GitHub Pages. La app muestra una franja «Modo desarrollo local» cuando está activo.

```powershell
# backend (carpeta backend del Escáner), con bases temporales
$env:ACCESS_DEV_BYPASS='1'; $env:ACCESS_DB_PATH="$env:TEMP\access_dev.sqlite3"; $env:API_FOOTBALL_QUOTA_DB_PATH="$env:TEMP\quota_dev.sqlite3"; $env:CORS_ORIGINS='http://localhost:5174'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8001
# frontend
$env:VITE_API_BASE_URL='http://localhost:8001'; npx vite --port 5174
```

## Ciclos de FAVORITOS

Las cuentas con historial en el servidor ven **Activos** (hasta la liquidación) e **Historial**, solo con lo registrado desde el último reinicio. El resto de las cuentas conserva Próximos / Historial. En Apuestas automáticas, el bank (USD 10.000), las operaciones, las métricas y el gráfico empiezan en ese momento.

## RADAR DE CUOTAS

Pestaña visible para cualquier visitante, también sin ingresar (`#/radar`, `VisitanteRadar.tsx`); las demás secciones siguen pidiendo ingreso. La pestaña (`src/radarIntegrado/`) muestra RADAR dentro de un marco, con su propio servidor. Sin clave, ese servidor entrega solo una lectura pública de cuotas ya guardadas; analizar, actualizar y ver saldos exige la clave del administrador y se comprueba en el servidor. El ingreso del administrador está dentro del marco, y esta página no recibe claves, sesiones ni cuotas. El marco avisa que cargó con un único mensaje, del que se comprueban origen, ventana y contenido. Al cambiar de pestaña queda oculto y conserva su estado. `src/radar/` es la versión beta anterior, que ya no se muestra. Las señales de mercados de partido y las de jugadores van separadas. Una «Candidata experimental» no es una apuesta recomendada.

## RANKING HT

Todas las tarjetas de la fecha están en la página, sin «Ver más». Ctrl + F abre el mismo buscador de 1 GOL PRIMER TIEMPO.

Pestaña `#/ranking`: puntúa de 0 a 7 los partidos según tendencia de gol en el primer tiempo, con rendimiento y comprobación sobre partidos pasados. Solo lee datos guardados en el servidor; no consulta proveedores. Código en `src/ranking/`; reglas, datos y límites en `docs/ranking-ht/METODO.md`.

## Datos y seguridad

GitHub Pages entrega solo recursos estáticos; la app no incluye claves. Configuración, perfiles, presets, sistemas, favoritos, Mis partidos y caché viven en IndexedDB. **Configuración → Respaldo** descarga/restaura `bet-practice-studio-backup-v1` (también acepta el formato anterior `bet-practice-local-backup-v1`); el archivo se valida por completo antes de escribir y uno corrupto se rechaza sin tocar los datos.

## Desarrollo

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

La URL del backend se cambia en compilación con `VITE_API_BASE_URL` (por defecto, el backend de Railway).

## Publicación

El workflow `.github/workflows/pages.yml` instala dependencias, ejecuta pruebas, compila `dist` y lo publica desde `main` en GitHub Pages (`/bet-practice-analisis/`). Uso personal y de aprendizaje; no es SaaS ni servicio comercial.

## Permisos

- Cuentas propietarias: todas las pestañas, incluidas AJUSTES, PERFIL y ACCESOS. Lo decide el servidor según el correo verificado de la sesión; en el navegador no se guarda ningún permiso.
- Cualquier otra cuenta: solo 1 GOL PRIMER TIEMPO, TENDENCIAS DE LOS EQUIPOS y FAVORITOS y la liga que abre «Ver liga» desde FAVORITOS (`COMMON_PAGES` en `src/studio/StudioApp.tsx`). Es una lista de permitidas: una página nueva queda cerrada hasta agregarla. Cualquier otra dirección lleva a 1 GOL.
- La sesión se vuelve a comprobar al volver a la pestaña, cada dos minutos y cuando otra pestaña ingresa o sale; si cambió la cuenta, la página empieza de cero.
