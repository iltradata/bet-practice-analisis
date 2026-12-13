# BET PRACTICE ANÁLISIS

Aplicación independiente en React, TypeScript y Vite, preparada para desplegarse en GitHub Pages. Esta aplicación independiente mantiene código y recursos propios.

## Estado

La primera fase implementa la estructura navegable y los flujos locales con datos simulados: Pre partido, En vivo, Mercados, Estadísticas, Perfil, Favoritos, Mis partidos y Presets. Las preferencias, favoritos, partidos seguidos y presets persisten en IndexedDB. No se consulta API-Football.

La página de referencia estaba en mantenimiento al iniciar el trabajo (12 de diciembre de 2026); el README público permite identificar sus flujos principales, pero no validar la reproducción fiel de cada pantalla y comportamiento. La UI aquí es original y no utiliza código, imágenes ni recursos de la referencia. Se debe contrastar de nuevo cuando el sitio esté disponible.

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

`.github/workflows/pages.yml` compila y despliega en GitHub Pages cuando hay push a `main`. Vite usa `/bet-practice-analisis/` como base en GitHub Actions. Para publicar: crear el repositorio privado `iltradata/bet-practice-analisis`, subir el contenido a `main`, y habilitar GitHub Pages con el origen GitHub Actions en sus ajustes. La URL prevista es `https://iltradata.github.io/bet-practice-analisis/`. No se crea el repositorio, no se publica el código ni se habilita Pages sin autenticación/autorización de GitHub. El repositorio debe permanecer privado durante el desarrollo.
