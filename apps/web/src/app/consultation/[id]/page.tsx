'use client';

import { usePlatform } from '@/components/PlatformConfig';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import type {
  ConsultationSessionEndEvent,
  ConsultationSessionTickEvent,
} from '@astrodev/types';
import { Badge, Button, Card, MaterialIcon, Modal, useToast } from '@astrodev/ui';
import { calculateJanamKundli, formatDurationClock, formatInrFromPaise } from '@astrodev/utils';
import { NorthIndianChart } from '@/components/astrology/NorthIndianChart';
import { apiRequest } from '@/lib/api';
import {
  createClientMessageId,
  mergeConsultationMessage,
  reconcileConsultationMessages,
  resolveDisplayedBilling,
  type ConsultationChatMessage,
} from '@/lib/consultation-helpers';
import { useAuthStore } from '@/store/auth.store';

interface SessionDetails {
  id: string;
  status: string;
  ratePaisePerMin: number;
  startedAt: string | null;
  pausedAt?: string | null;
  totalPausedSeconds?: number;
  freeTrialSeconds?: number;
  billedSeconds: number;
  totalChargedPaise: number;
  endReason?: string | null;
  remediesJson: string[] | null;
  summaryNote: string | null;
  billing?: ConsultationSessionTickEvent;
  messages: ConsultationChatMessage[];
  astrologer: { displayName: string; isOnline: boolean };
  booking: {
    id: string;
    topic: string;
    format: string;
    isFreeTrial?: boolean;
    user: { id: string; fullName: string };
    birthProfile: {
      fullName: string;
      birthDate: string;
      birthTime: string;
      birthPlace: string;
      latitude: number;
      longitude: number;
      timezoneOffsetMinutes: number;
    } | null;
  };
}

const QUICK_PROMPTS = [
  'When does my career growth window activate?',
  'Please explain my current Antardasha impact.',
  'Are there any Dosha remedies I should observe?',
];

