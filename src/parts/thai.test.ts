import { describe, expect, it } from 'vitest';
import data from '../engine/data/napa2nInfo.json';
import { TH_CHAIN, TH_PART, TH_STACK } from './thai';

describe('parts page Thai text', () => {
  it('covers every part, stack and function chain of the training-model data', () => {
    for (const id of Object.keys(data.INFO)) expect(TH_PART[id], id).toBeTruthy();
    for (const [n] of data.STACKS as unknown as [string, string[]][]) expect(TH_STACK[n], n).toBeTruthy();
    for (const [n] of data.CHAINS as unknown as [string, string[], string][]) expect(TH_CHAIN[n], n).toBeTruthy();
  });
});
