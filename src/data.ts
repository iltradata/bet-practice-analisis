export type Match = {
  id: number;
  league: string;
  country: string;
  time: string;
  home: string;
  away: string;
  score?: string;
  minute?: number;
  homeOdds: number;
  awayOdds: number;
  realOdds: number;
  value: number;
  played: number;
  over05: number;
  over15: number;
  corners: number;
  shots: number;
  form: string;
  live: boolean;
};

const leagues = ['Premier League', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1', 'Primera A'];
const countries = ['Inglaterra', 'España', 'Italia', 'Alemania', 'Francia', 'Colombia'];
const teams: [string, string][] = [
  ['Arsenal', 'Brighton'],
  ['Real Madrid', 'Girona'],
  ['Inter', 'Atalanta'],
  ['Bayern', 'Leverkusen'],
  ['Lille', 'Monaco'],
  ['Millonarios', 'Nacional'],
  ['Liverpool', 'West Ham'],
  ['Barcelona', 'Sevilla'],
  ['Juventus', 'Roma'],
  ['Dortmund', 'Stuttgart'],
  ['PSG', 'Lyon'],
  ['América', 'Junior'],
];

export const demoMatches: Match[] = teams.map(([home, away], i) => {
  const over = [76, 68, 81, 72, 64, 70, 78, 74, 69, 77, 82, 66][i];
  const real = +(100 / (over + 3)).toFixed(2);
  const book = +(real * (0.88 + ((i * 7) % 15) / 100)).toFixed(2);
  return {
    id: 10001 + i,
    league: leagues[i % 6],
    country: countries[i % 6],
    time: `${String(12 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '45' : '00'}`,
    home,
    away,
    score: i < 3 ? ['0-0', '1-0', '0-0'][i] : undefined,
    minute: i < 3 ? [23, 57, 38][i] : undefined,
    homeOdds: +(1.45 + (i % 5) * 0.27).toFixed(2),
    awayOdds: +(2.2 + (i % 4) * 0.38).toFixed(2),
    realOdds: real,
    value: +((book / real - 1) * 100).toFixed(1),
    played: 20 + (i % 8),
    over05: over,
    over15: 48 + ((i * 9) % 43),
    corners: 8 + (i % 5),
    shots: 8 + ((i * 3) % 13),
    form: ['W W D W L', 'D W W L W', 'W D W W D', 'L W D W W'][i % 4],
    live: i < 3,
  };
});
