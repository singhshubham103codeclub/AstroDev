'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Badge, Button, MaterialIcon } from '@astrodev/ui';
import { calculateJanamKundli, formatDurationClock } from '@astrodev/utils';
import { NorthIndianChart } from '@/components/astrology/NorthIndianChart';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

export default function LiveCallSuitePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { accessToken } = useAuthStore();
  const [mode, setMode] = useState<'AUDIO' | 'VIDEO'>('VIDEO');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [showKundliShare, setShowKundliShare] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [rtcStatus, setRtcStatus] = useState<string>('Checking RTC provider...');

  const chart = calculateJanamKundli({
    birthDate: '1994-08-14',
    birthTime: '16:25',
    latitude: 25.3176,
    longitude: 82.9739,
    timezoneOffsetMinutes: 330,
  });

  useEffect(() => {
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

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

  async function handleEndCall() {
    if (accessToken) {
      await apiRequest(`/consultations/${params.id}/end`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({}),
      }).catch(() => undefined);
    }
    router.push(`/consultation/${params.id}/completed`);
  }

  return (
    <div className="min-h-screen bg-[#120a02] text-[#f3e0c4] flex flex-col justify-between p-4 md:p-6 zodiac-bg">
      {/* Top Bar */}
      <div className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-4 bg-[#1a1205]/90 border border-[#382813] rounded-2xl px-5 py-3">
        <div className="flex items-center gap-3">
          <MaterialIcon name="verified_user" className="text-[#5edf7e]" />
          <div>
            <div className="font-heading font-bold text-white">
              Acharya Dev Sharma • {mode === 'AUDIO' ? '₹31/min Audio' : '₹41/min Video'}
            </div>
            <div className="text-xs text-[#c5b49d]">{rtcStatus}</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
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
          <Badge tone="emerald">Live {formatDurationClock(elapsed)}</Badge>
        </div>
      </div>

      {/* Main Stage */}
      <div className="max-w-6xl w-full mx-auto my-6 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div
          className={`${
            mode === 'VIDEO' && showKundliShare ? 'lg:col-span-7' : 'lg:col-span-12'
          } rounded-3xl bg-[#1a1205] border border-[#382813] p-8 min-h-[420px] flex flex-col items-center justify-center relative overflow-hidden`}
        >
          {mode === 'AUDIO' ? (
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
                {[0, 0.2, 0.4, 0.1, 0.3].map((delay, idx) => (
                  <span
                    key={idx}
                    style={{ animationDelay: `${delay}s` }}
                    className="w-1.5 bg-[#f7ee7a] rounded-full wave-bar"
                  />
                ))}
              </div>
              <p className="text-body-sm text-[#c5b49d]">256-Bit Vedic Encrypted Audio Line</p>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-4">
              <img
                src="/images/acharya-video-bg.png"
                alt="Acharya Dev Sharma Video Feed"
                className="w-full max-h-[360px] object-cover rounded-2xl border border-[#382813]"
              />
              {!cameraOff ? (
                <img
                  src="/images/client-self-view.png"
                  alt="Client Self View"
                  className="w-28 h-28 rounded-2xl object-cover border-2 border-[#f7ee7a] absolute bottom-6 right-6 shadow-xl"
                />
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
            />
          </div>
        ) : null}
      </div>

      {/* Controls Bar */}
      <div className="max-w-xl w-full mx-auto bg-[#1a1205]/95 border border-[#382813] rounded-full px-6 py-3 flex items-center justify-center gap-4 shadow-2xl">
        <button
          type="button"
          onClick={() => setMuted((v) => !v)}
          className={`w-12 h-12 rounded-full flex items-center justify-center border ${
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
              className={`w-12 h-12 rounded-full flex items-center justify-center border ${
                cameraOff ? 'bg-[#e04f5f]/20 border-[#e04f5f] text-[#e04f5f]' : 'bg-[#241a09] border-[#382813] text-white'
              }`}
              aria-label="Toggle camera"
            >
              <MaterialIcon name={cameraOff ? 'videocam_off' : 'videocam'} />
            </button>
            <button
              type="button"
              onClick={() => setShowKundliShare((v) => !v)}
              className="w-12 h-12 rounded-full bg-[#241a09] border border-[#382813] text-[#f7ee7a] flex items-center justify-center"
              aria-label="Toggle Kundli share"
            >
              <MaterialIcon name="auto_awesome" />
            </button>
          </>
        ) : null}
        <Button variant="danger" onClick={handleEndCall}>
          <MaterialIcon name="call_end" />
          End Call
        </Button>
      </div>
    </div>
  );
}
