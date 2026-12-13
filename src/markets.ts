import type { HistoricalMatch } from './domain';

export type Market = { id: string; label: string; category: string; test: (match: HistoricalMatch) => boolean };
export type StreakDefinition = {
  id: string;
  label: string;
  marketId: string;
  testTeam?: (match: HistoricalMatch, team: string) => boolean;
};

const total = (m: HistoricalMatch, half: 'ft' | 'ht' | '2h') =>
  half === 'ft' ? m.homeFt + m.awayFt : half === 'ht' ? m.homeHt + m.awayHt : m.homeFt + m.awayFt - m.homeHt - m.awayHt;

const goals = (m: HistoricalMatch, half: 'ft' | 'ht' | '2h', side: 'home' | 'away') => {
  const full = side === 'home' ? m.homeFt : m.awayFt;
  return half === 'ft'
    ? full
    : half === 'ht'
      ? side === 'home'
        ? m.homeHt
        : m.awayHt
      : full - (side === 'home' ? m.homeHt : m.awayHt);
};

const result = (m: HistoricalMatch, half: 'ft' | 'ht' | '2h') => {
  const homeGoals = goals(m, half, 'home');
  const awayGoals = goals(m, half, 'away');
  return homeGoals > awayGoals ? 'H' : homeGoals < awayGoals ? 'A' : 'D';
};

const add = (items: Market[], id: string, label: string, category: string, test: (match: HistoricalMatch) => boolean) =>
  items.push({ id, label, category, test });

const markets: Market[] = [];

for (const half of ['ft', 'ht', '2h'] as const) {
  const suffix = half === 'ft' ? 'FT' : half === 'ht' ? '1T' : '2T';
  for (const [code, prefix, label] of [
    ['H', 'home', 'Local'],
    ['D', 'draw', 'Empate'],
    ['A', 'away', 'Visitante'],
  ] as const) {
    add(markets, `${prefix}_${half}`, `${label} ${suffix}`, 'Resultado', m => result(m, half) === code);
  }
}

for (const [id, label, test] of [
  ['double_1x', 'Doble oportunidad 1X', (m: HistoricalMatch) => result(m, 'ft') !== 'A'],
  ['double_x2', 'Doble oportunidad X2', (m: HistoricalMatch) => result(m, 'ft') !== 'H'],
  ['double_12', 'Doble oportunidad 12', (m: HistoricalMatch) => result(m, 'ft') !== 'D'],
] as const) {
  add(markets, id, label, 'Resultado', test);
}

for (const half of ['ft', 'ht'] as const) {
  const suffix = half === 'ft' ? 'FT' : '1T';
  const max = half === 'ft' ? 7.5 : 2.5;
  for (let line = 0.5; line <= max; line += 1) {
    const key = String(line).replace('.', '');
    add(markets, `over${key}_${half}`, `Más de ${line} goles ${suffix}`, 'Goles', m => total(m, half) > line);
    add(markets, `under${key}_${half}`, `Menos de ${line} goles ${suffix}`, 'Goles', m => total(m, half) < line);
  }
}

add(markets, 'over05_2h', 'Más de 0.5 goles 2T', 'Goles', m => total(m, '2h') > 0.5);
add(markets, 'under05_2h', 'Menos de 0.5 goles 2T', 'Goles', m => total(m, '2h') < 0.5);
add(markets, 'over15_2h', 'Más de 1.5 goles 2T', 'Goles', m => total(m, '2h') > 1.5);
add(markets, 'under15_2h', 'Menos de 1.5 goles 2T', 'Goles', m => total(m, '2h') < 1.5);
add(markets, 'btts_yes', 'Ambos equipos marcan · Sí', 'Goles', m => m.homeFt > 0 && m.awayFt > 0);
add(markets, 'btts_no', 'Ambos equipos marcan · No', 'Goles', m => m.homeFt === 0 || m.awayFt === 0);
add(markets, 'odd_total', 'Goles totales impar', 'Marcador', m => total(m, 'ft') % 2 === 1);
add(markets, 'even_total', 'Goles totales par', 'Marcador', m => total(m, 'ft') % 2 === 0);

for (const [key, label, test] of [
  ['home', 'Local', (m: HistoricalMatch) => m.homeCorners > m.awayCorners],
  ['draw', 'Empate', (m: HistoricalMatch) => m.homeCorners === m.awayCorners],
  ['away', 'Visitante', (m: HistoricalMatch) => m.awayCorners > m.homeCorners],
] as const) {
  add(markets, `corners_1x2_${key}`, `1X2 córners · ${label}`, 'Corners', test);
}

