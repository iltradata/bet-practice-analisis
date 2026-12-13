# BET PRACTICE ANÁLISIS

Aplicación estática e independiente para aprender y explorar cálculos de fútbol con datos de demostración. No recopila datos personales ni crea cuentas. No es un producto comercial ni un servicio de apuestas.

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

Las cuotas, marcadores, equipos y estadísticas que aparecen en la aplicación son **ficticios**. No describen partidos reales ni sirven para tomar decisiones de apuestas. La actualización local vuelve a guardar los datos de demostración; no realiza consultas externas.

## Fórmulas

- Cuota justa = `1 / (aciertos / tamaño de muestra)`. Si no hubo aciertos, no hay cuota estimable.
- La muestra une partidos anteriores del local y visitante dentro de la competición y temporadas elegidas, y deduplica por ID.
- Valor = `(cuota de la casa / cuota justa − 1) × 100`.
- PPG = `(3 × victorias + empates) / partidos jugados`.
- Los filtros de rangos combinan todas sus condiciones. Un registro sin dato no pasa un rango que lo requiere.

## Datos y seguridad

La app no incluye una clave de API-Football ni ejecuta solicitudes API. GitHub Pages entrega JavaScript y recursos estáticos públicos, sin backend para ocultar credenciales. Si una futura integración consulta un proveedor desde el navegador, cualquier clave escrita o incorporada a ese código será visible para quienes puedan inspeccionar el navegador o los archivos publicados y podrá reutilizarse. IndexedDB guarda información únicamente en el dispositivo actual.

Perfiles, favoritos, seguimientos, presets y caché permanecen en el navegador. El panel **Perfil → Respaldo** descarga o restaura un archivo JSON local; restaurar reemplaza los datos locales existentes.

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

El workflow `.github/workflows/pages.yml` instala dependencias, ejecuta pruebas, compila `dist` y lo publica desde `main` mediante GitHub Pages. Vite usa `/bet-practice-analisis/` en la compilación publicada.

URL prevista: <https://iltradata.github.io/bet-practice-analisis/>.

GitHub Pages se utilizará solo para esta aplicación estática personal y de aprendizaje; no como SaaS ni servicio comercial. La referencia y su repositorio públicos estuvieron disponibles durante esta revisión. Se observaron sus flujos principales de partidos, filtros laterales, mercados, perfiles y tabla estadística, y se consultaron las reglas documentadas de cálculo y caché. Esta edición mantiene un conjunto de demostración local y no incorpora consultas al proveedor, autenticación, almacenamiento compartido ni sincronización en nube que ofrece la referencia. Esas diferencias son intencionales para esta edición personal estática. La interfaz y los recursos gráficos se desarrollaron de forma independiente.
