import type { Show, TabPart } from './model.ts';

export type StageCast = Pick<Show, 'vocalPlayer'> & { parts: readonly Pick<TabPart, 'kind'>[] };

// A position points to a TAB part, never to a model or a camera. Public
// values start at one. The rig and all score arrays stay zero-based.
export function stageOrderCode(order: readonly number[]) {
  return order.map(i => i + 1).join(',');
}

export function stageOrders({ parts, vocalPlayer }: StageCast): number[][] {
  if (parts.length < 1 || parts.length > 3) throw Error('Expected one to three string parts.');
  const indices = parts.map((_, i) => i);
  if (vocalPlayer !== undefined) {
    if (!indices.includes(vocalPlayer)) throw Error('Unknown vocal player.');
    // The mic is at the front. With a trio it sits between the two wings.
    const wings = indices.filter(i => i !== vocalPlayer);
    if (wings.length < 2) return [[vocalPlayer, ...wings]];
    const [a, b] = wings;
    const orders = [[a, vocalPlayer, b], [b, vocalPlayer, a]];
    // Keep the bass on house left regardless of the original track order.
    if (parts[a].kind === 'guitar' && parts[b].kind === 'bass') orders.reverse();
    return orders;
  }
  if (indices.length === 1) return [indices];
  if (indices.length === 2) return [indices, [1, 0]];
  return [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
}

export function selectStageOrder(cast: StageCast, value?: string | null) {
  const orders = stageOrders(cast);
  if (value == null || value === 'auto') return orders[0];
  const selected = orders.find(order => stageOrderCode(order) === value);
  if (!selected) throw Error('Invalid stage order. Choose ' + orders.map(stageOrderCode).join(' or ') + '.');
  return selected;
}
