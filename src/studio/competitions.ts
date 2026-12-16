// Catálogo de localización de competiciones (presentación y búsqueda en español).
// La referencia interna es SIEMPRE el id oficial de API-Football (league.id); el nombre en español
// solo se aplica si el nombre que entrega el proveedor coincide con el esperado para ese id, así un id
// mal recordado nunca renombra otra competición (se muestra el nombre original del proveedor).

export type CatalogEntry = { id: number; country: string; provider: string[]; es: string; aliases: string[] };

export const CATALOG: CatalogEntry[] = [
  { id: 140, country: 'Spain', provider: ['La Liga'], es: 'La Liga', aliases: ['laliga', 'liga española', 'primera division españa', 'liga de españa', 'laliga ea sports'] },
  { id: 141, country: 'Spain', provider: ['Segunda División', 'Segunda Division'], es: 'Segunda División', aliases: ['segunda española', 'laliga hypermotion', 'segunda division españa'] },
  { id: 143, country: 'Spain', provider: ['Copa del Rey'], es: 'Copa del Rey', aliases: ['copa española', 'copa de españa'] },
  { id: 39, country: 'England', provider: ['Premier League'], es: 'Premier League', aliases: ['liga inglesa', 'premier', 'primera inglesa'] },
  { id: 40, country: 'England', provider: ['Championship'], es: 'Championship', aliases: ['segunda inglesa', 'efl championship'] },
  { id: 45, country: 'England', provider: ['FA Cup'], es: 'FA Cup', aliases: ['copa inglesa', 'copa de inglaterra'] },
  { id: 48, country: 'England', provider: ['League Cup'], es: 'Copa de la Liga (EFL Cup)', aliases: ['carabao cup', 'efl cup', 'copa de la liga inglesa'] },
  { id: 135, country: 'Italy', provider: ['Serie A'], es: 'Serie A', aliases: ['liga italiana', 'calcio', 'serie a italia'] },
  { id: 136, country: 'Italy', provider: ['Serie B'], es: 'Serie B', aliases: ['segunda italiana'] },
  { id: 137, country: 'Italy', provider: ['Coppa Italia'], es: 'Copa de Italia', aliases: ['coppa italia', 'copa italiana'] },
  { id: 78, country: 'Germany', provider: ['Bundesliga'], es: 'Bundesliga', aliases: ['liga alemana', 'bundesliga alemania'] },
  { id: 79, country: 'Germany', provider: ['2. Bundesliga'], es: '2. Bundesliga', aliases: ['segunda alemana', 'segunda bundesliga'] },
  { id: 81, country: 'Germany', provider: ['DFB Pokal'], es: 'Copa de Alemania (DFB-Pokal)', aliases: ['dfb pokal', 'pokal', 'copa alemana'] },
  { id: 61, country: 'France', provider: ['Ligue 1'], es: 'Ligue 1', aliases: ['liga francesa', 'liga 1 francia'] },
  { id: 62, country: 'France', provider: ['Ligue 2'], es: 'Ligue 2', aliases: ['segunda francesa'] },
  { id: 66, country: 'France', provider: ['Coupe de France'], es: 'Copa de Francia', aliases: ['coupe de france', 'copa francesa'] },
  { id: 88, country: 'Netherlands', provider: ['Eredivisie'], es: 'Eredivisie', aliases: ['liga neerlandesa', 'liga holandesa', 'liga de paises bajos'] },
  { id: 94, country: 'Portugal', provider: ['Primeira Liga'], es: 'Primeira Liga', aliases: ['liga de portugal', 'liga portuguesa', 'liga portugal'] },
  { id: 144, country: 'Belgium', provider: ['Jupiler Pro League'], es: 'Jupiler Pro League', aliases: ['liga belga', 'primera division belgica'] },
  { id: 203, country: 'Turkey', provider: ['Süper Lig', 'Super Lig'], es: 'Süper Lig', aliases: ['liga turca', 'superliga turca'] },
  { id: 179, country: 'Scotland', provider: ['Premiership'], es: 'Premiership de Escocia', aliases: ['liga escocesa', 'scottish premiership'] },
  { id: 128, country: 'Argentina', provider: ['Liga Profesional Argentina'], es: 'Liga Profesional Argentina', aliases: ['liga argentina', 'primera division argentina', 'liga profesional'] },
  { id: 239, country: 'Colombia', provider: ['Primera A'], es: 'Primera A de Colombia', aliases: ['primera division de colombia', 'liga colombiana', 'liga betplay', 'primera a colombia', 'liga dimayor'] },
  { id: 240, country: 'Colombia', provider: ['Primera B'], es: 'Primera B de Colombia', aliases: ['torneo betplay', 'segunda colombiana'] },
  { id: 241, country: 'Colombia', provider: ['Copa Colombia'], es: 'Copa Colombia', aliases: ['copa betplay', 'copa colombiana'] },
  { id: 71, country: 'Brazil', provider: ['Serie A'], es: 'Serie A de Brasil', aliases: ['brasileirao', 'liga brasileña', 'serie a brasil'] },
  { id: 262, country: 'Mexico', provider: ['Liga MX'], es: 'Liga MX', aliases: ['liga mexicana', 'primera division mexico'] },
  { id: 253, country: 'USA', provider: ['Major League Soccer'], es: 'MLS', aliases: ['mls', 'liga estadounidense'] },
  { id: 2, country: 'World', provider: ['UEFA Champions League'], es: 'Liga de Campeones de la UEFA', aliases: ['champions', 'champions league', 'liga de campeones', 'orejona'] },
  { id: 3, country: 'World', provider: ['UEFA Europa League'], es: 'Liga Europa de la UEFA', aliases: ['europa league', 'liga europa'] },
  { id: 848, country: 'World', provider: ['UEFA Europa Conference League', 'UEFA Conference League'], es: 'Liga Conferencia de la UEFA', aliases: ['conference league', 'liga conferencia'] },
  { id: 13, country: 'World', provider: ['CONMEBOL Libertadores'], es: 'Copa Libertadores', aliases: ['libertadores'] },
  { id: 11, country: 'World', provider: ['CONMEBOL Sudamericana'], es: 'Copa Sudamericana', aliases: ['sudamericana'] },
];

