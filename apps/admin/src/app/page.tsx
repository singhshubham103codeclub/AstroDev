'use client';

import React, { useState } from 'react';
import { Badge, Button, Card, Input } from '@astrodev/ui';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface AdminAnalytics {
  metrics: {
    totalUsers: number;
    totalBookings: number;
    grossRevenuePaise: number;
    capturedPaymentCount: number;
    totalRefundedPaise: number;
    refundCount: number;
  };
  recentLogs: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    createdAt: string;
    actor: { fullName: string };
  }>;
}

export default function AdminDashboardPage() {
  const [token, setToken] = useState<string>('');
  const [email, setEmail] = useState('admin@astrodev.in');
  const [password, setPassword] = useState('');
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [bookings, setBookings] = useState<Array<{ id: string; bookingCode: string; status: string; topic: string }>>([]);
  const [payments, setPayments] = useState<Array<{ id: string; gatewayOrderId: string; amountPaise: number; status: string }>>([]);
  const [refundForm, setRefundForm] = useState({ paymentId: '', amountPaise: 10000, reason: '' });
  const [error, setError] = useState<string | null>(null);

  async function adminFetch<T>(path: string, authToken = token, init?: RequestInit): Promise<T> {
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    });
    const json = (await res.json()) as { success: boolean; data: T; error?: { message: string } };
    if (!res.ok || !json.success) {
      throw new Error(json.error?.message ?? 'Admin request failed');
    }
    return json.data;
  }

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const loginData = await adminFetch<{ accessToken: string }>('/auth/login', '', {
        method: 'POST',
        body: JSON.stringify({ identifier: email, password }),
      });
      setToken(loginData.accessToken);
      const [an, bk, py] = await Promise.all([
        adminFetch<AdminAnalytics>('/admin/analytics', loginData.accessToken),
        adminFetch<typeof bookings>('/admin/bookings', loginData.accessToken),
        adminFetch<typeof payments>('/admin/payments', loginData.accessToken),
      ]);
      setAnalytics(an);
      setBookings(bk);
      setPayments(py);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleRefund(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await adminFetch('/admin/refunds', token, {
        method: 'POST',
        body: JSON.stringify(refundForm),
      });
      const an = await adminFetch<AdminAnalytics>('/admin/analytics', token);
      setAnalytics(an);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant pb-5">
        <div>
          <Badge tone="gold">RBAC Role: ADMIN</Badge>
          <h1 className="font-display text-headline-lg text-white mt-2">
            AstroDev Sansthan Admin Operations Portal
          </h1>
        </div>
      </header>

      {!token ? (
        <Card className="max-w-md space-y-4">
          <h2 className="font-headline-md text-title text-white">Administrator Sign In</h2>
          {error ? <p className="text-body-sm text-error">{error}</p> : null}
          <form onSubmit={handleAdminLogin} className="space-y-4">
            <Input label="Admin Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <Input label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <Button type="submit" className="w-full">Authenticate</Button>
          </form>
        </Card>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <Card>
              <div className="text-xs text-outline">Total Seekers</div>
              <div className="font-display text-headline-lg text-white">
                {analytics?.metrics.totalUsers ?? 0}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-outline">Total Bookings</div>
              <div className="font-display text-headline-lg text-primary">
                {analytics?.metrics.totalBookings ?? 0}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-outline">Captured Revenue</div>
              <div className="font-display text-headline-lg text-tertiary">
                {formatInrFromPaise(analytics?.metrics.grossRevenuePaise ?? 0)}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-outline">Total Refunds</div>
              <div className="font-display text-headline-lg text-secondary">
                {formatInrFromPaise(analytics?.metrics.totalRefundedPaise ?? 0)}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="space-y-3">
              <h2 className="font-headline-md text-title text-white">Recent Bookings</h2>
              {bookings.map((b) => (
                <div key={b.id} className="flex justify-between text-body-sm border-b border-outline-variant/40 pb-2">
                  <span>{b.bookingCode} • {b.topic}</span>
                  <Badge tone="gold">{b.status}</Badge>
                </div>
              ))}
            </Card>

            <Card className="space-y-4">
              <h2 className="font-headline-md text-title text-white">Issue Refund (Audited)</h2>
              {error ? <p className="text-body-sm text-error">{error}</p> : null}
              <form onSubmit={handleRefund} className="space-y-3">
                <Input
                  label="Payment ID"
                  value={refundForm.paymentId}
                  onChange={(e) => setRefundForm((p) => ({ ...p, paymentId: e.target.value }))}
                  required
                />
                <Input
                  label="Amount (Paise)"
                  type="number"
                  value={refundForm.amountPaise}
                  onChange={(e) => setRefundForm((p) => ({ ...p, amountPaise: Number(e.target.value) }))}
                  required
                />
                <Input
                  label="Reason"
                  value={refundForm.reason}
                  onChange={(e) => setRefundForm((p) => ({ ...p, reason: e.target.value }))}
                  required
                />
                <Button type="submit" size="sm">Process Refund</Button>
              </form>
            </Card>
          </div>

          <Card className="space-y-3">
            <h2 className="font-headline-md text-title text-white">Immutable Admin Audit Logs</h2>
            {(analytics?.recentLogs ?? []).map((log) => (
              <div key={log.id} className="flex justify-between text-body-sm border-b border-outline-variant/40 pb-2">
                <span>
                  <strong className="text-primary">{log.action}</strong> on {log.entityType} ({log.entityId}) by {log.actor.fullName}
                </span>
                <span className="text-outline">{formatIstDateTime(log.createdAt)}</span>
              </div>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
}
