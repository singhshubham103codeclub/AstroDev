'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { io, type Socket } from 'socket.io-client';
import { Badge, Button, Card, MaterialIcon } from '@astrodev/ui';
import { calculateJanamKundli, formatDurationClock, formatInrFromPaise } from '@astrodev/utils';
import { NorthIndianChart } from '@/components/astrology/NorthIndianChart';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

interface MessageItem {
  id: string;
  senderRole: string;
  content: string;
  createdAt: string;
}

export default function ConsultationWorkspacePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, accessToken } = useAuthStore();
  const sessionId = params.id;

  const [activeTab, setActiveTab] = useState<'room' | 'charts' | 'prescriptions'>('room');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [connectionState, setConnectionState] = useState<'CONNECTED' | 'RECONNECTING'>('CONNECTED');
  const [messages, setMessages] = useState<MessageItem[]>([
    {
      id: 'welcome-1',
      senderRole: 'ASTROLOGER',
      content: 'Namaste! Welcome to the AstroDev Encrypted Sanctuary. I am reviewing your Lagna & Dasha coordinates now. How may I guide you today?',
      createdAt: new Date().toISOString(),
    },
  ]);
  const [draft, setDraft] = useState('');
  const socketRef = useRef<Socket | null>(null);

  const sampleChart = calculateJanamKundli({
    birthDate: '1994-08-14',
    birthTime: '16:25',
    latitude: 25.3176,
    longitude: 82.9739,
    timezoneOffsetMinutes: 330,
  });

  useEffect(() => {
    const timer = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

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
      socket.emit('session:join', { sessionId });
    });
    socket.on('disconnect', () => setConnectionState('RECONNECTING'));
    socket.on('session:message', (msg: MessageItem) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, sessionId]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const content = draft.trim();
    if (!content) return;
    setDraft('');

    if (socketRef.current?.connected) {
      socketRef.current.emit('session:message', { sessionId, content });
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: `local-${Date.now()}`,
          senderRole: user?.role ?? 'CUSTOMER',
          content,
          createdAt: new Date().toISOString(),
        },
      ]);
      if (accessToken) {
        await apiRequest(`/consultations/${sessionId}/messages`, {
          method: 'POST',
          token: accessToken,
          body: JSON.stringify({ content }),
        }).catch(() => undefined);
      }
    }
  }

  async function handleEndSession() {
    if (accessToken) {
      await apiRequest(`/consultations/${sessionId}/end`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({}),
      }).catch(() => undefined);
    }
    router.push(`/consultation/${sessionId}/completed`);
  }

  const runningChargePaise = Math.ceil(elapsedSeconds / 60) * 2100;

  return (
    <div className="theme-dashboard min-h-screen bg-surface-container-lowest text-on-surface flex flex-col justify-between">
      {/* Workspace Header matching index.html_9 */}
      <header className="w-full bg-surface-container-lowest/95 border-b border-outline-variant/50 px-4 md:px-8 h-16 flex items-center justify-between">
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
                Acharya Dev Sharma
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
            { key: 'prescriptions', label: 'Prescriptions' },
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

        <div className="flex items-center gap-3">
          <div className="px-3 py-1.5 rounded-full bg-surface-container-low border border-outline-variant/50 text-label-sm text-primary flex items-center gap-1.5">
            <MaterialIcon name="schedule" className="text-[16px]" />
            <span>{formatDurationClock(elapsedSeconds)}</span>
            <span>•</span>
            <span>{formatInrFromPaise(runningChargePaise)}</span>
          </div>
          <Button variant="danger" size="sm" onClick={handleEndSession}>
            <MaterialIcon name="call_end" className="text-[16px]" />
            End Session
          </Button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 md:p-6 flex flex-col gap-4">
        <div className="rounded-xl bg-surface-container-low border border-outline-variant/40 px-4 py-2.5 text-xs text-on-surface-variant flex items-center gap-2">
          <MaterialIcon name="lock" className="text-tertiary text-[16px]" />
          <span>
            This chat is 100% private. Your planetary data and disclosures are strictly sealed
            within this AstroDev Sanctuary.
          </span>
        </div>

        {activeTab === 'room' ? (
          <Card className="flex-1 flex flex-col justify-between min-h-[520px] p-4 md:p-6">
            <div className="space-y-4 overflow-y-auto max-h-[480px] pr-1">
              {messages.map((m) => {
                const isAstro = m.senderRole === 'ASTROLOGER';
                return (
                  <div
                    key={m.id}
                    className={`flex ${isAstro ? 'justify-start' : 'justify-end'}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-2xl px-4 py-3 text-body-md ${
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
            </div>

            <form onSubmit={handleSend} className="mt-4 pt-4 border-t border-outline-variant/50 flex gap-3">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Ask Acharya Dev Sharma your question..."
                className="flex-1 h-11 rounded-full bg-surface-container-lowest border border-outline-variant px-5 text-body-md text-on-surface focus:outline-none focus:border-primary"
              />
              <Button type="submit">Send</Button>
            </form>
          </Card>
        ) : null}

        {activeTab === 'charts' ? (
          <Card className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <NorthIndianChart
              planets={sampleChart.planets}
              ascendantSignIndex={sampleChart.ascendant.signIndex}
            />
            <div className="space-y-3">
              <Badge tone="gold">Live Shared Lagna D-1</Badge>
              <h2 className="font-headline-md text-headline-md text-white">
                {sampleChart.ascendant.sign} Ascendant
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Moon Sign: {sampleChart.moonSign} • Nakshatra: {sampleChart.nakshatra} (Pada{' '}
                {sampleChart.nakshatraPada})
              </p>
            </div>
          </Card>
        ) : null}

        {activeTab === 'prescriptions' ? (
          <Card className="space-y-4">
            <h2 className="font-headline-md text-headline-md text-white">
              Sanctuary Remedies & Prescriptions
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              Any Mantra, Rudraksha, or Pooja Sankalp prescribed by Acharya Dev Sharma during this
              session appears here and is saved permanently in your Dashboard.
            </p>
          </Card>
        ) : null}
      </main>
    </div>
  );
}
