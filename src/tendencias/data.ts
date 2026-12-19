// Lectura de datos del módulo TENDENCIAS. Solo lo que ya está guardado (este navegador o la copia central del servidor).
// A propósito no importa ninguna función que consulte a API-Football: ni loadFixtures, ni loadScanner, ni loadHistory.
import { useEffect, useMemo, useState } from 'react';
import type { RealAnalysis } from '../realApi';
import { centralFixtures, loadLeagues, savedFixtures, savedScanners, useHistories, type StudioFixture } from '../studio/data';
import { competitionSeasons } from '../studio/prematch';
import { centralPaused } from '../studio/central';
import { dateKey, shiftDate } from '../studio/ui';

export type SavedDay = { date: string; items: StudioFixture[]; updatedAt: string | null; loading: boolean };
/** Lista guardada de una fecha. Si nadie la abrió nunca, queda vacía: no se pide. */
/** Sin fecha (`null`) no lee nada: sirve para el día de un partido que ya está en la lista. */
export function useSavedDay(date: string | null): SavedDay {
  const [day, setDay] = useState<SavedDay>({ date: date ?? '', items: [], updatedAt: null, loading: !!date });
  useEffect(() => {
    if (!date) return;
    let alive = true;
    const show = (d: { items: StudioFixture[]; updatedAt: string } | null, loading: boolean) => { if (alive) setDay({ date, items: d?.items ?? [], updatedAt: d?.updatedAt ?? null, loading }); };
    show(null, true);
    void (async () => {
      const own = await savedFixtures(date).catch(() => null);
      if (own && !own.old) return show(own, false);
      if (own) show(own, true);
      show(await centralFixtures(date, own?.updatedAt).catch(() => null) ?? own, false);
    })();
    return () => { alive = false; };
  }, [date]);
  if (!date) return { date: '', items: [], updatedAt: null, loading: false };
  return day.date === date ? day : { date, items: [], updatedAt: null, loading: true };
}

/** Históricos guardados de la competición del partido. `never`: jamás consulta al proveedor. */
export function useCompetition(fx: StudioFixture) {
  const [kind, setKind] = useState<'league' | 'cup' | null>(null);
  useEffect(() => {
    let alive = true;
    loadLeagues('only').then(ls => ls.find(l => l.id === fx.league_id)?.type).catch(() => null)
      .then(type => { if (alive) setKind(String(type ?? '').toLowerCase() === 'cup' ? 'cup' : 'league'); });
    return () => { alive = false; };
  }, [fx.league_id]);
  const keys = useMemo(() => (fx.league_id == null || fx.league_season == null || !kind ? []
    : competitionSeasons(fx.league_season, kind).map(season => ({ leagueId: fx.league_id as number, season }))), [fx.league_id, fx.league_season, kind]);
  const hist = useHistories(keys, 'never');
  const saved = keys.map(k => ({ ...k, h: hist.histories.get(`${k.leagueId}:${k.season}`) }));
  const ready = saved.filter(s => s.h);
  const reviews = useMemo(() => keys.map(k => hist.reviews.get(`${k.leagueId}:${k.season}`)), [keys, hist.reviews]);
  return {
    /** Revisión de cada temporada: qué partido reciente falta o no tiene HT verificable. */
    reviews,
    /** Temporadas guardadas y todas sus revisiones, para las tendencias alineadas. */
    histories: useMemo(() => keys.flatMap(k => hist.histories.get(`${k.leagueId}:${k.season}`) ?? []), [keys, hist.histories]), notes: hist.reviews,
    kind, matches: hist.matches, loading: !kind || hist.pending > 0 || keys.some(k => !hist.status.has(`${k.leagueId}:${k.season}`)),
    seasons: ready.map(s => s.season), missing: hist.pending ? [] : saved.filter(s => !s.h).map(s => s.season),
    /** Fecha de la copia de la temporada del partido: los partidos jugados después todavía no están. */
    savedAt: ready.find(s => s.season === fx.league_season)?.h?.savedAt ?? null,
  };
}

/** Análisis guardado del Escáner de ese partido, si existe. No lo calcula. */
export function useSavedAnalysis(fixtureId: number, wanted: boolean) {
  const [state, setState] = useState<{ id: number; a: RealAnalysis | null; loading: boolean }>({ id: 0, a: null, loading: true });
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    savedScanners([fixtureId]).then(m => m.get(fixtureId)?.data ?? null).catch(() => null)
      .then(a => { if (alive) setState({ id: fixtureId, a, loading: false }); });
    return () => { alive = false; };
  }, [fixtureId, wanted]);
  return state.id === fixtureId ? state : { id: fixtureId, a: null, loading: wanted };
}

