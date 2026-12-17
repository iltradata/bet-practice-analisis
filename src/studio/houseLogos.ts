// Logos de las tres casas autorizadas. Marcas de sus dueños, usadas solo para identificar de qué casa es cada cuota.
// Origen: Bet365 y 1xBet, Wikimedia Commons (Bet365_Logo.svg, con el margen recortado, y 1xbetlogo.png); Betano, sitio de su empresa (kaizengaming.com).
import type { HouseId } from './bookmakers';
import bet365 from '../assets/houses/bet365.svg';
import betano from '../assets/houses/betano.svg';
import xbet from '../assets/houses/1xbet.png';

export const HOUSE_LOGOS: Record<HouseId, string> = { bet365, betano, '1xbet': xbet };