/** Países en español (nombre del proveedor → español) y gentilicios para la búsqueda. */
const COUNTRIES: Record<string, [string, string[]]> = {
  Spain: ['España', ['española', 'español']], England: ['Inglaterra', ['inglesa', 'ingles']], Italy: ['Italia', ['italiana', 'italiano']],
  Germany: ['Alemania', ['alemana', 'aleman']], France: ['Francia', ['francesa', 'frances']], Netherlands: ['Países Bajos', ['neerlandesa', 'holandesa', 'holanda']],
  Portugal: ['Portugal', ['portuguesa', 'portugues']], Belgium: ['Bélgica', ['belga']], Turkey: ['Turquía', ['turca', 'turco']], Scotland: ['Escocia', ['escocesa', 'escoces']],
  Argentina: ['Argentina', ['argentino']], Colombia: ['Colombia', ['colombiana', 'colombiano']], Brazil: ['Brasil', ['brasileña', 'brasileño']],
  Mexico: ['México', ['mexicana', 'mexicano']], USA: ['Estados Unidos', ['estadounidense', 'eeuu', 'usa']], World: ['Internacional', ['mundo', 'internacional']],
  Chile: ['Chile', ['chilena']], Peru: ['Perú', ['peruana']], Ecuador: ['Ecuador', ['ecuatoriana']], Uruguay: ['Uruguay', ['uruguaya']], Paraguay: ['Paraguay', ['paraguaya']],
  Bolivia: ['Bolivia', ['boliviana']], Venezuela: ['Venezuela', ['venezolana']], 'Saudi-Arabia': ['Arabia Saudita', ['saudi', 'saudí']], Greece: ['Grecia', ['griega']],
  Austria: ['Austria', ['austriaca']], Switzerland: ['Suiza', ['suiza']], Denmark: ['Dinamarca', ['danesa']], Sweden: ['Suecia', ['sueca']], Norway: ['Noruega', ['noruega']],
  Poland: ['Polonia', ['polaca']], 'Czech-Republic': ['República Checa', ['checa']], Croatia: ['Croacia', ['croata']], Serbia: ['Serbia', ['serbia']], Romania: ['Rumania', ['rumana']],
  Russia: ['Rusia', ['rusa']], Ukraine: ['Ucrania', ['ucraniana']], Japan: ['Japón', ['japonesa']], 'South-Korea': ['Corea del Sur', ['coreana']], China: ['China', ['china']],
  Australia: ['Australia', ['australiana']], Egypt: ['Egipto', ['egipcia']], Morocco: ['Marruecos', ['marroquí']], Wales: ['Gales', ['galesa']], Ireland: ['Irlanda', ['irlandesa']],
  'Northern-Ireland': ['Irlanda del Norte', ['norirlandesa']], Israel: ['Israel', ['israelí']], Hungary: ['Hungría', ['húngara']], Bulgaria: ['Bulgaria', ['búlgara']],
  Slovakia: ['Eslovaquia', ['eslovaca']], Slovenia: ['Eslovenia', ['eslovena']], Finland: ['Finlandia', ['finlandesa']], Iceland: ['Islandia', ['islandesa']], Cyprus: ['Chipre', ['chipriota']],
  'Costa-Rica': ['Costa Rica', ['costarricense', 'tica']], Honduras: ['Honduras', ['hondureña']], Guatemala: ['Guatemala', ['guatemalteca']], 'El-Salvador': ['El Salvador', ['salvadoreña']],
  Panama: ['Panamá', ['panameña']], Qatar: ['Catar', ['catarí', 'qatar']], 'United-Arab-Emirates': ['Emiratos Árabes Unidos', ['emiratos']], Indonesia: ['Indonesia', ['indonesia']],
  India: ['India', ['india']], Tunisia: ['Túnez', ['tunecina']], Nigeria: ['Nigeria', ['nigeriana']], 'South-Africa': ['Sudáfrica', ['sudafricana']], Kenya: ['Kenia', ['keniana']],
};
const countryKey = (c: string) => c.trim().replace(/\s+/g, '-');

