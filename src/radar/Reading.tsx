// RADAR DE CUOTAS: lectura a pedido y estado de cada partido leído. Cada botón dice lo que cuesta antes de usarse.
import { useState } from 'react';
import { MARKETS, type EventRef, type Identity, type MarketId } from './model';
import { ago, when } from './format';
import { findMarkets, listEvents, listPapiEvents, readOdds, readPapiOdds, type Competition, type Credits, type EventReading } from './source';

const credits = (n: number) => `${n} ${n === 1 ? 'crédito' : 'créditos'}`;

export function ReadPanel({ credits: saved, onRead }: { credits: Credits; onRead: () => void }) {
  const [list, setList] = useState<Competition[] | null>(null);
  const [competition, setCompetition] = useState('');
  const [event, setEvent] = useState('');
  const [found, setFound] = useState<{ cost: number } | null>(null);
  const [credit, setCredit] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const run = async (work: () => Promise<string | null>) => {
    setBusy(true); setNote(null);
    try { const text = await work(); if (text) setNote({ text }); } catch (e) { setNote({ text: (e as Error).message, bad: true }); }
    setBusy(false);
  };
  const open = () => run(async () => { const r = await listEvents(); setList(r.competitions); setCredit(r.credits); return null; });
  const search = () => run(async () => {
    const r = await findMarkets(event); setCredit(r.credits); setFound(r);
    return r.cost ? `Mercados de jugador: ${r.cost}. Casas: ${[...new Set(Object.values(r.markets).flat())].length}.` : 'Ninguna casa publica todavía mercados de jugador para este partido.';
  });
  const read = () => run(async () => {
    const r = await readOdds(event); setCredit(r.credits); onRead();
    return r.read.length ? `Lectura guardada. Costó ${credits(r.credits.last ?? 0)}.` : 'Este partido se leyó hace menos de 10 minutos: no se gastaron créditos.';
  });
  const current = list?.find(c => c.key === competition);
  return (
    <section className="rq-read" aria-label="Leer cuotas">
      {!list ? <button type="button" className="rq-clear" disabled={busy} onClick={open}>{busy ? 'Buscando…' : 'Leer un partido'}</button> : <>
        <label><span>Competición</span><select value={competition} disabled={busy} onChange={e => { setCompetition(e.target.value); setEvent(''); setFound(null); setNote(null); }}><option value="">Elegir</option>{list.map(c => <option key={c.key} value={c.key} disabled={!c.events.length}>{c.name}{c.events.length ? '' : ' (sin partidos)'}</option>)}</select></label>
        <label className="wide"><span>Partido</span><select value={event} disabled={busy || !current} onChange={e => { setEvent(e.target.value); setFound(null); setNote(null); }}><option value="">Elegir</option>{current?.events.map(e => <option key={e.id} value={e.id}>{when(e.kickoff)} · {e.home} – {e.away}</option>)}</select></label>
        {found?.cost ? <button type="button" className="rq-go" disabled={busy} onClick={read}>{busy ? 'Leyendo…' : `Leer cuotas · hasta ${credits(found.cost)}`}</button>
          : <button type="button" className="rq-go" disabled={busy || !event || !!found} onClick={search}>{busy ? 'Buscando…' : 'Buscar mercados · hasta 1 crédito'}</button>}
      </>}
      <p role="status" className={note?.bad ? 'bad' : undefined}>{busy ? 'Consultando al proveedor…' : note?.text ?? `Quedan ${credits(credit.available)} del tope de este mes. No hay consultas automáticas.`}</p>
    </section>
  );
}

