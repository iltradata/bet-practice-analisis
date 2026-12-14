import { memo, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { StudioFixture } from '../data';
import { MARKETS, MARKET_BY_ID, bookOddsFor } from '../engine';
import { useStudio } from '../store';
import { Logo, Modal, num, odd } from '../ui';
import type { RealOdds } from '../../realApi';

export const CountryStrip = memo(function CountryStrip({ fixtures, active, onPick, compact = false }: { fixtures: StudioFixture[]; active?: string | null; onPick: (country: string) => void; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const countries = useMemo(() => {
    const map = new Map<string, { name: string; flag: string | null; count: number }>();
    for (const f of fixtures) {
      const name = f.country ?? 'World';
      const c = map.get(name) ?? { name, flag: f.country_flag ?? null, count: 0 };
      c.count++;
      map.set(name, c);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [fixtures]);
  const scroll = (d: number) => ref.current?.scrollBy({ left: d * 320, behavior: 'smooth' });
  if (!countries.length) return null;
  return (
    <div className={`st-strip${compact ? ' compact' : ''}`}>
      <button type="button" className="st-icon" aria-label="Anteriores" onClick={() => scroll(-1)}><ChevronLeft size={16} /></button>
      <div ref={ref} className="st-strip-track">
        {countries.map(c => (
          <button type="button" key={c.name} className={active === c.name ? 'on' : ''} onClick={() => onPick(c.name)} title={c.name}>
            <Logo src={c.flag} alt={c.name} size={20} />
            <span>{c.name}</span>
            <b>{c.count}</b>
          </button>
        ))}
      </div>
      <button type="button" className="st-icon" aria-label="Siguientes" onClick={() => scroll(1)}><ChevronRight size={16} /></button>
    </div>
  );
});

export function PpgBadge({ value }: { value: number | null }) {
  if (value == null) return <span className="st-ppg none" title="PPG sin muestra">—</span>;
  const cls = value >= 2 ? 'good' : value >= 1.3 ? 'mid' : 'bad';
  return <span className={`st-ppg ${cls}`} title="Puntos por partido (muestra del perfil)">{num(value)}</span>;
}

/** Registro de una apuesta de práctica en Mis partidos (cuota y casa elegidas por el usuario). */
export function BetDialog({ fixture, odds, defaultMarket, onClose }: { fixture: StudioFixture; odds: RealOdds | null; defaultMarket?: string; onClose: () => void }) {
  const { addBet, notify } = useStudio();
  const [marketId, setMarketId] = useState(defaultMarket ?? 'home_win');
  const market = MARKET_BY_ID.get(marketId)!;
  const offers = bookOddsFor(odds, market);
  const [bookmaker, setBookmaker] = useState(offers[0]?.bookmaker ?? '');
  const [price, setPrice] = useState(offers[0] ? String(offers[0].odd) : '');
  const [stake, setStake] = useState('1');
  const priceNum = Number(price.replace(',', '.'));
  const stakeNum = Number(stake.replace(',', '.'));
  const valid = priceNum > 1 && priceNum < 1000 && stakeNum > 0 && stakeNum < 1_000_000;
  return (
    <Modal title="Registrar en Mis partidos" onClose={onClose}>
      <p className="st-hint">{fixture.home_team.name} vs {fixture.away_team.name} · {fixture.competition}</p>
      <div className="st-form-grid">
        <label>Mercado
          <select value={marketId} onChange={e => {
            setMarketId(e.target.value);
            const o = bookOddsFor(odds, MARKET_BY_ID.get(e.target.value)!)[0];
            setBookmaker(o?.bookmaker ?? ''); setPrice(o ? String(o.odd) : '');
          }}>
            {MARKETS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
        <label>Casa
          <input list="bp-bookmakers" value={bookmaker} onChange={e => setBookmaker(e.target.value)} placeholder="Casa de apuestas" />
          <datalist id="bp-bookmakers">{offers.map(o => <option key={o.bookmaker} value={o.bookmaker}>{odd(o.odd)}</option>)}</datalist>
        </label>
        <label>Cuota<input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="1.85" /></label>
        <label>Importe<input inputMode="decimal" value={stake} onChange={e => setStake(e.target.value)} /></label>
      </div>
      {!offers.length && <p className="st-hint">Sin cuota del proveedor para este mercado: ingrésala manualmente.</p>}
      <div className="st-row end">
        <button type="button" className="st-btn ghost" onClick={onClose}>Cancelar</button>
        <button type="button" className="st-btn primary" disabled={!valid} onClick={() => {
          addBet({
            fixtureId: fixture.id, marketId, marketLabel: market.label, home: fixture.home_team.name, away: fixture.away_team.name,
            league: fixture.competition, country: fixture.country ?? undefined, kickoff: fixture.date, bookmaker: bookmaker || 'Manual',
            odds: priceNum, stake: stakeNum, createdAt: new Date().toISOString(), status: 'pending', source: 'real',
          });
          notify('Registrado en Mis partidos');
          onClose();
        }}>Guardar</button>
      </div>
    </Modal>
  );
}

export function TeamCell({ name, logo, ppg, showPpg }: { name: string; logo: string | null; ppg: number | null; showPpg: boolean }) {
  return (
    <div className="st-team">
      <Logo src={logo} alt={name} />
      <span>{name}</span>
      {showPpg && <PpgBadge value={ppg} />}
    </div>
  );
}