export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function countryEs(country: string | null | undefined): string {
  if (!country) return 'Internacional';
  return COUNTRIES[countryKey(country)]?.[0] ?? country.replace(/-/g, ' ');
}

const BY_ID = new Map(CATALOG.map(e => [e.id, e]));

/** Entrada del catálogo solo si id y nombre del proveedor coinciden (protección contra ids equivocados). */
export function catalogEntry(id: number | null | undefined, providerName: string): CatalogEntry | null {
  if (id == null) return null;
  const e = BY_ID.get(id);
  return e && e.provider.some(p => fold(p) === fold(providerName)) ? e : null;
}

/** Nombre de presentación en español; si la competición no está en el catálogo, el original del proveedor. */
export function competitionEs(id: number | null | undefined, providerName: string): string {
  return catalogEntry(id, providerName)?.es ?? providerName;
}

export type SearchItem = { id: number; provider: string; country: string | null; flag?: string | null; season?: number | null };
export type SearchHit = SearchItem & { es: string; countryEs: string; score: number };

function haystack(it: SearchItem): { tokens: string[]; names: string[] } {
  const e = catalogEntry(it.id, it.provider);
  const c = COUNTRIES[countryKey(it.country ?? '')];
  const names = [it.provider, e?.es ?? '', ...(e?.aliases ?? [])].map(fold).filter(Boolean);
  const countryWords = [it.country ?? '', c?.[0] ?? '', ...(c?.[1] ?? [])].map(fold).filter(Boolean);
  return { tokens: [...names, ...countryWords].flatMap(x => x.split(' ')), names };
}

/**
 * Búsqueda en español: sin acentos ni mayúsculas; acepta nombre, país, gentilicio y alias. Cada palabra
 * escrita debe ser el comienzo de una palabra del nombre, país o alias («liga» no coincide dentro de «laliga»); se ordena por coincidencia exacta, luego por inicio de nombre/alias.
 */
export function searchCompetitions(items: SearchItem[], query: string): SearchHit[] {
  const q = fold(query);
  const words = q.split(' ').filter(Boolean);
  const out: SearchHit[] = [];
  for (const it of items) {
    const { tokens, names } = haystack(it);
    if (words.some(w => !tokens.some(t => t.startsWith(w)))) continue;
    const score = !q ? 0 : names.includes(q) ? 3 : names.some(n => n.startsWith(q)) ? 2 : names.some(n => n.includes(q)) ? 1 : 0;
    out.push({ ...it, es: competitionEs(it.id, it.provider), countryEs: countryEs(it.country), score });
  }
  return out.sort((a, b) => b.score - a.score || a.countryEs.localeCompare(b.countryEs, 'es') || a.es.localeCompare(b.es, 'es'));
}

/** Búsqueda de países por nombre en español o en inglés (sin acentos ni mayúsculas). */
export function countryMatches(country: string, query: string): boolean {
  const q = fold(query);
  if (!q) return true;
  const c = COUNTRIES[countryKey(country)];
  return [country, c?.[0] ?? '', ...(c?.[1] ?? [])].some(x => fold(x).includes(q));
}

