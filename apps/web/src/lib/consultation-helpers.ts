import type { ConsultationSessionTickEvent } from '@astrodev/types';

export interface ConsultationChatMessage {
  id: string;
  senderRole: string;
  content: string;
  messageType?: string;
  clientMessageId?: string | null;
  createdAt?: string;
}

/** Generate a stable idempotency identifier for outgoing chat messages. */
export function createClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `msg_${crypto.randomUUID()}`;
  }
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Insert or reconcile an incoming WebSocket/REST chat message without duplicates.
 * Matches by persisted server `id` or optimistic `clientMessageId`.
 */
export function mergeConsultationMessage(
  previous: ConsultationChatMessage[],
  incoming: ConsultationChatMessage,
): ConsultationChatMessage[] {
  const withoutWelcome = previous.filter((m) => m.id !== 'welcome-1' || previous.length > 1);
  const existingIndex = withoutWelcome.findIndex(
    (m) =>
      m.id === incoming.id ||
      (Boolean(incoming.clientMessageId) && m.clientMessageId === incoming.clientMessageId),
  );

  if (existingIndex >= 0) {
    const next = [...withoutWelcome];
    next[existingIndex] = { ...withoutWelcome[existingIndex], ...incoming };
    return next;
  }

  return [...withoutWelcome, incoming];
}

/**
 * Reconcile full message history snapshot while preserving any unconfirmed optimistic local sends.
 */
export function reconcileConsultationMessages(
  snapshotMessages: ConsultationChatMessage[],
  previous: ConsultationChatMessage[],
): ConsultationChatMessage[] {
  let merged = [...snapshotMessages];
  for (const prev of previous) {
    if (prev.id.startsWith('local-') && prev.clientMessageId) {
      const matched = merged.some((m) => m.clientMessageId === prev.clientMessageId);
      if (!matched) {
        merged = [...merged, prev];
      }
    }
  }
  return merged;
}

/** Compute effective displayed elapsed/billable values strictly from server-authoritative tick state. */
export function resolveDisplayedBilling(
  tick: ConsultationSessionTickEvent | null,
  fallbackElapsedSeconds: number,
  ratePaisePerMin: number,
  isFreeTrial: boolean,
): {
  billableSeconds: number;
  runningChargePaise: number;
  pausedSeconds: number;
  trialSecondsRemaining: number;
  isPaused: boolean;
} {
  if (tick) {
    return {
      billableSeconds: tick.billableSeconds,
      runningChargePaise: tick.runningChargePaise,
      pausedSeconds: tick.pausedSeconds,
      trialSecondsRemaining: tick.trialSecondsRemaining,
      isPaused: tick.status === 'PAUSED',
    };
  }

  const safeElapsed = Math.max(0, fallbackElapsedSeconds);
  const trialSecondsRemaining = isFreeTrial ? Math.max(0, 300 - safeElapsed) : 0;
  const chargeableSeconds = isFreeTrial ? Math.max(0, safeElapsed - 300) : safeElapsed;
  const runningChargePaise =
    chargeableSeconds > 0 ? Math.ceil(chargeableSeconds / 60) * ratePaisePerMin : 0;

  return {
    billableSeconds: safeElapsed,
    runningChargePaise,
    pausedSeconds: 0,
    trialSecondsRemaining,
    isPaused: false,
  };
}
