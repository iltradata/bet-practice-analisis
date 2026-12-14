# BET PRACTICE ANÁLISIS

Aplicación estática e independiente para aprender y explorar cálculos de fútbol con datos de demostración o con datos reales de API-Football obtenidos mediante el backend del Escáner ILTRA DATA. No recopila datos personales ni crea cuentas. No es un producto comercial ni un servicio de apuestas.

> **Aviso:** Proyecto independiente de aprendizaje, sin afiliación, patrocinio ni respaldo de BetPractice o Tano. El nombre se menciona solo para identificar la referencia funcional. No se usan sus logotipos, imágenes ni código.

## Módulos

- **Pre partido:** calendario, países, competiciones, búsqueda, comparación de cuotas, estadísticas, rachas y filtros de rango.
- **En vivo:** ventana de minutos, xG, tiros, córners, condición «cualquiera/todas», intervalo de actualización y detención automática. Los eventos y refrescos son simulados.
- **Mercados y Cuotas:** catálogo por categoría, búsqueda, selecciones y comparación de cuotas por casa.
- **Estadísticas:** promedios y frecuencias del conjunto histórico sintético.
- **Perfil:** cuota real, PPG, estadísticas, rachas, favoritos, perfiles locales y respaldo JSON.
- **Favoritos y Mis partidos:** seguimiento y liquidación manual de cada registro.
- **Presets:** guardar, aplicar, editar y eliminar vistas de análisis.
- **Motor y caché:** muestras por competición, fecha, temporada y localía; deduplicación por partido; almacenamiento en IndexedDB con vencimiento de la caché visible.

En modo demostración, las cuotas, marcadores, equipos y estadísticas son **ficticios**. No describen partidos reales ni sirven para tomar decisiones de apuestas. La actualización local vuelve a guardar los datos de demostración; no realiza consultas externas.

## Fórmulas

- Cuota justa = `1 / (aciertos / tamaño de muestra)`. Si no hubo aciertos, no hay cuota estimable.
- La muestra une partidos anteriores del local y visitante dentro de la competición y temporadas elegidas, y deduplica por ID.
- Valor = `(cuota de la casa / cuota justa − 1) × 100`.
- PPG = `(3 × victorias + empates) / partidos jugados`.
- Los filtros de rangos combinan todas sus condiciones. Un registro sin dato no pasa un rango que lo requiere.

## Modos de datos

La barra superior y **Perfil → Fuente de datos** alternan entre dos modos que nunca se mezclan:

- **DATOS DE DEMOSTRACIÓN** (predeterminado): conjunto sintético local, sin red. El módulo En vivo es una simulación y así se indica.
- **DATOS REALES**: consume el backend FastAPI del Escáner ILTRA DATA (Railway), que consulta API-Football Pro con su administrador central de cuota. La clave del proveedor vive solo en ese backend; esta app no contiene credenciales.

En modo real:

| Módulo | Fuente | Endpoint |
| --- | --- | --- |
| Pre partido | Agenda real del día | `GET /api/v1/betpractice/fixtures` |
| En vivo | Estado, minuto y marcador reales (caché de 60 s; auto-actualización opcional cada 90 s, máx. 15 min) | `GET /api/v1/betpractice/fixtures` |
| Mercados | Más de 0,5 HT con la muestra real deduplicada de los siete indicadores del Escáner; el resto se marca **no disponible** | `GET /api/v1/betpractice/analysis` |
| Cuotas | Cuotas prepartido del proveedor por casa y mercado (caché de 15 min) | `GET /api/v1/betpractice/odds` |
| Estadísticas | Estadísticas HT por equipo | `GET /api/v1/betpractice/fixtures/{id}/stats` |
| Favoritos | Instantánea local de partidos reales (IndexedDB) | — |
| Mis partidos | Registro local con etiqueta REAL/DEMO y liquidación manual | — |
| Presets / Perfil | Locales; Perfil incluye la selección de modo | — |

Las consultas se hacen una vez por fecha y bajo demanda por partido (botones explícitos), nunca por renderizado. Si el backend o el proveedor fallan se muestra **DATOS NO DISPONIBLES** o, si existe, una **COPIA GUARDADA (NO ACTUAL)** con su hora; nunca datos ficticios como si fueran actuales. Cada bloque indica su **última actualización**.

La URL del backend se puede cambiar en compilación con `VITE_API_BASE_URL`.

## Acceso

La aplicación muestra primero una pantalla de **solicitud de acceso** (sistema centralizado en el backend ILTRA DATA, compartido con el Escáner):

1. El visitante ingresa su correo y elige BET PRACTICE, ESCÁNER o ambas.
2. Recibe un código de un solo uso; al verificarlo la solicitud queda **PENDIENTE** (la verificación no concede acceso).
3. El propietario aprueba o rechaza cada plataforma por separado en **Gestión de accesos** (visible solo para el propietario, en ambas apps).
4. Suspendido o revocado → acceso bloqueado y sesiones invalidadas.

La sesión es una cookie HttpOnly del backend; esta app no guarda credenciales ni tokens en el navegador. El acceso del propietario usa la credencial privada existente del backend, que solo se envía para abrir la sesión y no se almacena. Los endpoints de datos reales están protegidos en el backend (no solo ocultos en la interfaz). Navegadores que bloquean todas las cookies de terceros (p. ej. Safari) pueden requerir permitirlas para este sitio.

## Datos y seguridad

GitHub Pages entrega solo recursos estáticos públicos; por eso la app no incluye ninguna clave. Perfiles, favoritos, seguimientos, presets y caché permanecen en el navegador (IndexedDB). El panel **Perfil → Respaldo** descarga o restaura un archivo JSON local (`bet-practice-local-backup-v1`) que incluye favoritos demo y **favoritos reales**, Mis partidos (con origen REAL/DEMO), perfiles, presets y el **modo Demo/Reales**. Los respaldos anteriores sin esos campos siguen siendo válidos y conservan los valores actuales. El archivo se valida por completo antes de tocar IndexedDB: si está corrupto se rechaza y los datos actuales no se modifican.

## Desarrollo

Requiere Node.js 24 o compatible con Vite.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

## Publicación

El workflow `.github/workflows/pages.yml` instala dependencias, ejecuta pruebas, compila `dist` y lo publica desde `main` mediante GitHub Pages. Vite usa `/bet-practice-analisis/` en la compilación publicada desde GitHub Actions.

También permite importar archivos CSV o JSON propios en **Perfil → Datos y respaldo** (sin subirlos a ningún servidor ni incorporar claves API).

GitHub Pages se utilizará solo para esta aplicación estática personal y de aprendizaje; no como SaaS ni servicio comercial. El modo demostración no realiza consultas externas; el modo de datos reales consulta únicamente el backend del Escáner. No hay autenticación de usuarios, almacenamiento compartido ni sincronización en nube. La interfaz y los recursos gráficos se desarrollaron de forma independiente.