// ---------- nombres cortos de presentación (etiqueta «MISMA COMP.») ----------
// Catálogo explícito: nunca se recortan palabras. Por id oficial (solo si el id coincide con el catálogo)
// y, para competiciones fuera del catálogo, por nombre exacto del proveedor.
const SHORT_BY_ID: Record<number, string> = {
  140: 'LALIGA', 141: 'LALIGA 2', 143: 'COPA REY', 39: 'PREMIER', 40: 'CHAMPIONSHIP', 45: 'FA CUP', 48: 'EFL CUP',
  135: 'SERIE A', 136: 'SERIE B', 137: 'COPPA ITALIA', 78: 'BUNDESLIGA', 79: '2. BUNDESLIGA', 81: 'DFB-POKAL',
  61: 'LIGUE 1', 62: 'LIGUE 2', 66: 'COUPE FRANCE', 88: 'EREDIVISIE', 94: 'PRIMEIRA', 144: 'PRO LEAGUE', 203: 'SÜPER LIG',
  179: 'PREMIERSHIP', 128: 'LPF ARG', 239: 'LIGA BETPLAY', 240: 'PRIMERA B COL', 241: 'COPA COLOMBIA', 71: 'BRASILEIRÃO',
  262: 'LIGA MX', 253: 'MLS', 2: 'CHAMPIONS', 3: 'EUROPA LEAGUE', 848: 'CONFERENCE', 13: 'LIBERTADORES', 11: 'SUDAMERICANA',
};
const SHORT_BY_PROVIDER: Record<string, string> = {
  'premier league': 'PREMIER', 'frauen bundesliga': 'FRAUEN BL', '3. liga': '3. LIGA', 'regionalliga - west': 'REGIONALL. WEST',
  'championship': 'CHAMPIONSHIP', 'league one': 'LEAGUE ONE', 'league two': 'LEAGUE TWO', 'national league': 'NATIONAL L.',
  'serie c': 'SERIE C', 'primera division': 'PRIMERA', 'primera b': 'PRIMERA B', 'super league': 'SUPER LEAGUE',
  'a-league': 'A-LEAGUE', 'a-league women': 'A-LEAGUE W', 'j1 league': 'J1 LEAGUE', 'j2 league': 'J2 LEAGUE', 'j3 league': 'J3 LEAGUE',
  'k league 1': 'K LEAGUE 1', 'k league 2': 'K LEAGUE 2', 'eerste divisie': 'EERSTE DIV.', 'challenger pro league': 'CHALLENGER PL',
  'ligue 1': 'LIGUE 1', 'ligue 2': 'LIGUE 2', 'national 1': 'NATIONAL', 'segunda división': 'LALIGA 2', 'primera federación': '1ª RFEF',
  'liga portugal 2': 'LIGA PORTUGAL 2', 'super lig': 'SÜPER LIG', '1. lig': '1. LIG', 'ekstraklasa': 'EKSTRAKLASA',
  'superliga': 'SUPERLIGA', 'eliteserien': 'ELITESERIEN', 'allsvenskan': 'ALLSVENSKAN', 'veikkausliiga': 'VEIKKAUSLIIGA',
  'liga i': 'LIGA I', 'first league': 'FIRST LEAGUE', 'prva hnl': 'HNL', 'nb i': 'NB I', 'czech liga': 'CZECH LIGA',
  'fa cup': 'FA CUP', 'copa del rey': 'COPA REY', 'dfb pokal': 'DFB-POKAL', 'coppa italia': 'COPPA ITALIA', 'coupe de france': 'COUPE FRANCE',
  'mls': 'MLS', 'major league soccer': 'MLS', 'usl championship': 'USL CHAMP.', 'liga mx': 'LIGA MX', 'saudi pro league': 'SAUDI PL',
  'pro league': 'PRO LEAGUE', 'uae league': 'UAE LEAGUE', 'stars league': 'STARS LEAGUE', 'national division': 'NATIONAL DIV.',
};

const SHORT_PROVIDER_FOLDED = new Map(Object.entries(SHORT_BY_PROVIDER).map(([k, v]) => [fold(k), v]));

/** Nombre corto de la competición para la etiqueta «MISMA COMP.»; sin entrada en el catálogo, el nombre completo (la UI lo trunca con «…» y muestra el oficial al pasar el cursor). */
export function competitionShort(id: number | null | undefined, providerName: string): string {
  if (catalogEntry(id, providerName) && id != null && SHORT_BY_ID[id]) return SHORT_BY_ID[id];
  return SHORT_PROVIDER_FOLDED.get(fold(providerName)) ?? providerName.toUpperCase();
}
