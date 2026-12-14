# BET PRACTICE ANÁLISIS

Aplicación estática e independiente de análisis estadístico de fútbol con **datos reales de API-Football**, obtenidos mediante el backend propio (FastAPI del Escáner ILTRA DATA). No es un producto comercial ni un servicio de apuestas y no ofrece recomendaciones.

> **Aviso:** Proyecto independiente de aprendizaje, sin afiliación, patrocinio ni respaldo de BetPractice o Tano. La referencia es solo funcional: la interfaz, el código, los estilos y los recursos gráficos se desarrollaron de forma independiente; no se usan sus logotipos, imágenes, textos ni código.

## Módulos (Studio)

| Módulo | Qué hace | Fuente |
| --- | --- | --- |
| **Dashboard** | Partidos por país del día (tira de banderas), totales, accesos rápidos, rachas del día (FT/HT/otros) y tendencias por mercado | Agenda del día + históricos de liga |
| **Prepartido** | Lista completa por fecha; filtros por país, competición (con ligas favoritas) y texto; selección de hasta 8 mercados como columnas; probabilidad, cuota real, mejor cuota de casa y valor; filtros estadísticos; orden; presets; paginación; favoritos; registro en Mis partidos | Agenda, históricos, cuotas bajo demanda |
| **Explorador · partido** | Mercados (≈36) con muestra local/visitante, forma y PPG, H2H (hasta 10, temporada actual y 3 anteriores, ampliable), rachas vigentes, distribución de marcadores, evolución, estadísticas HT y comparador de cuotas por casa | Históricos, `odds`, `stats` |
| **Explorador · liga** | Frecuencias de mercados, clasificación calculada, promedios y distribución de goles por temporada | Históricos de liga |
| **Cuota Real** | Perfiles: muestra (últimos 5/8/10/15, temporada actual, +1 o +2 anteriores), local como local/visitante/ambos, visitante igual, muestra mínima; crear, modificar, duplicar, eliminar, activar; vista previa con un partido real | Históricos de liga |
| **En vivo** | Partidos en juego, minuto, marcador y HT; filtros (0-0, empate, diferencia de 1, minuto, competición, favoritos); actualización manual o automática cada 60 s (máx. 15 min); probabilidad prepartido de referencia; estadísticas HT bajo demanda | Agenda (caché 60 s) |
| **Backtesting** | Constructor de sistemas (ligas, temporadas, mercado, perfil, filtros de probabilidad, frecuencias, rachas, PPG, equipos excluidos, importe y cuota de liquidación); informe (yield, unidades, acierto, muestra, cuota de equilibrio, drawdown, rachas), resultados por liga y temporada, curva y selecciones; guardar, cargar, editar, duplicar y eliminar | Históricos de liga |
| **Favoritos** | Partidos (instantánea actualizable) y equipos (forma y PPG) | Local + históricos |
| **Mis partidos** | Registro de práctica con mercado, casa, cuota e importe; liquidación manual; rendimiento por mercado | Local |
| **Configuración** | Columnas/mercados, PPG, mejor cuota, valor, tamaño de página, respaldo JSON completo | Local |

La versión anterior (datos de demostración sintéticos) sigue disponible en `#/demo` y no se mezcla con los datos reales.

## Fórmulas

- Muestra de un equipo: partidos **finalizados** (FT/AET/PEN) de la misma competición, **anteriores** al partido analizado (sin mirar el futuro), según el perfil (temporadas, últimos N, localía).
- Frecuencia por equipo = aciertos / partidos de su muestra. **Probabilidad** = media de la frecuencia del local y la del visitante; si alguno no llega a la muestra mínima, no hay estimación (se muestra «—» con los tamaños).
- **Cuota real** = 1 / probabilidad. **Valor** = cuota de la casa × probabilidad − 1.
- Los mercados de descanso usan solo partidos con marcador HT; un partido sin HT no cuenta como fallo ni como acierto.
- PPG = (3 × victorias + empates) / partidos.
- Backtesting: aciertos, fallos, rachas y cuota de equilibrio (selecciones / aciertos) son reales. Beneficio, yield y drawdown usan la **cuota fija declarada por el usuario**, porque el proveedor no conserva cuotas históricas.

## Endpoints usados (backend)

| Endpoint | Uso | Caché backend |
| --- | --- | --- |
| `GET /api/v1/betpractice/fixtures` | Agenda por fecha (incluye `league_id`, `league_season`, `halftime`) | 60 s |
| `GET /api/v1/betpractice/league-history?league&season` | Partidos finalizados de una temporada (FT y HT) | 6 h actual, 7 días cerrada |
| `GET /api/v1/betpractice/leagues` | Competiciones activas y temporada actual | 24 h |
| `GET /api/v1/betpractice/odds?fixture_id` | Cuotas prepartido por casa | 15 min |
| `GET /api/v1/betpractice/fixtures/{id}/stats` | Estadísticas HT por equipo | — |

Todas pasan por `APIQuotaManager` y requieren sesión aprobada. En el navegador: cola de 3 peticiones simultáneas con espaciado (≤4/s), deduplicación de peticiones en curso, caché en memoria e IndexedDB, y carga progresiva (históricos solo de la página visible; «Calcular todas» explícito para filtros globales). Una copia guardada se muestra como **COPIA GUARDADA (NO ACTUAL)** con su hora.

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