// ---------- todas las competiciones guardadas (clasificaciones) ----------
/** Días de listas guardadas que se miran alrededor de la fecha: hacia atrás deciden qué competiciones están activas; hacia adelante, el próximo partido. */
export const DAYS_BACK = 14;
export const DAYS_AHEAD = 7;
async function readDay(date: string) {
  const own = await savedFixtures(date).catch(() => null);
  // De un día que ya pasó alcanza con la lista propia: acá solo importa qué competiciones se jugaron.
  return own && (!own.old || date < dateKey()) ? own : await centralFixtures(date, own?.updatedAt).catch(() => null) ?? own;
}
type Lists = { center: string; /** La copia central no respondió. */ unsure: boolean; fixtures: StudioFixture[]; days: string[]; keys: { leagueId: number; season: number }[] };
async function readLists(center: string): Promise<Lists> {
  const dates = Array.from({ length: DAYS_BACK + DAYS_AHEAD + 1 }, (_, i) => shiftDate(center, i - DAYS_BACK));
  const found: { date: string; items: StudioFixture[]; at: number }[] = [];
  const queue = [...dates];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let d = queue.shift(); d; d = queue.shift()) { const x = await readDay(d); if (x) found.push({ date: d, items: x.items, at: Date.parse(x.updatedAt) || 0 }); }
  }));
  // Un partido reprogramado figura en dos fechas: vale la lista guardada más recientemente.
  const byId = new Map<number, StudioFixture>();
  for (const d of found.sort((a, b) => a.at - b.at)) for (const f of d.items) byId.set(f.id, f);
  const cups = new Set((await loadLeagues('only').catch(() => [])).filter(l => String(l.type ?? '').toLowerCase() === 'cup').map(l => l.id));
  const seasons = new Map<number, number>();
  for (const f of byId.values()) if (f.league_id != null && f.league_season != null) seasons.set(f.league_id, Math.max(f.league_season, seasons.get(f.league_id) ?? 0));
  return { center, unsure: centralPaused(), fixtures: [...byId.values()], days: found.map(d => d.date).sort(),
    // Las mismas temporadas que usa el análisis de un partido: así los dos muestran el mismo número.
    keys: [...seasons].flatMap(([leagueId, s]) => competitionSeasons(s, cups.has(leagueId) ? 'cup' : 'league').map(season => ({ leagueId, season }))) };
}
const CHUNK = 200;
const NONE: { leagueId: number; season: number }[] = [];
/** Listas e históricos guardados alrededor de `center`. `wanted` en falso no lee nada. Jamás consulta al proveedor. */
/** `only`: limita los históricos a esas competiciones (cada una se calcula por separado, el resultado de un partido es el mismo). */
export function useAllSaved(center: string, wanted: boolean, only?: ReadonlySet<number>) {
  const [lists, setLists] = useState<Lists | null>(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    void readLists(center).then(l => { if (alive) { setLists(l); setStep(0); } });
    return () => { alive = false; };
  }, [center, wanted]);
  const current = lists?.center === center ? lists : null;
  const all = useMemo(() => (current && only ? current.keys.filter(k => only.has(k.leagueId)) : current?.keys ?? NONE), [current, only]);
  const keys = useMemo(() => all.slice(step * CHUNK, (step + 1) * CHUNK), [all, step]);
  const hist = useHistories(keys, 'never'); // de a tramos: conserva lo ya leído
  const read = keys.length > 0 && !hist.pending && keys.every(k => hist.status.has(`${k.leagueId}:${k.season}`));
  useEffect(() => { if (read) setStep(s => s + 1); }, [read, step]);
  const done = !!current && step * CHUNK >= all.length;
  const histories = useMemo(() => (done ? all.flatMap(k => hist.histories.get(`${k.leagueId}:${k.season}`) ?? []) : []), [done, all, hist.histories]);
  const unsure = useMemo(() => done && ((current?.unsure ?? false) || centralPaused()), [done, current]);
  return { unsure, loading: wanted && !done, read: Math.min(step * CHUNK, all.length), total: all.length, histories, reviews: hist.reviews, fixtures: current?.fixtures ?? [], days: current?.days ?? [] };
}
