# RANKING HT: método, datos y límites

Versión de reglas `ranking-ht-2`. Todos los umbrales están en un solo archivo del servidor: `backend/app/services/ranking_ht/rules.py`.

## Puntos (de 0 a 7)

| Criterio | Puntos | Detalle |
|---|---|---|
| Cuota de más de 2,5 goles | +3 si es menor a 1,60; +1 si es menor a 1,80 | Límites estrictos, no se acumulan. Cuota previa al inicio, leída hasta 24 h antes, con casa y hora. |
| Racha con gol en el 1T | +2 si los dos vienen de 5 o más; +1 si es uno | Gol de cualquiera de los dos equipos. |
| Probabilidad estimada | +1 si es de 75 % o más | Límite incluido, sin redondear antes de comparar. |
| Récord sin gol | +1 una sola vez | Un equipo **iguala** su récord, y ese récord es de 2 o más. Con 10 partidos verificados como mínimo. |

Cada criterio devuelve si cumple, puntos, valor observado, valor necesario, fuente y motivo de exclusión; se ven en la tarjeta, en «De dónde sale cada punto». Lo que no se puede comprobar no suma y no se trata como cero.

## Recomendado

Es aparte del puntaje: algún equipo viene de 5 o más con gol, **o** iguala su récord sin gol (2 o más). Un partido puede ser recomendado con 1 punto.

## Definiciones

- **Racha:** partidos de la misma liga, temporada del partido y la anterior, en casa y fuera. Un primer tiempo sin verificar la corta y aparece «al menos».
- **Récord:** la racha más larga *antes* de la vigente. Cerca: falta uno. Igualando: la misma. Superando: más larga; se muestra como NUEVO RÉCORD y, si es sin gol, no suma.
- **Antecedentes:** cada racha anterior que llegó a ese largo cuenta una vez. La vigente no cuenta.
- **Racha pendiente de confirmar:** falta un resultado anterior al partido o la copia guardada es vieja. Se muestra con su fecha y no suma.
- **Probabilidad:** (aciertos del local en casa + aciertos del visitante fuera + 100 × frecuencia de la liga) / (partidos + 100). Exige 6 partidos por lado y 50 de la liga. El peso 100 se eligió con partidos anteriores al 01/10/2026 y se confirmó con 15.517 posteriores.
- **Cuota justa:** 1 / probabilidad. No es una recomendación de apuesta.
- **Rendimiento y comprobación:** reconstrucción. Cada partido se evalúa solo con lo anterior a su inicio, con la misma función que la jornada. No es un registro hecho en su día. Los partidos sin primer tiempo verificado quedan fuera del denominador.

## Datos

- Sale todo de la copia central del servidor: históricos por liga y temporada, jornadas y cuotas ya guardadas. RANKING HT no consulta al proveedor.
- Un resultado tomado de una lista diaria cuenta solo si se leyó al menos 48 h después de terminar (inicio + 3 h). Antes se muestra, si está, como provisorio: no suma, no mueve la racha y no entra en el rendimiento. Los que ya figuran en el histórico de su liga cuentan como verificados.
- Una temporada se considera al día si hay lista completa de cada día desde su última copia. Un partido que ya no figura en la lista de su día se toma como reprogramado.
- Si dos lecturas dan primeros tiempos distintos, no se usa ninguna.
- Cada equipo muestra la fecha del último partido contado en su racha. La cuota muestra casa y hora de lectura.

Validación de las reglas, hecha con 39.698 partidos del 16/01/2026 al 21/12/2026:

| Grupo | Con gol en el 1T |
|---|---|
| Todos | 27.488 de 39.278 (70,0 %) |
| Recomendados | 9.486 de 13.020 (72,9 %) |
| Algún equipo con 5 o más con gol | 8.498 de 11.579 (73,4 %) |
| Algún equipo en su récord sin gol | 1.171 de 1.693 (69,2 %) |
| Probabilidad de 75 % o más | 4.274 de 5.439 (78,6 %) |
| 0 / 1 / 2 / 3 puntos | 67,8 % / 71,6 % / 77,3 % / 82,9 % |
| 4 / 5 / 6 puntos | 16 de 21 / 15 de 17 / 4 de 6: muestra insuficiente |

Lo que se ve: la probabilidad es lo que más separa. El récord sin gol **no** mejoró la frecuencia general; se conserva porque es la regla pedida. Más puntos no aseguran más probabilidad.

## Clases de datos

APTO (se evaluaron los cuatro criterios), PARCIAL (no se pudieron evaluar uno o dos), DESCRIPTIVO (no se pudieron evaluar tres o más: solo informa), AUSENTE (sin partidos), CONTRADICTORIO (marcadores que no coinciden). Lo NO COMPARABLE, copas y amistosos, queda fuera y se informa cuántos son.

## Arquitectura

- Servidor: `app/services/ranking_ht/` (`rules`, `store`, `streaks`, `scoring`, `engine`) y `app/routers/ranking_ht.py`. Solo lectura: abre la base con `mode=ro` y no usa red.
- Direcciones, todas GET bajo `/api/v1/betpractice/ranking-ht`: `day`, `matches/{id}`, `performance`, `check`, `leagues`. Exigen sesión aprobada y tienen límite de pedidos.
- Pantalla: `src/ranking/`, estilos solo bajo `.rk`. El resto de la aplicación solo lo conoce por la navegación.
