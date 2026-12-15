import { describe, expect, it } from 'vitest';
import { ConsultationStatus, type ConsultationSessionTickEvent } from '@astrodev/types';
import {
  createClientMessageId,
  mergeConsultationMessage,
  reconcileConsultationMessages,
  resolveDisplayedBilling,
} from './consultation-helpers';

describe('consultation-helpers', () => {
  it('deduplicates messages by server id and replaces optimistic clientMessageId entries cleanly', () => {
    const cmid = createClientMessageId();
    const initial = [
      {
        id: `local-${cmid}`,
        clientMessageId: cmid,
        senderRole: 'CUSTOMER',
        content: 'Namaste Acharya ji',
      },
    ];

    const reconciled = mergeConsultationMessage(initial, {
      id: 'srv_msg_1',
      clientMessageId: cmid,
      senderRole: 'CUSTOMER',
      content: 'Namaste Acharya ji',
    });

    expect(reconciled).toHaveLength(1);
    expect(reconciled[0]?.id).toBe('srv_msg_1');

    // Duplicate socket delivery with same server id is ignored
    const deduped = mergeConsultationMessage(reconciled, {
      id: 'srv_msg_1',
      clientMessageId: cmid,
      senderRole: 'CUSTOMER',
      content: 'Namaste Acharya ji',
    });
    expect(deduped).toHaveLength(1);
  });

  it('reconciles snapshot history from PostgreSQL without losing unacked local messages', () => {
    const merged = reconcileConsultationMessages(
      [{ id: 'm1', senderRole: 'ASTROLOGER', content: 'Welcome', clientMessageId: null }],
      [{ id: 'local-1', senderRole: 'CUSTOMER', content: 'Sending...', clientMessageId: 'cmid_pending' }],
    );
    expect(merged).toHaveLength(2);
    expect(merged.map((m) => m.id)).toEqual(['m1', 'local-1']);
  });

  it('prefers server-authoritative ConsultationSessionTickEvent over local fallback math', () => {
    const tick: ConsultationSessionTickEvent = {
      sessionId: 'sess_1',
      serverTime: new Date().toISOString(),
      status: ConsultationStatus.PAUSED,
      elapsedSeconds: 420,
      pausedSeconds: 110,
      activeSeconds: 310,
      billableSeconds: 310,
      billedSeconds: 10,
      billedMinutes: 1,
      trialSecondsRemaining: 0,
      runningChargePaise: 2100,
      totalChargedPaise: 2100,
      availableBalancePaise: 50000,
      remainingBalancePaise: 47900,
      lowBalanceWarning: false,
      paidContinuationAuthorized: true,
      paidContinuationRequired: false,
    };

    const resolved = resolveDisplayedBilling(tick, 999, 2100, true);
    expect(resolved.billableSeconds).toBe(310);
    expect(resolved.pausedSeconds).toBe(110);
    expect(resolved.runningChargePaise).toBe(2100);
    expect(resolved.isPaused).toBe(true);
  });

  it('enforces 300-second free-trial fallback boundaries accurately', () => {
    expect(resolveDisplayedBilling(null, 299, 2100, true).runningChargePaise).toBe(0);
    expect(resolveDisplayedBilling(null, 300, 2100, true).runningChargePaise).toBe(0);
    expect(resolveDisplayedBilling(null, 301, 2100, true).runningChargePaise).toBe(2100);
  });
});