export default function ConsultationWorkspacePage() {
  const { config, paused, notice, explainError } = usePlatform();
  const quickAmounts = config ? [
    config.minRechargeInr,
    ...config.rechargePacks.map(pack => pack.amountInr).filter(amount => amount > config.minRechargeInr),
  ].slice(0, 3) : [];
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user, accessToken, updateWalletBalance } = useAuthStore();
  const sessionId = params.id;

  const [activeTab, setActiveTab] = useState<'room' | 'charts' | 'prescriptions'>('room');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [tickState, setTickState] = useState<ConsultationSessionTickEvent | null>(null);
  const [connectionState, setConnectionState] = useState<'CONNECTED' | 'RECONNECTING'>('CONNECTED');
  const [pauseSubmitting, setPauseSubmitting] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [messages, setMessages] = useState<ConsultationChatMessage[]>([
    {
      id: 'welcome-1',
      senderRole: 'ASTROLOGER',
      content:
        'Namaste! Welcome to the AstroDev Encrypted Sanctuary. I am reviewing your Lagna & Dasha coordinates now. How may I guide you today?',
      createdAt: new Date().toISOString(),
    },
  ]);
  const [draft, setDraft] = useState('');
  const [chartModalOpen, setChartModalOpen] = useState(false);
  const [rechargeOpen, setRechargeOpen] = useState(false);
  const [recharging, setRecharging] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const hasConnectedOnceRef = useRef(false);

  const sessionQuery = useQuery({
    queryKey: ['consultation-session', sessionId],
    queryFn: async () => {
      const data = await apiRequest<SessionDetails>(`/consultations/${sessionId}`, {
        token: accessToken,
      });
      if (data.status === 'SCHEDULED' || data.status === 'WAITING') {
        const started = await apiRequest<SessionDetails>(`/consultations/${data.id}/start`, {
          method: 'POST',
          token: accessToken,
        }).catch(() => null);
        return started ?? data;
      }
      return data;
    },
    enabled: Boolean(accessToken),
  });

  const canonicalSessionId = sessionQuery.data?.id ?? sessionId;

  useEffect(() => {
    if (!sessionQuery.data) return;
    if (sessionQuery.data.messages.length > 0) {
      setMessages((prev) => reconcileConsultationMessages(sessionQuery.data.messages, prev));
    }
    if (sessionQuery.data.billing) {
      setTickState(sessionQuery.data.billing);
    }
    if (sessionQuery.data.startedAt) {
      const secs = Math.max(
        0,
        Math.floor((Date.now() - new Date(sessionQuery.data.startedAt).getTime()) / 1000) -
          (sessionQuery.data.totalPausedSeconds ?? 0),
      );
      setElapsedSeconds(secs);
    } else if (sessionQuery.data.billedSeconds) {
      setElapsedSeconds(sessionQuery.data.billedSeconds);
    }
    if (sessionQuery.data.status === 'COMPLETED') {
      router.replace(`/consultation/${sessionQuery.data.id}/completed`);
    }
  }, [sessionQuery.data, router]);

  const birth = sessionQuery.data?.booking.birthProfile;
  const chart = calculateJanamKundli({
    birthDate: birth?.birthDate ?? '1994-08-14',
    birthTime: birth?.birthTime ?? '16:25',
    latitude: birth?.latitude ?? 25.3176,
    longitude: birth?.longitude ?? 82.9739,
    timezoneOffsetMinutes: birth?.timezoneOffsetMinutes ?? 330,
  });

  useEffect(() => {
    if (tickState?.status === 'PAUSED' || tickState?.status === 'COMPLETED') {
      return;
    }
    const timer = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [tickState?.status]);

  useEffect(() => {
    if (!accessToken) return;
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4000';
    const socket = io(`${wsUrl}/consultations`, {
      auth: { token: accessToken },
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnectionState('CONNECTED');
      const eventName = hasConnectedOnceRef.current ? 'session:reconnect' : 'session:join';
      hasConnectedOnceRef.current = true;
      socket.emit(eventName, { sessionId: canonicalSessionId });
    });
    socket.on('disconnect', () => setConnectionState('RECONNECTING'));
    socket.on('session:state', (snapshot: SessionDetails) => {
      if (snapshot.messages?.length) {
        setMessages((prev) => reconcileConsultationMessages(snapshot.messages, prev));
      }
      if (snapshot.billing) {
        setTickState(snapshot.billing);
      }
    });
    socket.on('session:tick', (tick: ConsultationSessionTickEvent) => {
      setTickState(tick);
      if (typeof tick.remainingBalancePaise === 'number' && user?.role === 'CUSTOMER') {
        updateWalletBalance(Math.max(0, tick.availableBalancePaise));
      }
    });
    socket.on('session:message', (msg: ConsultationChatMessage) => {
      setMessages((prev) => mergeConsultationMessage(prev, msg));
      setPeerTyping(false);
    });
    socket.on('session:typing', (evt: { userId: string; isTyping: boolean }) => {
      if (evt.userId !== user?.id) {
        setPeerTyping(evt.isTyping);
      }
    });
    socket.on('session:remedies', () => {
      queryClient.invalidateQueries({ queryKey: ['consultation-session', sessionId] });
      toast.info('New Vedic remedies were prescribed for this session.');
    });
    socket.on('session:end', (evt: ConsultationSessionEndEvent) => {
      if (evt.reason === 'INSUFFICIENT_BALANCE_AUTO_END') {
        toast.error('Session ended automatically because wallet balance was exhausted.');
      } else if (evt.reason === 'FREE_TRIAL_LIMIT_REACHED') {
        toast.info('Your 300-second free trial allowance concluded cleanly.');
      } else {
        toast.success('Consultation completed and settled.');
      }
      queryClient.invalidateQueries({ queryKey: ['wallet-summary'] });
      router.replace(`/consultation/${evt.sessionId}/completed`);
    });
    socket.on('session:error', (err: { message?: string }) => {
      if (err?.message) {
        toast.error(err.message);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, canonicalSessionId, sessionId, user?.id, user?.role, queryClient, router, toast, updateWalletBalance]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const content = draft.trim();
    if (!content) return;
    setDraft('');
    const clientMessageId = createClientMessageId();
    socketRef.current?.emit('session:typing', { sessionId: canonicalSessionId, isTyping: false });

    if (socketRef.current?.connected) {
      socketRef.current.emit('session:message', {
        sessionId: canonicalSessionId,
        content,
        clientMessageId,
      });
    } else {
      setMessages((prev) =>
        mergeConsultationMessage(prev, {
          id: `local-${clientMessageId}`,
          clientMessageId,
          senderRole: user?.role ?? 'CUSTOMER',
          content,
          createdAt: new Date().toISOString(),
        }),
      );
      if (accessToken) {
        await apiRequest<ConsultationChatMessage>(`/consultations/${canonicalSessionId}/messages`, {
          method: 'POST',
          token: accessToken,
          body: JSON.stringify({ content, clientMessageId }),
        })
          .then((saved) => {
            setMessages((prev) => mergeConsultationMessage(prev, saved));
          })
          .catch(() => undefined);
      }
    }
  }

  async function handleTogglePause() {
    if (!accessToken || pauseSubmitting) return;
    setPauseSubmitting(true);
    try {
      const isCurrentlyPaused = tickState?.status === 'PAUSED' || sessionQuery.data?.status === 'PAUSED';
      await apiRequest(`/consultations/${canonicalSessionId}/${isCurrentlyPaused ? 'resume' : 'pause'}`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify(isCurrentlyPaused ? {} : { reason: 'Participant paused consultation' }),
      });
      toast.info(isCurrentlyPaused ? 'Consultation resumed.' : 'Consultation paused — billing timer halted.');
      queryClient.invalidateQueries({ queryKey: ['consultation-session', sessionId] });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setPauseSubmitting(false);
    }
  }

  function handleAuthorizePaid() {
    if (socketRef.current?.connected) {
      socketRef.current.emit('session:authorize_paid', { sessionId: canonicalSessionId });
      toast.success('Paid continuation requested for this consultation.');
    } else {
      toast.error('Reconnect live room socket to authorize paid continuation.');
    }
  }

  async function handleEndSession() {
    if (accessToken) {
      await apiRequest(`/consultations/${canonicalSessionId}/end`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({}),
      }).catch(() => undefined);
    }
    router.push(`/consultation/${canonicalSessionId}/completed`);
  }

  async function handleQuickRecharge(amountInr: number) {
    if (!accessToken || paused || recharging || !quickAmounts.includes(amountInr)) return;
    setRecharging(true);
    try {
      const order = await apiRequest<{
        id: string;
        gatewayOrderId: string;
        metadata?: {
          checkoutConfig?: {
            sandboxMode?: boolean;
            mode?: string;
            devSignatureHint?: string;
            sampleGatewayPaymentId?: string;
          };
        };
      }>('/payments/recharge/initiate', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          amountInr,
          paymentMethod: 'UPI',
          idempotencyKey: `ws_rcg_${Date.now()}`,
        }),
      });
      const cfg = order.metadata?.checkoutConfig;
      const isSandbox = cfg?.sandboxMode === true || cfg?.mode === 'development';
      if (isSandbox && cfg?.devSignatureHint && cfg?.sampleGatewayPaymentId) {
        const verified = await apiRequest<{ wallet: { balancePaise: number } }>(
          '/payments/recharge/verify',
          {
            method: 'POST',
            token: accessToken,
            body: JSON.stringify({
              paymentId: order.id,
              gatewayOrderId: order.gatewayOrderId,
              gatewayPaymentId: cfg.sampleGatewayPaymentId,
              gatewaySignature: cfg.devSignatureHint,
            }),
          },
        );
        updateWalletBalance(verified.wallet.balancePaise);
        setRechargeOpen(false);
        queryClient.invalidateQueries({ queryKey: ['wallet-summary'] });
        toast.success(`Added ₹${amountInr} (sandbox) to your Sanctuary wallet!`);
      } else {
        setRechargeOpen(false);
        toast.info(`Order ${order.gatewayOrderId} initiated — complete Razorpay checkout in Wallet.`);
      }
    } catch (err) {
      toast.error(explainError(err));
    } finally {
      setRecharging(false);
    }
  }

  const ratePaisePerMin = sessionQuery.data?.ratePaisePerMin ?? 2100;
  const isFreeTrial = Boolean(sessionQuery.data?.booking.isFreeTrial);
  const displayBilling = resolveDisplayedBilling(
    tickState,
    elapsedSeconds,
    ratePaisePerMin,
    isFreeTrial,
  );
  const runningChargePaise = displayBilling.runningChargePaise;
  const remedies = sessionQuery.data?.remediesJson ?? [];
  const lowBalance =
    Boolean(tickState?.lowBalanceWarning) ||
    (!isFreeTrial && (user?.walletBalancePaise ?? 0) < ratePaisePerMin * 3);

  return (
    <div className="theme-dashboard min-h-screen bg-surface-container-lowest text-on-surface flex flex-col justify-between">
      {/* Workspace Header */}
      <header className="w-full bg-surface-container-lowest/95 border-b border-outline-variant/50 px-4 md:px-8 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/dashboard" className="p-2 rounded-lg hover:bg-surface-container">
            <MaterialIcon name="arrow_back" className="text-[20px]" />
          </Link>
          <div className="flex items-center gap-2.5">
            <img
              src="/images/acharya-meditation-thumb.png"
              alt="Acharya Dev Sharma"
              className="w-9 h-9 rounded-full object-cover ring-2 ring-primary/40"
            />
            <div>
              <div className="font-headline-md text-title text-white flex items-center gap-1">
                {sessionQuery.data?.astrologer.displayName ?? 'Acharya Dev Sharma'}
                <MaterialIcon name="verified" filled className="text-tertiary text-[16px]" />
              </div>
              <div className="text-label-sm text-on-surface-variant">
                {connectionState === 'CONNECTED' ? 'Online • Encrypted Sanctuary' : 'Reconnecting...'}
              </div>
            </div>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-1 bg-surface-container-low p-1 rounded-full">
          {[
            { key: 'room', label: 'Live Room' },
            { key: 'charts', label: 'Vedic Charts' },
            { key: 'prescriptions', label: `Prescriptions (${remedies.length})` },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key as typeof activeTab)}
              className={
                activeTab === t.key
                  ? 'px-4 py-1.5 rounded-full bg-surface-container-high text-primary font-bold text-label-md'
                  : 'px-4 py-1.5 rounded-full text-on-surface-variant text-label-md hover:text-white'
              }
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          {displayBilling.isPaused ? <Badge tone="saffron">Paused</Badge> : null}
          <div className="px-3 py-1.5 rounded-full bg-surface-container-low border border-outline-variant/50 text-label-sm text-primary flex items-center gap-1.5">
            <MaterialIcon name={displayBilling.isPaused ? 'pause_circle' : 'schedule'} className="text-[16px]" />
            <span>{formatDurationClock(displayBilling.billableSeconds)}</span>
            <span className="hidden sm:inline">•</span>
            <span className="hidden sm:inline">
              {isFreeTrial && displayBilling.trialSecondsRemaining > 0
                ? `Free Trial (${displayBilling.trialSecondsRemaining}s left)`
                : formatInrFromPaise(runningChargePaise)}
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleTogglePause}
            isLoading={pauseSubmitting}
          >
            <MaterialIcon name={displayBilling.isPaused ? 'play_arrow' : 'pause'} className="text-[16px]" />
            <span className="hidden sm:inline">{displayBilling.isPaused ? 'Resume' : 'Pause'}</span>
          </Button>
          <Button variant="danger" size="sm" onClick={handleEndSession}>
            <MaterialIcon name="call_end" className="text-[16px]" />
            <span className="hidden sm:inline">End Session</span>
          </Button>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto p-4 md:p-6 flex flex-col gap-4">
        {/* Mobile Tab Switcher */}
        <div className="flex md:hidden items-center gap-1 bg-surface-container-low p-1 rounded-full">
          {[
            { key: 'room', label: 'Live Room' },
            { key: 'charts', label: 'Charts' },
            { key: 'prescriptions', label: 'Remedies' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key as typeof activeTab)}
              className={
                activeTab === t.key
                  ? 'flex-1 py-1.5 rounded-full bg-surface-container-high text-primary font-bold text-xs'
                  : 'flex-1 py-1.5 rounded-full text-on-surface-variant text-xs'
              }
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="rounded-xl bg-surface-container-low border border-outline-variant/40 px-4 py-2.5 text-xs text-on-surface-variant flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MaterialIcon name="lock" className="text-tertiary text-[16px]" />
            <span>
              This chat is 100% private. Your planetary data and disclosures are strictly sealed
              within this AstroDev Sanctuary.
            </span>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {isFreeTrial &&
            !tickState?.paidContinuationAuthorized &&
            displayBilling.trialSecondsRemaining <= 60 ? (
              <button
                type="button"
                onClick={handleAuthorizePaid}
                className="text-tertiary font-bold underline"
              >
                Free trial ending ({displayBilling.trialSecondsRemaining}s) • Authorize Paid Continuation
              </button>
            ) : null}
            {lowBalance ? (
              <button
                type="button"
                disabled={paused}
                onClick={() => setRechargeOpen(true)}
                className="text-primary font-bold underline"
              >
                Low Wallet Balance ({formatInrFromPaise(user?.walletBalancePaise ?? 0)}) • {paused ? 'Recharge paused' : 'Quick Recharge'}
              </button>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
          <div className="lg:col-span-8 flex flex-col">
            {activeTab === 'room' ? (
              <Card className="flex-1 flex flex-col justify-between min-h-[500px] p-4 md:p-6">
                <div className="space-y-4 overflow-y-auto max-h-[460px] pr-1">
                  {messages.map((m) => {
                    const isAstro = m.senderRole === 'ASTROLOGER';
                    return (
                      <div
                        key={m.id}
                        className={`flex ${isAstro ? 'justify-start' : 'justify-end'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-3 text-body-md ${
                            isAstro
                              ? 'bg-surface-container-high text-on-surface border border-outline-variant/60'
                              : 'bg-primary text-on-primary font-medium'
                          }`}
                        >
                          <div>{m.content}</div>
                        </div>
                      </div>
                    );
                  })}
                  {peerTyping ? (
                    <div className="text-xs text-primary animate-pulse">
                      Acharya Dev Sharma is typing...
                    </div>
                  ) : null}
                </div>

                <div className="mt-4 pt-3 border-t border-outline-variant/50 space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setDraft(q)}
                        className="px-2.5 py-1 rounded-full bg-surface-container-low border border-outline-variant text-[11px] text-on-surface-variant hover:text-primary"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={handleSend} className="flex gap-3">
                    <input
                      value={draft}
                      onChange={(e) => {
                        setDraft(e.target.value);
                        socketRef.current?.emit('session:typing', {
                          sessionId: canonicalSessionId,
                          isTyping: e.target.value.length > 0,
                        });
                      }}
                      placeholder="Ask Acharya Dev Sharma your question..."
                      className="flex-1 h-11 rounded-full bg-surface-container-lowest border border-outline-variant px-5 text-body-md text-on-surface focus:outline-none focus:border-primary"
                    />
                    <Button type="submit">Send</Button>
                  </form>
                </div>
              </Card>
            ) : null}

            {activeTab === 'charts' ? (
              <Card className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline-md text-headline-md text-white">
                    Live Shared Lagna D-1 / D-9 ({chart.ascendant.sign})
                  </h2>
                  <Button size="sm" variant="outline" onClick={() => setChartModalOpen(true)}>
                    Expand Chart
                  </Button>
                </div>
                <NorthIndianChart
                  planets={chart.planets}
                  ascendantSignIndex={chart.ascendant.signIndex}
                  ascendantLongitude={chart.ascendant.longitude}
                  showControls
                />
              </Card>
            ) : null}

            {activeTab === 'prescriptions' ? (
              <Card className="space-y-4">
                <h2 className="font-headline-md text-headline-md text-white">
                  Sanctuary Remedies & Prescriptions
                </h2>
                {remedies.length > 0 ? (
                  <ul className="space-y-2.5">
                    {remedies.map((rem, i) => (
                      <li
                        key={i}
                        className="rounded-xl bg-surface-container-lowest border border-primary/40 p-4 text-body-sm text-primary"
                      >
                        • {rem}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-body-sm text-on-surface-variant">
                    Any Mantra, Rudraksha, or Pooja Sankalp prescribed by Acharya Dev Sharma during
                    this session appears here and is saved permanently in your Dashboard.
                  </p>
                )}
              </Card>
            ) : null}
          </div>

          {/* Right Telemetry Sidebar matching index.html_9 */}
          <div className="lg:col-span-4 space-y-4">
            <Card className="space-y-2">
              <div className="text-label-sm uppercase text-outline">Active Consultation</div>
              <div className="flex justify-between text-body-sm">
                <span className="text-on-surface-variant">Billable Elapsed</span>
                <strong className="text-white">{formatDurationClock(displayBilling.billableSeconds)}</strong>
              </div>
              {displayBilling.pausedSeconds > 0 ? (
                <div className="flex justify-between text-body-sm">
                  <span className="text-on-surface-variant">Paused Excluded</span>
                  <strong className="text-[#f08a2c]">{formatDurationClock(displayBilling.pausedSeconds)}</strong>
                </div>
              ) : null}
              <div className="flex justify-between text-body-sm">
                <span className="text-on-surface-variant">Rate</span>
                <strong className="text-primary">{formatInrFromPaise(ratePaisePerMin)}/min</strong>
              </div>
              <div className="flex justify-between text-body-sm">
                <span className="text-on-surface-variant">Running Charge</span>
                <strong className="text-tertiary">{formatInrFromPaise(runningChargePaise)}</strong>
              </div>
            </Card>

            <Card className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-label-sm uppercase text-outline">Birth Chart Data</span>
                <button
                  type="button"
                  onClick={() => setChartModalOpen(true)}
                  className="text-xs text-primary hover:underline"
                >
                  View Full SVG
                </button>
              </div>
              <div className="font-semibold text-white">
                {birth?.fullName ?? sessionQuery.data?.booking.user.fullName ?? 'Seeker'}
              </div>
              <div className="text-xs text-on-surface-variant">
                {birth
                  ? `${birth.birthDate} at ${birth.birthTime} • ${birth.birthPlace}`
                  : '1994-08-14 at 16:25 • Varanasi, India'}
              </div>
              <div className="text-xs text-primary pt-1">
                Lagna: {chart.ascendant.sign} • Rashi: {chart.moonSign}
              </div>
            </Card>

            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-label-sm uppercase text-outline">Wallet Balance</span>
                <span className="font-bold text-primary">
                  {formatInrFromPaise(user?.walletBalancePaise ?? 0)}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full"
                disabled={paused}
                onClick={() => setRechargeOpen(true)}
              >
                {paused ? 'Recharge paused' : '+ Add Money Instantly'}
              </Button>
              {paused && <p role="status" className="text-xs">{notice}</p>}
            </Card>
          </div>
        </div>
      </main>

      <Modal open={chartModalOpen} onClose={() => setChartModalOpen(false)} title="Full Kundli Overlay" size="lg">
        <NorthIndianChart
          planets={chart.planets}
          ascendantSignIndex={chart.ascendant.signIndex}
          ascendantLongitude={chart.ascendant.longitude}
          showControls
        />
      </Modal>

      <Modal open={rechargeOpen} onClose={() => setRechargeOpen(false)} title="Quick Wallet Recharge" size="sm">
        <div className="space-y-4">
          <p className="text-body-sm text-on-surface-variant">
            {paused ? notice : 'Top up without interrupting your consultation.'}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {quickAmounts.map((amt) => (
              <Button
                key={amt}
                size="sm"
                disabled={paused}
                variant={amt === config?.minRechargeInr ? 'primary' : 'outline'}
                isLoading={recharging}
                onClick={() => handleQuickRecharge(amt)}
              >
                +₹{amt}
              </Button>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
