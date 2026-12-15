'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import type {
  ConsultationSessionEndEvent,
  ConsultationSessionTickEvent,
} from '@astrodev/types';
import { Badge, Button, Drawer, MaterialIcon, useToast } from '@astrodev/ui';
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

interface CallSessionData {
  id: string;
  status: string;
  ratePaisePerMin: number;
  startedAt: string | null;
  totalPausedSeconds?: number;
  billedSeconds?: number;
  billing?: ConsultationSessionTickEvent;
  astrologer: { displayName: string };
  messages: ConsultationChatMessage[];
  booking: {
    id: string;
    format: 'AUDIO' | 'VIDEO' | 'CHAT';
    isFreeTrial?: boolean;
    birthProfile: {
      birthDate: string;
      birthTime: string;
      latitude: number;
      longitude: number;
      timezoneOffsetMinutes: number;
    } | null;
  };
}

export default function LiveCallSuitePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { user, accessToken, updateWalletBalance } = useAuthStore();
  const [callState, setCallState] = useState<'CONNECTING' | 'ACTIVE' | 'PAUSED' | 'RECONNECTING'>('ACTIVE');
  const [mode, setMode] = useState<'AUDIO' | 'VIDEO'>('VIDEO');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [pauseSubmitting, setPauseSubmitting] = useState(false);
  const [showKundliShare, setShowKundliShare] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [chatMessages, setChatMessages] = useState<ConsultationChatMessage[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [tickState, setTickState] = useState<ConsultationSessionTickEvent | null>(null);
  const [rtcStatus, setRtcStatus] = useState<string>('Checking RTC provider...');
  const [hasLiveCam, setHasLiveCam] = useState(false);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const hasConnectedOnceRef = useRef(false);

  const sessionQuery = useQuery({
    queryKey: ['call-session', params.id],
    queryFn: async () => {
      const s = await apiRequest<CallSessionData>(`/consultations/${params.id}`, {
        token: accessToken,
      });
      if (s.status === 'SCHEDULED' || s.status === 'WAITING') {
        const started = await apiRequest<CallSessionData>(`/consultations/${s.id}/start`, {
          method: 'POST',
          token: accessToken,
        }).catch(() => null);
        return started ?? s;
      }
      return s;
    },
    enabled: Boolean(accessToken),
  });

  const canonicalSessionId = sessionQuery.data?.id ?? params.id;

  useEffect(() => {
    if (!sessionQuery.data) return;
    if (sessionQuery.data.booking.format === 'AUDIO') setMode('AUDIO');
    if (sessionQuery.data.messages.length > 0) {
      setChatMessages((prev) => reconcileConsultationMessages(sessionQuery.data.messages, prev));
    }
    if (sessionQuery.data.billing) {
      setTickState(sessionQuery.data.billing);
    }
    if (sessionQuery.data.status === 'PAUSED') {
      setCallState('PAUSED');
    } else if (sessionQuery.data.status === 'COMPLETED') {
      router.replace(`/consultation/${sessionQuery.data.id}/completed`);
    }
    if (sessionQuery.data.startedAt) {
      setElapsed(
        Math.max(
          0,
          Math.floor((Date.now() - new Date(sessionQuery.data.startedAt).getTime()) / 1000) -
            (sessionQuery.data.totalPausedSeconds ?? 0),
        ),
      );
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
    if (callState !== 'ACTIVE' || tickState?.status === 'PAUSED' || tickState?.status === 'COMPLETED') {
      return;
    }
    const t = setInterval(() => {
      setElapsed((s) => s + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [callState, tickState?.status]);

  useEffect(() => {
    if (!accessToken) {
      setRtcStatus('Sign in to request live RTC room token');
      return;
    }
    apiRequest<{ isConfigured: boolean; provider: string }>(
      `/consultations/${canonicalSessionId}/media-token`,
      { method: 'POST', token: accessToken },
    )
      .then((res) => {
        setRtcStatus(
          res.isConfigured
            ? `RTC Ready (${res.provider})`
            : `RTC Provider (${res.provider}) awaiting RTC_WS_URL / RTC_API_SECRET credentials`,
        );
      })
      .catch(() => setRtcStatus('Session media signaling standby'));
  }, [accessToken, canonicalSessionId]);

  // Attempt local camera preview in VIDEO mode when available; safely fallback in headless/denied environments
  useEffect(() => {
    if (mode !== 'VIDEO' || cameraOff || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setHasLiveCam(false);
      return;
    }
    let stream: MediaStream | null = null;
    let active = true;
    navigator.mediaDevices
      .getUserMedia({ video: true, audio: false })
      .then((s) => {
        if (!active) {
          s.getTracks().forEach((tr) => tr.stop());
          return;
        }
        stream = s;
        setHasLiveCam(true);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = s;
        }
      })
      .catch(() => setHasLiveCam(false));

    return () => {
      active = false;
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [mode, cameraOff]);

  useEffect(() => {
    if (!accessToken) return;
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4000';
    const socket = io(`${wsUrl}/consultations`, { auth: { token: accessToken } });
    socketRef.current = socket;
    socket.on('connect', () => {
      setCallState((prev) => (prev === 'PAUSED' ? 'PAUSED' : 'ACTIVE'));
      const eventName = hasConnectedOnceRef.current ? 'session:reconnect' : 'session:join';
      hasConnectedOnceRef.current = true;
      socket.emit(eventName, { sessionId: canonicalSessionId });
    });
    socket.on('disconnect', () => setCallState('RECONNECTING'));
    socket.on('session:state', (snapshot: CallSessionData) => {
      if (snapshot.messages?.length) {
        setChatMessages((prev) => reconcileConsultationMessages(snapshot.messages, prev));
      }
      if (snapshot.billing) {
        setTickState(snapshot.billing);
        setCallState(snapshot.billing.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE');
      }
    });
    socket.on('session:tick', (tick: ConsultationSessionTickEvent) => {
      setTickState(tick);
      setCallState(tick.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE');
      if (typeof tick.availableBalancePaise === 'number' && user?.role === 'CUSTOMER') {
        updateWalletBalance(Math.max(0, tick.availableBalancePaise));
      }
    });
    socket.on('session:message', (msg: ConsultationChatMessage) => {
      setChatMessages((prev) => mergeConsultationMessage(prev, msg));
    });
    socket.on('session:end', (evt: ConsultationSessionEndEvent) => {
      if (evt.reason === 'INSUFFICIENT_BALANCE_AUTO_END') {
        toast.error('Call ended automatically because wallet balance reached zero.');
      } else if (evt.reason === 'FREE_TRIAL_LIMIT_REACHED') {
        toast.info('Your 300-second free trial concluded cleanly.');
      } else {
        toast.success('Consultation call settled.');
      }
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
  }, [accessToken, canonicalSessionId, router, toast, updateWalletBalance, user?.role]);

  async function handleTogglePause() {
    if (!accessToken || pauseSubmitting) return;
    setPauseSubmitting(true);
    try {
      const isCurrentlyPaused = callState === 'PAUSED' || tickState?.status === 'PAUSED';
      await apiRequest(`/consultations/${canonicalSessionId}/${isCurrentlyPaused ? 'resume' : 'pause'}`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify(isCurrentlyPaused ? {} : { reason: 'Participant paused call' }),
      });
      setCallState(isCurrentlyPaused ? 'ACTIVE' : 'PAUSED');
      toast.info(isCurrentlyPaused ? 'Call resumed — billing active.' : 'Call paused — billing timer halted.');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setPauseSubmitting(false);
    }
  }

  async function handleEndCall() {
    if (accessToken) {
      await apiRequest(`/consultations/${canonicalSessionId}/end`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({}),
      }).catch(() => undefined);
    }
    router.push(`/consultation/${canonicalSessionId}/completed`);
  }

  function handleSendInCallChat(e: React.FormEvent) {
    e.preventDefault();
    const content = chatDraft.trim();
    if (!content) return;
    setChatDraft('');
    const clientMessageId = createClientMessageId();
    if (socketRef.current?.connected) {
      socketRef.current.emit('session:message', {
        sessionId: canonicalSessionId,
        content,
        clientMessageId,
      });
    } else {
      setChatMessages((prev) =>
        mergeConsultationMessage(prev, {
          id: `local-${clientMessageId}`,
          clientMessageId,
          senderRole: user?.role ?? 'CUSTOMER',
          content,
        }),
      );
      if (accessToken) {
        apiRequest<ConsultationChatMessage>(`/consultations/${canonicalSessionId}/messages`, {
          method: 'POST',
          token: accessToken,
          body: JSON.stringify({ content, clientMessageId }),
        })
          .then((saved) => {
            setChatMessages((prev) => mergeConsultationMessage(prev, saved));
          })
          .catch(() => undefined);
      }
    }
  }

  const rate = sessionQuery.data?.ratePaisePerMin ?? (mode === 'AUDIO' ? 3100 : 4100);
  const displayBilling = resolveDisplayedBilling(
    tickState,
    elapsed,
    rate,
    Boolean(sessionQuery.data?.booking.isFreeTrial),
  );
  const billed = displayBilling.runningChargePaise;

  return (
    <div className="min-h-screen bg-[#120a02] text-[#f3e0c4] flex flex-col justify-between p-4 md:p-6 zodiac-bg">
      {/* Top Bar */}
      <div className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-4 bg-[#1a1205]/90 border border-[#382813] rounded-2xl px-5 py-3">
        <div className="flex items-center gap-3">
          <MaterialIcon name="verified_user" className="text-[#5edf7e]" />
          <div>
            <div className="font-heading font-bold text-white">
              {sessionQuery.data?.astrologer.displayName ?? 'Acharya Dev Sharma'} •{' '}
              {formatInrFromPaise(rate)}/min {mode}
            </div>
            <div className="text-xs text-[#c5b49d]">
              {rtcStatus} • {formatInrFromPaise(billed)} billed
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex bg-[#241a09] p-1 rounded-full border border-[#382813]">
            <button
              type="button"
              onClick={() => setMode('AUDIO')}
              className={`px-3 py-1 rounded-full text-xs font-bold ${
                mode === 'AUDIO' ? 'bg-[#d9961a] text-[#1c1304]' : 'text-[#c5b49d]'
              }`}
            >
              Audio Mode
            </button>
            <button
              type="button"
              onClick={() => setMode('VIDEO')}
              className={`px-3 py-1 rounded-full text-xs font-bold ${
                mode === 'VIDEO' ? 'bg-[#f7ee7a] text-[#1c1304]' : 'text-[#c5b49d]'
              }`}
            >
              Video + Kundli
            </button>
          </div>
          <Badge tone={callState === 'RECONNECTING' || callState === 'PAUSED' ? 'saffron' : 'emerald'}>
            {callState === 'RECONNECTING'
              ? 'Reconnecting...'
              : callState === 'PAUSED'
                ? `Paused (${formatDurationClock(displayBilling.billableSeconds)})`
                : `Live ${formatDurationClock(displayBilling.billableSeconds)}`}
          </Badge>
        </div>
      </div>

      {/* Main Stage */}
      <div className="max-w-6xl w-full mx-auto my-6 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div
          className={`${
            mode === 'VIDEO' && showKundliShare ? 'lg:col-span-7' : 'lg:col-span-12'
          } rounded-3xl bg-[#1a1205] border border-[#382813] p-6 md:p-8 min-h-[420px] flex flex-col items-center justify-center relative overflow-hidden`}
        >
          {callState === 'RECONNECTING' ? (
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="w-28 h-28 rounded-full border-4 border-[#f08a2c]/60 flex items-center justify-center animate-pulse">
                <MaterialIcon name="wifi_protected_setup" className="text-4xl text-[#f7ee7a]" />
              </div>
              <div className="font-heading text-title text-white">Reconnecting — please wait...</div>
              <p className="text-xs text-[#c5b49d]">
                Syncing server billing & Sanctuary room socket automatically...
              </p>
            </div>
          ) : callState === 'PAUSED' ? (
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="w-28 h-28 rounded-full border-4 border-[#f08a2c]/60 flex items-center justify-center">
                <MaterialIcon name="pause_circle" className="text-4xl text-[#f7ee7a]" />
              </div>
              <div className="font-heading text-title text-white">Consultation Paused</div>
              <p className="text-xs text-[#c5b49d]">
                Billing timer is halted in PostgreSQL until either participant resumes.
              </p>
              <Button size="sm" variant="outline" onClick={handleTogglePause} isLoading={pauseSubmitting}>
                Resume Call
              </Button>
            </div>
          ) : mode === 'AUDIO' ? (
            <div className="flex flex-col items-center gap-6">
              <div className="relative flex items-center justify-center">
                <div className="absolute w-44 h-44 rounded-full border border-[#d9961a]/40 pulse-ring-1" />
                <div className="absolute w-56 h-56 rounded-full border border-[#f08a2c]/25 pulse-ring-2" />
                <img
                  src="/images/acharya-meditation-thumb.png"
                  alt="Acharya Dev Sharma"
                  className="w-32 h-32 rounded-full object-cover ring-4 ring-[#d9961a]/60 relative z-10"
                />
              </div>
              <div className="flex items-center gap-1.5 h-10">
                {[0, 0.2, 0.4, 0.1, 0.3, 0.15, 0.35].map((delay, idx) => (
                  <span
                    key={idx}
                    style={{ animationDelay: `${delay}s` }}
                    className="w-1.5 bg-[#f7ee7a] rounded-full wave-bar"
                  />
                ))}
              </div>
              <p className="text-body-sm text-[#c5b49d]">256-Bit Vedic Encrypted Audio Line (Opus 48kHz)</p>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-4">
              <img
                src="/images/acharya-video-bg.png"
                alt="Acharya Dev Sharma Video Feed"
                className="w-full max-h-[360px] object-cover rounded-2xl border border-[#382813]"
              />
              {!cameraOff ? (
                hasLiveCam ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-32 h-24 rounded-2xl object-cover border-2 border-[#f08a2c] absolute bottom-6 right-6 shadow-xl"
                  />
                ) : (
                  <img
                    src="/images/client-self-view.png"
                    alt="Client Self View"
                    className="w-28 h-28 rounded-2xl object-cover border-2 border-[#f08a2c] absolute bottom-6 right-6 shadow-xl"
                  />
                )
              ) : null}
            </div>
          )}
        </div>

        {mode === 'VIDEO' && showKundliShare ? (
          <div className="lg:col-span-5 rounded-3xl bg-[#1a1205] border border-[#382813] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-heading font-bold text-white">Kundli Screen Share (D-1)</h2>
              <Badge tone="gold">Live Sync</Badge>
            </div>
            <NorthIndianChart
              planets={chart.planets}
              ascendantSignIndex={chart.ascendant.signIndex}
              ascendantLongitude={chart.ascendant.longitude}
            />
          </div>
        ) : null}
      </div>

      {/* Controls Bar */}
      <div className="max-w-xl w-full mx-auto bg-[#1a1205]/95 border border-[#382813] rounded-full px-5 py-3 flex flex-wrap items-center justify-center gap-3 shadow-2xl">
        <button
          type="button"
          onClick={() => setMuted((v) => !v)}
          className={`w-11 h-11 rounded-full flex items-center justify-center border ${
            muted ? 'bg-[#e04f5f]/20 border-[#e04f5f] text-[#e04f5f]' : 'bg-[#241a09] border-[#382813] text-white'
          }`}
          aria-label="Toggle microphone"
        >
          <MaterialIcon name={muted ? 'mic_off' : 'mic'} />
        </button>
        {mode === 'VIDEO' ? (
          <>
            <button
              type="button"
              onClick={() => setCameraOff((v) => !v)}
              className={`w-11 h-11 rounded-full flex items-center justify-center border ${
                cameraOff ? 'bg-[#e04f5f]/20 border-[#e04f5f] text-[#e04f5f]' : 'bg-[#241a09] border-[#382813] text-white'
              }`}
              aria-label="Toggle camera"
            >
              <MaterialIcon name={cameraOff ? 'videocam_off' : 'videocam'} />
            </button>
            <button
              type="button"
              onClick={() => setShowKundliShare((v) => !v)}
              className="w-11 h-11 rounded-full bg-[#241a09] border border-[#382813] text-[#f7ee7a] flex items-center justify-center"
              aria-label="Toggle Kundli share"
            >
              <MaterialIcon name="auto_awesome" />
            </button>
          </>
        ) : null}
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="w-11 h-11 rounded-full bg-[#241a09] border border-[#382813] text-[#5edf7e] flex items-center justify-center"
          aria-label="Open in-call chat"
        >
          <MaterialIcon name="chat" />
        </button>
        <button
          type="button"
          onClick={handleTogglePause}
          disabled={pauseSubmitting}
          className={`w-11 h-11 rounded-full flex items-center justify-center border ${
            callState === 'PAUSED'
              ? 'bg-[#f08a2c]/20 border-[#f08a2c] text-[#f7ee7a]'
              : 'bg-[#241a09] border-[#382813] text-white'
          }`}
          aria-label={callState === 'PAUSED' ? 'Resume consultation' : 'Pause consultation'}
        >
          <MaterialIcon name={callState === 'PAUSED' ? 'play_arrow' : 'pause'} />
        </button>
        <Button variant="danger" onClick={handleEndCall}>
          <MaterialIcon name="call_end" />
          End Call
        </Button>
      </div>

      <Drawer open={chatOpen} onClose={() => setChatOpen(false)} title="In-Call Sanctuary Chat" side="right">
        <div className="flex flex-col h-full justify-between gap-4">
          <div className="space-y-3 overflow-y-auto flex-1">
            {chatMessages.length > 0 ? (
              chatMessages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl p-3 text-body-sm ${
                    m.senderRole === 'ASTROLOGER'
                      ? 'bg-surface-container text-on-surface'
                      : 'bg-primary text-on-primary font-medium ml-6'
                  }`}
                >
                  {m.content}
                </div>
              ))
            ) : (
              <p className="text-body-sm text-on-surface-variant">
                Send questions or birth notes directly to Acharya Dev Sharma during your call.
              </p>
            )}
          </div>
          <form onSubmit={handleSendInCallChat} className="flex gap-2">
            <input
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder="Type a message..."
              className="flex-1 h-10 rounded-full bg-surface-container-low border border-outline-variant px-4 text-sm text-white"
            />
            <Button type="submit" size="sm">
              Send
            </Button>
          </form>
        </div>
      </Drawer>
    </div>
  );
}
