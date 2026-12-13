# BET PRACTICE ANÁLISIS

Aplicación independiente en React, TypeScript y Vite, preparada para desplegarse en GitHub Pages. Esta aplicación independiente mantiene código y recursos propios.

## Estado

La implementación actual ofrece los módulos navegables con datos simulados: Pre partido, En vivo, Mercados, Estadísticas, Perfil, Favoritos, Mis partidos y Presets. El motor implementa muestras por competición y temporada, separación por condición local/visitante, deduplicación por partido, cuota justa, valor, estadísticas, PPG, rachas y filtros numéricos. Las preferencias, favoritos, partidos seguidos, perfiles y presets persisten en IndexedDB. No se consulta API-Football.

La referencia y su documentación pública se consultaron para definir estos flujos. Esta edición local usa datos ficticios, con código e interfaz propios; no contiene datos reales de apuestas.

## Desarrollo

```sh
npm install
npm run dev
npm test
npm run build
```

## Datos, claves y seguridad

La app funciona hoy íntegramente con datos ficticios generados localmente. Una clave incorporada en JavaScript, variables `VITE_*`, el bundle o el repositorio no es secreta: cada visitante puede inspeccionarla y reutilizarla. Una petición directa desde el navegador también revela el destino y los parámetros de consulta, queda sujeta a CORS y permite abusar de la cuota asociada a una clave expuesta. Por ello aún no hay integración con API-Football. Una integración real requerirá aceptar ese riesgo con una clave pública limitada por el proveedor o añadir una función intermediaria con secretos; GitHub Pages no puede guardar secretos para consultas del navegador.

IndexedDB solo almacena información en el perfil local del navegador. No sincroniza entre dispositivos ni usuarios y se puede borrar al limpiar datos del sitio. El sistema de presets, favoritos y seguimiento no implica cuentas ni nube compartida.

## Publicación

El repositorio independiente `iltradata/bet-practice-analisis` se mantiene privado y el workflow de GitHub Actions compila y solicita el despliegue a GitHub Pages en cada push a `main`. Vite usa `/bet-practice-analisis/` como base. La cuenta actualmente muestra que GitHub Pages para este repositorio privado requiere un plan superior o cambiar la visibilidad a pública. No se cambió el plan ni la visibilidad; por tanto, la dirección `https://iltradata.github.io/bet-practice-analisis/` todavía no sirve la aplicación. La publicación queda pendiente de habilitar Pages con un plan compatible o de autorizar que el repositorio pase a ser público.
