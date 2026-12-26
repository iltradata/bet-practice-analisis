import { fullDay, percent, decimal } from './model';
import { useLeagues, usePerformance } from './source';
import { Wait } from './parts';

export function Method() {
  const perf = usePerformance(0, null), leagues = useLeagues();
  return (
    <div className="rk-two">
      <section className="rk-panel"><h3>Puntos, hasta 7</h3>
        <ul className="rk-rules">
          <li><b>+3</b><span>La cuota de más de 2,5 goles es menor a 1,60. Si está entre 1,60 y 1,79, suma <strong>+1</strong>. No se acumulan.</span></li>
          <li><b>+2</b><span>Los dos equipos vienen de 5 o más partidos seguidos con gol en el primer tiempo. Si es uno solo, <strong>+1</strong>.</span></li>
          <li><b>+1</b><span>La probabilidad estimada es de 75 % o más.</span></li>
          <li><b>+1</b><span>Un equipo iguala su récord de partidos seguidos sin gol en el primer tiempo, de 2 o más. Suma una sola vez.</span></li>
        </ul>
        <p className="rk-dim">Lo que no se puede comprobar no suma y la tarjeta dice por qué. La cuota tiene que ser previa al partido y de las últimas 24 horas.</p>
      </section>
      <section className="rk-panel"><h3>Recomendado</h3>
        <p>Es una condición aparte del puntaje: algún equipo viene de 5 o más con gol, o iguala su récord sin gol, de 2 o más. Un partido puede ser recomendado con 1 punto, y otro tener 4 sin serlo.</p>
        <h3>Qué cuenta como racha</h3>
        <p>Los partidos de la misma liga, en la temporada actual y la anterior, en casa y fuera. Gol en el primer tiempo es de cualquiera de los dos equipos.</p>
        <h3>Probabilidad estimada</h3>
        <p>Junta los partidos del local en casa y del visitante fuera, y los combina con la frecuencia de la liga, que pesa como 100 partidos. La cuota justa es 1 dividido esa probabilidad.</p>
      </section>
      <section className="rk-panel"><h3>Qué aportó cada parte</h3>
        <Wait of={perf} what="el rendimiento">{d => <ul className="rk-facts">
          <li>Todos los partidos: <b>{percent(d.total.all, 1)}</b></li><li>Recomendados: <b>{percent(d.total.recommended, 1)}</b></li>
          {d.reasons.map(r => <li key={r.key}>{r.key === 'racha' ? 'Algún equipo con 5 o más con gol' : 'Algún equipo en su récord sin gol'}: <b>{percent(r, 1)}</b> <small>{r.n.toLocaleString('es-CO')} partidos</small></li>)}
          {d.calibration.filter(c => c.from >= .75 && c.expected != null).map(c => <li key={c.from}>Estimación media de {decimal(100 * c.expected!, 1)} %: <b>{percent(c, 1)}</b> <small>{c.n.toLocaleString('es-CO')} partidos</small></li>)}
        </ul>}</Wait>
      </section>
      <section className="rk-panel"><h3>Datos disponibles</h3>
        <Wait of={leagues} what="las ligas">{d => <ul className="rk-facts">
          <li>Ligas: <b>{d.items.length}</b></li><li>Partidos guardados: <b>{d.matches.toLocaleString('es-CO')}</b></li><li>Con primer tiempo verificado: <b>{d.verified.toLocaleString('es-CO')}</b></li>
          <li>Última copia de una liga: <b>{fullDay(Math.max(...d.items.map(i => i.dataAt)))}</b></li><li>Quedan afuera {d.skipped.copas ?? 0} copas y {d.skipped.amistosos ?? 0} torneos amistosos.</li>
        </ul>}</Wait>
      </section>
    </div>
  );
}