for (let line = 7.5; line <= 12.5; line += 1) {
  const key = String(line).replace('.', '');
  add(markets, `corners_over${key}`, `Más de ${line} córners`, 'Corners', m => m.homeCorners + m.awayCorners > line);
  add(markets, `corners_under${key}`, `Menos de ${line} córners`, 'Corners', m => m.homeCorners + m.awayCorners < line);
}

for (const [resultCode, resultLabel] of [
  ['H', 'Local'],
  ['D', 'Empate'],
  ['A', 'Visitante'],
] as const) {
  for (const [goalsKey, goalsLabel, test] of [
    ['over', 'Más de 2.5 goles', (m: HistoricalMatch) => total(m, 'ft') > 2.5],
    ['under', 'Menos de 2.5 goles', (m: HistoricalMatch) => total(m, 'ft') < 2.5],
  ] as const) {
    add(markets, `${resultCode.toLowerCase()}_${goalsKey}25_ft`, `${resultLabel} y ${goalsLabel} FT`, 'Marcador', m => result(m, 'ft') === resultCode && test(m));
  }
}

for (const ht of ['H', 'D', 'A'] as const) {
  for (const ft of ['H', 'D', 'A'] as const) {
    const name = (code: string) => (code === 'H' ? 'L' : code === 'A' ? 'V' : 'E');
    add(markets, `htft_${ht}${ft}`, `HT/FT ${name(ht)}/${name(ft)}`, 'Resultado', m => result(m, 'ht') === ht && result(m, 'ft') === ft);
  }
}

add(markets, 'half_more_ht', 'Mitad con más goles · 1T', 'Goles', m => total(m, 'ht') > total(m, '2h'));
add(markets, 'half_more_equal', 'Mitades con igual cantidad de goles', 'Goles', m => total(m, 'ht') === total(m, '2h'));
add(markets, 'half_more_2h', 'Mitad con más goles · 2T', 'Goles', m => total(m, '2h') > total(m, 'ht'));

for (let h = 0; h <= 3; h++) {
  for (let a = 0; a <= 3; a++) {
    add(markets, `score_ft_${h}${a}`, `Marcador FT ${h}-${a}`, 'Marcador', m => m.homeFt === h && m.awayFt === a);
    add(markets, `score_ht_${h}${a}`, `Marcador HT ${h}-${a}`, 'Marcador', m => m.homeHt === h && m.awayHt === a);
  }
}

add(markets, 'home_clean_sheet', 'Valla invicta · Local', 'Equipo', m => m.awayFt === 0);
add(markets, 'away_clean_sheet', 'Valla invicta · Visitante', 'Equipo', m => m.homeFt === 0);
add(markets, 'home_scores_each_half', 'Local marca en ambos tiempos', 'Equipo', m => m.homeHt > 0 && m.homeFt > m.homeHt);
add(markets, 'away_scores_each_half', 'Visitante marca en ambos tiempos', 'Equipo', m => m.awayHt > 0 && m.awayFt > m.awayHt);

for (const count of [2, 3, 4, 5, 6]) {
  add(markets, `home_${count}_goals`, `Local marca ${count}+ goles`, 'Equipo', m => m.homeFt >= count);
  add(markets, `away_${count}_goals`, `Visitante marca ${count}+ goles`, 'Equipo', m => m.awayFt >= count);
}

add(markets, 'home_win_no_concede', 'Local gana sin recibir goles', 'Equipo', m => m.homeFt > m.awayFt && m.awayFt === 0);
add(markets, 'away_win_no_concede', 'Visitante gana sin recibir goles', 'Equipo', m => m.awayFt > m.homeFt && m.homeFt === 0);
add(markets, 'home_win_both_halves', 'Local gana ambos tiempos', 'Equipo', m => result(m, 'ht') === 'H' && result(m, '2h') === 'H');
add(markets, 'away_win_both_halves', 'Visitante gana ambos tiempos', 'Equipo', m => result(m, 'ht') === 'A' && result(m, '2h') === 'A');
add(markets, 'home_win_either_half', 'Local gana algún tiempo', 'Equipo', m => result(m, 'ht') === 'H' || result(m, '2h') === 'H');
add(markets, 'away_win_either_half', 'Visitante gana algún tiempo', 'Equipo', m => result(m, 'ht') === 'A' || result(m, '2h') === 'A');
add(markets, 'no_draw_ft', 'Partido sin empate FT', 'Resultado', m => result(m, 'ft') !== 'D');
add(markets, 'home_unbeaten', 'Local sin perder', 'Resultado', m => result(m, 'ft') !== 'A');
add(markets, 'away_unbeaten', 'Visitante sin perder', 'Resultado', m => result(m, 'ft') !== 'H');

