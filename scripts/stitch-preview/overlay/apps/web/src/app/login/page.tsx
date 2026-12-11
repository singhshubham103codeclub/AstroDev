'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button, Input, LoadingState, MaterialIcon, useToast } from '@astrodev/ui';
import { UserRole, type AuthUserSummary } from '@astrodev/types';
import {
  loginSchema,
  registerSchema,
  requestOtpSchema,
  verifyOtpSchema,
} from '@astrodev/validations';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const setSession = useAuthStore((s) => s.setSession);

  const [mode, setMode] = useState<'otp' | 'password' | 'register'>('otp');
  const [step, setStep] = useState<'enter' | 'verify'>('enter');
  const [identifier, setIdentifier] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [devPreview, setDevPreview] = useState<string | null>(null);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const t = setTimeout(() => setResendSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendSeconds]);

  function redirectAfterAuth(user: AuthUserSummary) {
    const nextPath = searchParams.get('next');
    if (nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')) {
      router.push(nextPath);
      return;
    }
    if (user.role === UserRole.ASTROLOGER) {
      router.push('/astrologer-panel');
      return;
    }
    router.push('/dashboard');
  }

  async function requestOtpFlow() {
    setError(null);
    const parsed = requestOtpSchema.safeParse({
      identifier,
      channel: identifier.includes('@') ? 'EMAIL' : 'SMS',
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid mobile number or email');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ sent: boolean; devOtpPreview?: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setDevPreview(res.devOtpPreview ?? null);
      setStep('verify');
      setResendSeconds(30);
      toast.info('Demo OTP generated locally. No SMS or email sent.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    await requestOtpFlow();
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = verifyOtpSchema.safeParse({
      identifier,
      code,
      ...(fullName.trim() ? { fullName: fullName.trim() } : {}),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter the 6-digit verification code');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ accessToken: string; user: AuthUserSummary }>(
        '/auth/otp/verify',
        {
          method: 'POST',
          body: JSON.stringify(parsed.data),
        },
      );
      setSession(res.user, res.accessToken);
      toast.success(`Namaste ${res.user.fullName}!`);
      redirectAfterAuth(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordAuth(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === 'register') {
      const parsed = registerSchema.safeParse({
        fullName,
        email: identifier,
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        password,
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Please check your registration details');
        return;
      }
      setLoading(true);
      try {
        const res = await apiRequest<{ accessToken: string; user: AuthUserSummary }>(
          '/auth/register',
          {
            method: 'POST',
            body: JSON.stringify(parsed.data),
          },
        );
        setSession(res.user, res.accessToken);
        toast.success('Sanctuary account created!');
        redirectAfterAuth(res.user);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
      return;
    }

    const parsed = loginSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter your credentials');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ accessToken: string; user: AuthUserSummary }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setSession(res.user, res.accessToken);
      toast.success(`Welcome back, ${res.user.fullName}`);
      redirectAfterAuth(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="theme-dashboard min-h-screen bg-[#150d01] text-on-surface flex flex-col justify-between relative overflow-hidden">
      <header className="w-full px-6 py-5 flex items-center justify-between border-b border-outline-variant/40 bg-surface-container-lowest/80 backdrop-blur-md">
        <Link href="/" className="flex items-center gap-2.5">
          <MaterialIcon name="auto_awesome" className="text-primary text-[24px]" />
          <span className="font-headline-md text-title text-white">
            AstroDev <span className="text-primary">Vedic Sanctuary</span>
          </span>
        </Link>
        <Link href="/help" className="text-body-sm text-on-surface-variant hover:text-primary">
          Need Help?
        </Link>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[960px] grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
          {/* Left Card: Sanctuary Welcome */}
          <div className="rounded-3xl bg-surface-container-low/95 border border-outline-variant/60 p-8 flex flex-col justify-between shadow-2xl">
            <div className="space-y-4">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/15 border border-primary/30 text-label-sm text-primary">
                <MaterialIcon name="stars" className="text-[16px]" />
                First Chat is FREE
              </span>
              <h1 className="font-display text-display-mobile text-white">Namaste, Sign In</h1>
              <div className="my-4 p-4 rounded-xl border border-[#7e6c55] bg-[#281b0a] space-y-3">
                <p className="text-sm text-[#f7ee7a] font-semibold">Private frontend preview</p>
                <p className="text-sm text-[#c5b49d]">Use the fictional account to test bookings and wallet credits. Do not enter real credentials or payment details.</p>
                <Button type="button" className="w-full" onClick={async () => {
                  const res = await apiRequest<{accessToken: string; user: AuthUserSummary}>('/auth/demo', {method:'POST'});
                  setSession(res.user,res.accessToken); redirectAfterAuth(res.user);
                }}>Enter demo account</Button>
              </div>
              <p className="text-body-md text-on-surface-variant">
                Your first 5-minute consultation with Acharya Dev Sharma is complimentary. Access
                your encrypted Kundli reports, wallet passbook, and session archives.
              </p>
            </div>

            <div className="mt-8 space-y-3 text-body-sm text-on-surface-variant">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-container border border-outline-variant/40">
                <MaterialIcon name="lock" className="text-tertiary text-[20px]" />
                <span>256-Bit Encrypted Sanctuary & Strict Birth-Data Privacy</span>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-container border border-outline-variant/40">
                <MaterialIcon name="verified_user" className="text-primary text-[20px]" />
                <span>Zero Spam Calls • Passwordless OTP or Email Credentials</span>
              </div>
            </div>
          </div>

          {/* Right Card: Interactive Auth Form */}
          <div className="rounded-3xl bg-surface-container-low/95 border border-outline-variant/60 p-8 shadow-2xl">
            <div className="flex items-center gap-1.5 bg-surface-container-high p-1 rounded-full mb-6">
              {[
                { key: 'otp', label: 'OTP Sign In' },
                { key: 'password', label: 'Password' },
                { key: 'register', label: 'Create Account' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setMode(tab.key as typeof mode);
                    setError(null);
                  }}
                  className={
                    mode === tab.key
                      ? 'flex-1 py-2 rounded-full bg-primary text-on-primary font-bold text-xs sm:text-body-sm transition-all'
                      : 'flex-1 py-2 rounded-full text-on-surface-variant text-xs sm:text-body-sm hover:text-white'
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {error ? (
              <div className="mb-4 rounded-xl bg-error-container/60 border border-error/40 p-3 text-body-sm text-on-error-container">
                {error}
              </div>
            ) : null}

            {mode === 'otp' && step === 'enter' ? (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                <Input
                  label="Mobile Number or Email"
                  placeholder="+919876543210 or rahul@example.com"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                />
                <Input
                  label="Your Full Name (for new seekers)"
                  placeholder="Rahul Verma"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
                <Button type="submit" className="w-full" isLoading={loading}>
                  Send 6-Digit Verification Code →
                </Button>
              </form>
            ) : null}

            {mode === 'otp' && step === 'verify' ? (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline-md text-title text-white">Verification Code</h2>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('enter');
                      setCode('');
                    }}
                    className="text-body-sm text-primary hover:underline"
                  >
                    ← Change Number
                  </button>
                </div>
                <p className="text-body-sm text-on-surface-variant">
                  Sent to <strong className="text-white">{identifier}</strong>
                </p>
                {devPreview ? (
                  <div className="rounded-lg bg-surface-container border border-primary/40 px-3 py-2 text-body-sm text-primary flex items-center justify-between">
                    <span>
                      Dev OTP Preview: <strong>{devPreview}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setCode(devPreview)}
                      className="text-xs underline font-semibold"
                    >
                      Autofill
                    </button>
                  </div>
                ) : null}

                {/* 6-Digit Visual Slots + Accessible Input */}
                <div className="grid grid-cols-6 gap-2 py-1">
                  {Array.from({ length: 6 }, (_, idx) => (
                    <div
                      key={idx}
                      className={`h-12 rounded-xl border flex items-center justify-center font-display text-title ${
                        code[idx]
                          ? 'bg-surface-container border-primary text-primary'
                          : 'bg-surface-container-lowest border-outline-variant text-outline'
                      }`}
                    >
                      {code[idx] ?? '•'}
                    </div>
                  ))}
                </div>

                <Input
                  label="Enter 6-Digit OTP"
                  placeholder="123456"
                  maxLength={6}
                  inputMode="numeric"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                />

                <div className="flex items-center justify-between text-xs text-on-surface-variant">
                  <span>
                    {resendSeconds > 0
                      ? `Resend available in 0:${String(resendSeconds).padStart(2, '0')}`
                      : 'Didn’t receive the code?'}
                  </span>
                  <button
                    type="button"
                    disabled={resendSeconds > 0 || loading}
                    onClick={requestOtpFlow}
                    className="text-primary hover:underline disabled:opacity-40"
                  >
                    Resend OTP
                  </button>
                </div>

                <Button type="submit" className="w-full" isLoading={loading}>
                  Verify & Enter Sanctuary →
                </Button>
              </form>
            ) : null}

            {mode !== 'otp' ? (
              <form onSubmit={handlePasswordAuth} className="space-y-4">
                {mode === 'register' ? (
                  <Input
                    label="Full Name"
                    placeholder="Rahul Verma"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                ) : null}
                <Input
                  label={mode === 'register' ? 'Email Address' : 'Email or Mobile Number'}
                  placeholder="rahul@example.com"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                />
                {mode === 'register' ? (
                  <Input
                    label="Mobile Number (Optional)"
                    placeholder="+919876543210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                ) : null}
                <Input
                  label="Password"
                  type="password"
                  placeholder="Minimum 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <Button type="submit" className="w-full" isLoading={loading}>
                  {mode === 'register' ? 'Create Sanctuary Account' : 'Sign In'}
                </Button>
              </form>
            ) : null}
          </div>
        </div>
      </main>

      <footer className="py-5 px-6 border-t border-outline-variant/40 text-center text-xs text-outline">
        © 2026 AstroDev Vedic Sanctuary •{' '}
        <Link href="/terms" className="hover:text-primary">
          Terms & Privacy
        </Link>{' '}
        •{' '}
        <Link href="/help" className="hover:text-primary">
          24×7 Support
        </Link>
      </footer>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingState label="Opening Sanctuary Sign In..." />}>
      <LoginContent />
    </Suspense>
  );
}
