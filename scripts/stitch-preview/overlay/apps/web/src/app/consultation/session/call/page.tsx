'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { Badge, Button, Drawer, MaterialIcon } from '@astrodev/ui';
import { calculateJanamKundli, formatDurationClock, formatInrFromPaise } from '@astrodev/utils';
import { NorthIndianChart } from '@/components/astrology/NorthIndianChart';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { fetchMe } from '@/services/sanctuary.service';

interface CallSessionData {
  id: string;
  status: string;
  ratePaisePerMin: number;
  startedAt: string | null;
  astrologer: { displayName: string };
  messages: Array<{ id: string; senderRole: string; content: string }>;
  booking: {
    id: string;
    format: 'AUDIO' | 'VIDEO' | 'CHAT';
    birthProfile: {
      birthDate: string;
      birthTime: string;
      latitude: number;
      longitude: number;
      timezoneOffsetMinutes: number;
    } | null;
  };
}

function LiveCallSuitePageContent() {
  const params = { id: useSearchParams().get('id') ?? '' };
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, accessToken, setUser } = useAuthStore();
  const [callState, setCallState] = useState<'CONNECTING' | 'ACTIVE' | 'RECONNECTING'>('ACTIVE');
  const [mode, setMode] = useState<'AUDIO' | 'VIDEO'>('VIDEO');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [showKundliShare, setShowKundliShare] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [chatMessages, setChatMessages] = useState<Array<{ id: string; senderRole: string; content: string }>>([]);
  const [elapsed, setElapsed] = useState(0);
  const [rtcStatus, setRtcStatus] = useState<string>('Checking RTC provider...');
  const [hasLiveCam, setHasLiveCam] = useState(false);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const socketRef = useRef<Socket | null>(null);

  const sessionQuery = useQuery({
    queryKey: ['call-session', params.id],
    queryFn: async () => {
      const s = await apiRequest<CallSessionData>(`/consultations/${params.id}`, {
        token: accessToken,
      });
      if (s.status === 'SCHEDULED' || s.status === 'WAITING') {
        await apiRequest(`/consultations/${s.booking.id}/start`, {
          method: 'POST',
          token: accessToken,
        }).catch(() => undefined);
      }
      return s;
    },
    enabled: Boolean(accessToken),
  });

  useEffect(() => {
    if (!sessionQuery.data) return;
    if (sessionQuery.data.booking.format === 'AUDIO') setMode('AUDIO');
    if (sessionQuery.data.messages.length > 0) setChatMessages(sessionQuery.data.messages);
    if (sessionQuery.data.startedAt) {
      setElapsed(
        Math.max(
          0,
          Math.floor((Date.now() - new Date(sessionQuery.data.startedAt).getTime()) / 1000),
        ),
      );
    }
  }, [sessionQuery.data]);

  const birth = sessionQuery.data?.booking.birthProfile;
  const chart = calculateJanamKundli({
    birthDate: birth?.birthDate ?? '1994-08-14',
    birthTime: birth?.birthTime ?? '16:25',
    latitude: birth?.latitude ?? 25.3176,
    longitude: birth?.longitude ?? 82.9739,
    timezoneOffsetMinutes: birth?.timezoneOffsetMinutes ?? 330,
  });

  useEffect(() => {
    const t = setInterval(() => {
      if (callState === 'ACTIVE') setElapsed((s) => s + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [callState]);

  useEffect(() => {
    if (!accessToken) {
      setRtcStatus('Sign in to request live RTC room token');
      return;
    }
    apiRequest<{ isConfigured: boolean; provider: string }>(
      `/consultations/${params.id}/media-token`,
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
  }, [accessToken, params.id]);

  // Attempt local camera preview in VIDEO mode when available; safely fallback in headless/denied environments
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_ASTRODEV_PREVIEW === '1' || mode !== 'VIDEO' || cameraOff || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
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
    if (!accessToken || process.env.NEXT_PUBLIC_ASTRODEV_PREVIEW === '1') return;
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4000';
    const socket = io(`${wsUrl}/consultations`, { auth: { token: accessToken } });
    socketRef.current = socket;
    socket.on('connect', () => {
      setCallState('ACTIVE');
      socket.emit('session:join', { sessionId: params.id });
    });
    socket.on('disconnect', () => setCallState('RECONNECTING'));
    socket.on('session:message', (msg: { id: string; senderRole: string; content: string }) => {
      setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });
    return () => {
      socket.disconnect();
    };
  }, [accessToken, params.id]);

  async function handleEndCall() {
    if (accessToken) {
      await apiRequest(`/consultations/${params.id}/end`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({}),
      }).catch(() => undefined);
    }
    if (accessToken) {
      await fetchMe(accessToken).then(setUser).catch(() => undefined);
      await Promise.all([
        queryClient.invalidateQueries({queryKey:['my-bookings']}),
        queryClient.invalidateQueries({queryKey:['wallet-summary']}),
        queryClient.invalidateQueries({queryKey:['dashboard-wallet']}),
      ]);
    }
    router.push(`/consultation/session/completed/?id=${encodeURIComponent(params.id)}`);
  }

  function handleSendInCallChat(e: React.FormEvent) {
    e.preventDefault();
    const content = chatDraft.trim();
    if (!content) return;
    setChatDraft('');
    if (socketRef.current?.connected) {
      socketRef.current.emit('session:message', { sessionId: params.id, content });
    } else {
      setChatMessages((prev) => [
        ...prev,
        { id: `local-${Date.now()}`, senderRole: user?.role ?? 'CUSTOMER', content },
      ]);
      if (accessToken) void apiRequest(`/consultations/${params.id}/messages`, {method:'POST',token:accessToken,body:JSON.stringify({content})}).catch(()=>undefined);
    }
  }

  const rate = sessionQuery.data?.ratePaisePerMin ?? (mode === 'AUDIO' ? 3100 : 4100);
  const billed = Math.max(0, Math.ceil(elapsed / 60)) * rate;

  return (
    <div className="min-h-screen bg-[#120a02] text-[#f3e0c4] flex flex-col justify-between p-4 md:p-6 zodiac-bg">
      <p className="text-center text-sm text-[#f7ee7a] mb-3">Private preview · simulated call. Camera and real media are off.</p>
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
          <Badge tone={callState === 'RECONNECTING' ? 'saffron' : 'emerald'}>
            {callState === 'RECONNECTING' ? 'Reconnecting...' : `Live ${formatDurationClock(elapsed)}`}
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
                Wallet deduction paused automatically during network interruption.
              </p>
              <Button size="sm" variant="outline" onClick={() => setCallState('ACTIVE')}>
                Resume Line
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

export default function LiveCallSuitePage() {
  return <Suspense fallback={<div className="p-6">Loading session…</div>}><LiveCallSuitePageContent /></Suspense>;
}