const goalMinutes = (m: HistoricalMatch) => [...(m.homeGoalMinutes ?? []), ...(m.awayGoalMinutes ?? [])].sort((a, b) => a - b);

add(markets, 'last_goal_none', 'Último gol · Sin goles', 'Minuto de gol', m => goalMinutes(m).length === 0);
add(markets, 'last_goal_home', 'Último gol · Local', 'Minuto de gol', m => {
  const homeLast = Math.max(...(m.homeGoalMinutes ?? []), -1);
  const awayLast = Math.max(...(m.awayGoalMinutes ?? []), -1);
  return Math.max(homeLast, awayLast) >= 0 && homeLast > awayLast;
});
add(markets, 'last_goal_away', 'Último gol · Visitante', 'Minuto de gol', m => {
  const homeLast = Math.max(...(m.homeGoalMinutes ?? []), -1);
  const awayLast = Math.max(...(m.awayGoalMinutes ?? []), -1);
  return Math.max(homeLast, awayLast) >= 0 && awayLast > homeLast;
});

for (let start = 0; start < 90; start += 10) {
  const end = start + 10;
  const label = `${start + (start === 0 ? 0 : 1)}–${end} min`;
  add(markets, `first_goal_${start}_${end}`, `Primer gol · ${label}`, 'Minuto de gol', m => {
    const first = goalMinutes(m)[0];
    return first != null && first >= start && first <= end;
  });
}
add(markets, 'first_goal_91', 'Primer gol · Sin goles', 'Minuto de gol', m => goalMinutes(m).length === 0);

export { markets };
export const popularMarketIds = ['over05_ht', 'over15_ht', 'btts_yes', 'over25_ft', 'corners_over85'];
export const marketById = (id: string) => markets.find(m => m.id === id);
export const marketOutcome = (id: string, match: HistoricalMatch) => marketById(id)?.test(match) ?? false;

export const statisticDefinitions = [
  { id: 'goals_total', label: 'Goles totales', get: (m: HistoricalMatch) => m.homeFt + m.awayFt },
  { id: 'goals_for', label: 'Goles a favor', get: (m: HistoricalMatch, team: string) => (team === m.home ? m.homeFt : m.awayFt) },
  { id: 'goals_against', label: 'Goles en contra', get: (m: HistoricalMatch, team: string) => (team === m.home ? m.awayFt : m.homeFt) },
  { id: 'corners', label: 'Corners', get: (m: HistoricalMatch, team: string) => (team === m.home ? m.homeCorners : m.awayCorners) },
  { id: 'shots', label: 'Tiros totales', get: (m: HistoricalMatch, team: string) => (team === m.home ? m.homeShots : m.awayShots) },
  { id: 'shots_target', label: 'Tiros al arco', get: (m: HistoricalMatch, team: string) => (team === m.home ? m.homeSot : m.awaySot) },
  { id: 'dangerous', label: 'Ataques peligrosos', get: (m: HistoricalMatch, team: string) => (team === m.home ? m.homeDangerous : m.awayDangerous) },
  { id: 'yellow', label: 'Tarjetas amarillas', get: (m: HistoricalMatch, team: string) => (team === m.home ? m.homeYellow : m.awayYellow) },
];

const teamHalfSide = (m: HistoricalMatch, team: string, half: 'ft' | 'ht' | '2h') => {
  const side: 'home' | 'away' = m.home === team ? 'home' : 'away';
  const opp: 'home' | 'away' = side === 'home' ? 'away' : 'home';
  return {
    gf: goals(m, half, side),
    ga: goals(m, half, opp),
  };
};

