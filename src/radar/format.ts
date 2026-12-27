// RADAR DE CUOTAS: textos de los valores, con punto decimal como en el resto de la aplicación. Un dato que falta se muestra «—», nunca cero.
export const NONE = '—';
const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
export const odds = (v: number | null | undefined) => (ok(v) ? v.toFixed(2) : NONE);
export const line = (v: number | null | undefined) => (ok(v) ? String(Number.isInteger(v) ? v.toFixed(1) : v) : NONE);
export const percent = (v: number | null | undefined) => (ok(v) ? `${(v * 100).toFixed(1)}%` : NONE);
const sign = (text: string, v: number) => (v > 0 ? `+${text}` : text.replace('-', '−'));
export const signedPercent = (v: number | null | undefined) => (ok(v) ? sign(percent(v), v) : NONE);
export const gap = (a: number | null | undefined, b: number | null | undefined, digits = 1) => (ok(a) && ok(b) ? sign((a - b).toFixed(digits), a - b) : NONE);
const clock = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const when = (iso: string | null | undefined) => (iso && Number.isFinite(Date.parse(iso)) ? clock.format(new Date(iso)).replace(',', '') : NONE);
export function ago(iso: string | null | undefined, now: number): string {
  const m = iso ? Math.floor((now - Date.parse(iso)) / 60_000) : NaN;
  if (!Number.isFinite(m)) return 'Sin hora de lectura';
  if (m < 1) return 'Leída hace menos de 1 min';
  return m < 60 ? `Leída hace ${m} min` : m < 1440 ? `Leída hace ${Math.floor(m / 60)} h` : `Leída el ${when(iso)}`;
}
