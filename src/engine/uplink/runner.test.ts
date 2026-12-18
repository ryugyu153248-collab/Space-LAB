import { describe, expect, it } from 'vitest';
import { useStore } from '@/stores/store';
import { useUplink } from '@/stores/uplink';
import { clock } from '../simulation/runtime';
import { findCommand } from './catalog';
import { defaultValues } from './encode';
import { sendNow } from './runner';

describe('console sendNow', () => {
  it('queues a command, waits for the next pass and updates the virtual state', () => {
    const s = useStore.getState();
    expect(s.selectedId).toBeTruthy();
    useUplink.getState().setPlan([]);
    const d = findCommand(useUplink.getState().catalog, 'safe_flag')!;
    const r = sendNow('safe_flag', defaultValues(d));
    expect(r.error).toBeUndefined();
    expect(r.row).toBeTruthy();
    expect(['executed', 'missed']).toContain(r.row!.status);
    if (r.row!.status === 'executed') expect(r.row!.sentAt!).toBeGreaterThanOrEqual(clock.time);
    expect(useUplink.getState().plan).toHaveLength(1);
  });
});
