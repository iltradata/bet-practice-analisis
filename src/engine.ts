import type{Match}from'./data';
export function impliedProbability(decimalOdds:number){if(!Number.isFinite(decimalOdds)||decimalOdds<=1)throw new Error('La cuota debe ser mayor que 1');return 1/decimalOdds}
export function fairOdds(successPercent:number){if(successPercent<=0||successPercent>100)throw new Error('La probabilidad debe estar entre 0 y 100');return 100/successPercent}
export function valuePercent(bookOdds:number,realOdds:number){if(bookOdds<=1||realOdds<=1)throw new Error('Las cuotas decimales deben ser mayores que 1');return(bookOdds/realOdds-1)*100}
export function filterMatches(matches:Match[],f:{search:string;league:string;minValue:number;favorites:number[];onlyFavorites:boolean}){return matches.filter(m=>(!f.search||`${m.home} ${m.away} ${m.league}`.toLowerCase().includes(f.search.toLowerCase()))&&(f.league==='Todas'||m.league===f.league)&&m.value>=f.minValue&&(!f.onlyFavorites||f.favorites.includes(m.id)))}