const teamStreakDefinitions: StreakDefinition[] = [
  {
    id: 'team_win_ft',
    label: 'Equipo gana FT',
    marketId: 'team_win_ft',
    testTeam: (m, team) => {
      const { gf, ga } = teamHalfSide(m, team, 'ft');
      return gf > ga;
    },
  },
  {
    id: 'team_unbeaten',
    label: 'Equipo sin perder FT',
    marketId: 'team_unbeaten',
    testTeam: (m, team) => {
      const { gf, ga } = teamHalfSide(m, team, 'ft');
      return gf >= ga;
    },
  },
  {
    id: 'team_draw_ft',
    label: 'Equipo empata FT',
    marketId: 'team_draw_ft',
    testTeam: (m, team) => {
      const { gf, ga } = teamHalfSide(m, team, 'ft');
      return gf === ga;
    },
  },
  {
    id: 'team_loss_ft',
    label: 'Equipo pierde FT',
    marketId: 'team_loss_ft',
    testTeam: (m, team) => {
      const { gf, ga } = teamHalfSide(m, team, 'ft');
      return gf < ga;
    },
  },
  {
    id: 'team_win_ht',
    label: 'Equipo gana 1T',
    marketId: 'team_win_ht',
    testTeam: (m, team) => {
      const { gf, ga } = teamHalfSide(m, team, 'ht');
      return gf > ga;
    },
  },
  {
    id: 'team_win_2h',
    label: 'Equipo gana 2T',
    marketId: 'team_win_2h',
    testTeam: (m, team) => {
      const { gf, ga } = teamHalfSide(m, team, '2h');
      return gf > ga;
    },
  },
  {
    id: 'team_clean_sheet',
    label: 'Valla invicta del equipo',
    marketId: 'team_clean_sheet',
    testTeam: (m, team) => {
      const { ga } = teamHalfSide(m, team, 'ft');
      return ga === 0;
    },
  },
  {
    id: 'team_concedes',
    label: 'Equipo recibe gol',
    marketId: 'team_concedes',
    testTeam: (m, team) => {
      const { ga } = teamHalfSide(m, team, 'ft');
      return ga > 0;
    },
  },
  {
    id: 'team_win_no_concede',
    label: 'Gana sin recibir gol',
    marketId: 'team_win_no_concede',
    testTeam: (m, team) => {
      const { gf, ga } = teamHalfSide(m, team, 'ft');
      return gf > ga && ga === 0;
    },
  },
  {
    id: 'team_scores_ft',
    label: 'Equipo marca 1+ gol FT',
    marketId: 'team_scores_ft',
    testTeam: (m, team) => {
      const { gf } = teamHalfSide(m, team, 'ft');
      return gf > 0;
    },
  },
  {
    id: 'team_scores_each_half',
    label: 'Marca en ambos tiempos',
    marketId: 'team_scores_each_half',
    testTeam: (m, team) => {
      const ht = teamHalfSide(m, team, 'ht');
      const h2 = teamHalfSide(m, team, '2h');
      return ht.gf > 0 && h2.gf > 0;
    },
  },
];

const neutralMatchStreaks: StreakDefinition[] = markets
  .filter(
    m =>
      /^(over|under)(05|15|25|35|45)_(ft|ht)$/.test(m.id) ||
      ['draw_ft', 'draw_ht', 'draw_2h', 'btts_yes', 'btts_no', 'no_draw_ft'].includes(m.id),
  )
  .map(m => ({ id: m.id, label: m.label, marketId: m.id }));

export const streakDefinitions: StreakDefinition[] = [...teamStreakDefinitions, ...neutralMatchStreaks];

const sideMirrorMap: Record<string, string> = {
  home_ft: 'away_ft',
  away_ft: 'home_ft',
  home_ht: 'away_ht',
  away_ht: 'home_ht',
  home_2h: 'away_2h',
  away_2h: 'home_2h',
  home_clean_sheet: 'away_clean_sheet',
  away_clean_sheet: 'home_clean_sheet',
  home_win_no_concede: 'away_win_no_concede',
  away_win_no_concede: 'home_win_no_concede',
  home_unbeaten: 'away_unbeaten',
  away_unbeaten: 'home_unbeaten',
  home_scores_each_half: 'away_scores_each_half',
  away_scores_each_half: 'home_scores_each_half',
  home_win_both_halves: 'away_win_both_halves',
  away_win_both_halves: 'home_win_both_halves',
  home_win_either_half: 'away_win_either_half',
  away_win_either_half: 'home_win_either_half',
};

export function streakById(id: string): StreakDefinition | undefined {
  const direct = streakDefinitions.find(s => s.id === id);
  if (direct) return direct;
  const market = marketById(id);
  return market ? { id: market.id, label: market.label, marketId: market.id } : undefined;
}

export function streakLabel(id: string): string {
  return streakById(id)?.label ?? id;
}

export function evaluateStreakMarket(id: string, match: HistoricalMatch, team: string): boolean {
  const def = streakDefinitions.find(s => s.id === id);
  if (def?.testTeam) {
    if (match.home !== team && match.away !== team) return false;
    return def.testTeam(match, team);
  }
  const isHomeInMatch = match.home === team;
  const isAwayInMatch = match.away === team;
  if (!isHomeInMatch && !isAwayInMatch) return false;

  if ((id.startsWith('home_') && isAwayInMatch) || (id.startsWith('away_') && isHomeInMatch)) {
    const mirrored = sideMirrorMap[id];
    if (mirrored) return marketOutcome(mirrored, match);
  }
  return marketOutcome(id, match);
}
