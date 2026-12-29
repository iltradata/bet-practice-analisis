// Una fila que el buscador puede encontrar y marcar, y el aviso del tramo que se muestra solo mientras se busca.
import type { HTMLAttributes } from 'react';
import { useMark } from './core';

export function Marked({ as: Tag = 'div', find, ...rest }: { as?: 'div' | 'tr' | 'article' | 'button'; type?: 'button'; find?: string } & HTMLAttributes<HTMLElement>) {
  return <Tag {...rest} {...useMark(find)} />;
}
export const gapText = (extra: { from: number; to: number }) => `Resultado del buscador: puestos ${(extra.from + 1).toLocaleString('es-CO')} a ${extra.to.toLocaleString('es-CO')}. Este tramo se va al cerrarlo.`;