const requests = (n: number) => `${n} ${n === 1 ? 'solicitud' : 'solicitudes'}`;
/** Lectura con OddsPapi: 1 solicitud por el listado y 1 por partido, con todas las casas a la vez. */
export function OddsPapiPanel({ credits: saved, onRead }: { credits: Credits; onRead: () => void }) {
  const [list, setList] = useState<EventRef[] | null>(null);
  const [event, setEvent] = useState('');
  const [credit, setCredit] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const run = async (work: () => Promise<string | null>) => {
    setBusy(true); setNote(null);
    try { const text = await work(); if (text) setNote({ text }); } catch (e) { setNote({ text: (e as Error).message, bad: true }); }
    setBusy(false);
  };
  const open = () => run(async () => { const r = await listPapiEvents(); setList(r.events); setCredit(r.credits); return r.events.length ? null : 'No hay partidos próximos con cuotas en las competiciones del RADAR.'; });
  const read = () => run(async () => {
    const r = await readPapiOdds(event); setCredit(r.credits); onRead();
    return r.read ? 'Lectura guardada. Costó 1 solicitud.' : 'Este partido se leyó hace menos de 10 minutos: no se gastaron solicitudes.';
  });
  return (
    <section className="rq-read" aria-label="Leer cuotas con OddsPapi">
      {!list ? <button type="button" className="rq-clear" disabled={busy} onClick={open}>{busy ? 'Buscando…' : 'Buscar partidos en OddsPapi · hasta 1 solicitud'}</button> : <>
        <label className="wide"><span>Partido</span><select value={event} disabled={busy} onChange={e => { setEvent(e.target.value); setNote(null); }}><option value="">Elegir</option>{list.map(e => <option key={e.id} value={e.id}>{when(e.kickoff)} · {e.competition} · {e.home} – {e.away}</option>)}</select></label>
        <button type="button" className="rq-go" disabled={busy || !event} onClick={read}>{busy ? 'Leyendo…' : 'Leer cuotas · 1 solicitud'}</button>
      </>}
      <p role="status" className={note?.bad ? 'bad' : undefined}>{busy ? 'Consultando a OddsPapi…' : note?.text ?? `OddsPapi: quedan ${requests(credit.available)} del tope de este mes.`}</p>
    </section>
  );
}

const pinnacleText = (n: number | null | undefined) => (n === undefined ? '' : n === null ? ' Pinnacle no figura en este partido.' : n ? ` Pinnacle trae ${n} cuotas de jugador.` : ' Pinnacle cubre el partido, pero sin mercados de jugador.');

const STATUS: [Identity, string][] = [['confirmada', 'con identidad confirmada'], ['probable', 'probables'], ['ambigua', 'ambiguas'], ['sin-correspondencia', 'sin correspondencia']];
function identityText(e: EventReading): string {
  const discarded = Object.values(e.excluded).reduce((a, b) => a + b, 0), out = e.unresolved.map(u => u.name);
  return `${e.players} jugadores: ${STATUS.filter(([k]) => e.identities[k]).map(([k, label]) => `${e.identities[k]} ${label}`).join(', ')}.`
    + (out.length ? ` Sin usar en las vistas: ${out.slice(0, 6).join(', ')}${out.length > 6 ? ` y ${out.length - 6} más` : ''}.` : '')
    + (discarded ? ` ${discarded} ${discarded === 1 ? 'diferencia descartada' : 'diferencias descartadas'} por identidad.` : '');
}

export function ReadEvents({ events, now }: { events: EventReading[]; now: number }) {
  if (!events.length) return null;
  return (
    <section className="rq-panel">
      <h3>Partidos leídos</h3>
      {events.map(e => (
        <div className="rq-event" key={e.id}>
          <p><b>{e.home} – {e.away}</b><small>{e.competition} · {when(e.kickoff)}</small></p>
          <ul className="rq-contents">{MARKETS.filter(([id]) => e.markets[id as MarketId]).map(([id, label]) => <li key={id}>{label}: {e.markets[id]!.join(', ')}</li>)}</ul>
          <p className="rq-sub end">
            {e.providers?.length ? `${e.providers.join(' y ')}: ` : ''}{e.quotes} cuotas. {ago(e.readAt, now)}. {e.previousAt ? `Desde la lectura anterior (${when(e.previousAt)}) cambiaron ${e.moved} de ${e.comparable} cuotas comparables.` : 'Una sola lectura: todavía no se puede ver el movimiento.'}
            {e.dropped > 0 && ` ${e.dropped} cuotas incompletas descartadas.`}
            {!!e.inactive && ` ${e.inactive} cuotas marcadas inactivas por el proveedor, sin usar.`}
            {!!e.exchange && ` ${e.exchange} cuotas de bolsas de intercambio, fuera de la comparación.`}
            {e.providers?.includes('OddsPapi') && pinnacleText(e.pinnacle)}
            {e.sameFeed.map(g => ` ${g.join(' y ')} publican las mismas cuotas y cuentan como una sola referencia.`)}
            {e.fixtureId == null ? ' Sin relacionar con el partido de API-Football.' : ' Relacionado con el partido de API-Football.'}
          </p>
          <p className="rq-sub end">{identityText(e)}</p>
        </div>
      ))}
    </section>
  );
}
