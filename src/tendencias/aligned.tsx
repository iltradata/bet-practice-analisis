// Tendencias alineadas confirmadas e indicador de la tabla 1 GOL PRIMER TIEMPO. No calcula nada propio: usa la misma base (buildPool) y las mismas
// coincidencias (fixtureCoincidences con CARD_COMBOS) que el aviso verde de las tarjetas de TENDENCIAS. No consulta a API-Football.
import { useEffect, useMemo } from 'react';
import type { LeagueHistory, StudioFixture } from '../studio/data';
import { streakGap, type HistoryReview } from '../studio/completeHistory';
import { buildTeamIndex, type TeamIndex } from '../studio/engine';
import { useAllSaved } from './data';
import { CARD_COMBOS, COMBO_WINDOW, buildPool, cardLabel, cardOrder, fixtureCoincidences, type Coincidence } from './ranking';

/** Nombres de las coincidencias alineadas de cada partido, en el orden de la tarjeta. Sin coincidencias confirmadas, el partido no está. */
export type AlignedMap = Map<number, string[]>;

/** Corte de la alineación: lo anterior al día del partido (hora de Colombia), y nunca después de este momento. */
export const alignmentRef = (date: string, now = Date.now()) => Math.min(now, Date.parse(`${date}T00:00:00-05:00`));

/**
 * ÚNICA fuente de las tendencias alineadas confirmadas: la usan el indicador de la tabla principal, el aviso de las tarjetas de
 * TENDENCIAS y el recuadro «Oponente alineado» de la evaluación. El cálculo es el de ranking.ts; acá solo se descarta lo que no se puede confirmar.
 */
export function alignmentReader(histories: readonly LeagueHistory[], reviews: ReadonlyMap<string, HistoryReview>, fixtures: readonly StudioFixture[], ref: number, now = Date.now()) {
  const pool = buildPool(histories, fixtures, ref);
  const leagues = new Map<number, { index: TeamIndex; seasons: number[] }>();
  /** Datos incompletos: falta la temporada del partido, un equipo no tiene ningún partido guardado, la evaluación muestra RACHA INCOMPLETA para algún equipo,
   *  o hay un partido sin resultado dentro de los últimos 10 que usa la alineación. */
  const unsure = (f: StudioFixture): boolean => {
    const league = f.league_id;
    if (league == null) return true;
    let l = leagues.get(league);
    if (!l) {
      const own = histories.filter(h => h.leagueId === league);
      leagues.set(league, l = { index: buildTeamIndex(own.flatMap(h => h.matches)), seasons: own.filter(h => h.matches.length).map(h => h.season) });
    }
    const { index, seasons } = l;
    if (f.league_season == null || !seasons.includes(f.league_season)) return true;
    const before = Math.min(Date.parse(f.date), now);
    const notes = seasons.map(s => reviews.get(`${league}:${s}`));
    return [f.home_team.id, f.away_team.id].some(id => {
      if (id == null) return true;
      const list = (index.get(id) ?? []).filter(m => m.t < before).sort((a, b) => b.t - a.t), since = list[COMBO_WINDOW - 1]?.t ?? -Infinity;
      if (!list.length) return true;
      return !!streakGap(list, id, before, notes) || notes.some(r => r?.gaps.some(g => g.teams.includes(id) && g.t < before && g.t > since));
    });
  };
  /** Coincidencias confirmadas, por relevancia. Vacía si no hay o si los datos están incompletos. */
  const confirmed = (f: StudioFixture): Coincidence[] => { const found = fixtureCoincidences(pool, f.id, CARD_COMBOS); return found.length && !unsure(f) ? cardOrder(found) : []; };
  return { confirmed, unsure };
}

export function alignedFixtures(items: readonly StudioFixture[], ...source: Parameters<typeof alignmentReader>): AlignedMap {
  const { confirmed } = alignmentReader(...source), out: AlignedMap = new Map();
  for (const f of items) { const c = confirmed(f); if (c.length) out.set(f.id, c.map(cardLabel)); }
  return out;
}

/** Partidos que no se pueden verificar: datos incompletos o sin la lista de su día guardada. No es lo mismo que no tener coincidencias. */
export function unverified(items: readonly StudioFixture[], ...source: Parameters<typeof alignmentReader>): Set<number> {
  const { unsure } = alignmentReader(...source), listed = new Set(source[2].map(f => f.id));
  return new Set(items.filter(f => !listed.has(f.id) || unsure(f)).map(f => f.id));
}
/** Los partidos tal como figuran en la lista guardada, que es lo que lee 1 GOL PRIMER TIEMPO (un favorito viejo puede no traer la temporada). */
export const asListed = (items: readonly StudioFixture[], listed: readonly StudioFixture[]) => { const byId = new Map(listed.map(f => [f.id, f])); return items.map(f => byId.get(f.id) ?? f); };

/** Lee lo guardado para los partidos de la fecha y entrega el resultado una vez. No dibuja nada. `onUnsure` (FAVORITOS): además, los que no se pueden verificar. */
export default function AlignedReader({ date, items, onReady, onUnsure }: { date: string; items: StudioFixture[]; onReady: (m: AlignedMap) => void; onUnsure?: (ids: Set<number>) => void }) {
  const leagues = useMemo(() => new Set(items.flatMap(f => f.league_id ?? [])), [items]);
  const saved = useAllSaved(date, true, leagues);
  useEffect(() => {
    if (saved.loading) return;
    // El mismo corte que la lista de partidos de TENDENCIAS: lo anterior a ese día (hora de Colombia).
    const list = onUnsure ? asListed(items, saved.fixtures) : items;
    onUnsure?.(saved.days.length && !saved.unsure ? unverified(list, saved.histories, saved.reviews, saved.fixtures, alignmentRef(date)) : new Set(items.map(f => f.id)));
    onReady(saved.days.length ? alignedFixtures(list, saved.histories, saved.reviews, saved.fixtures, alignmentRef(date)) : new Map());
  }, [saved.loading]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
