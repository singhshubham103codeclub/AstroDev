'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, MaterialIcon } from '@astrodev/ui';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { PublicShell } from '@/components/layout/PublicShell';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

const PACKS = [
  { amount: 199, bonus: 'Starter Pack', tag: '10 mins chat' },
  { amount: 499, bonus: '+₹150 Bonus (VEDIC150)', tag: 'Most Popular', featured: true },
  { amount: 999, bonus: '+₹250 Bonus', tag: 'Best Value' },
  { amount: 2499, bonus: '+₹600 Bonus', tag: 'Anushthan Ready' },
];

export default function WalletPage() {
  const { user, accessToken } = useAuthStore();
  const [selectedAmount, setSelectedAmount] = useState(499);
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'CARD' | 'NETBANKING'>('UPI');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const walletQuery = useQuery({
    queryKey: ['wallet-summary'],
    queryFn: () =>
      apiRequest<{
        balancePaise: number;
        recentTransactions: Array<{
          id: string;
          type: string;
          amountPaise: number;
          balanceAfterPaise: number;
          description: string;
          createdAt: string;
        }>;
      }>('/wallet', { token: accessToken }),
    enabled: Boolean(accessToken),
  });

  async function handleInitiateRecharge() {
    setStatusMessage(null);
    setErrorMessage(null);
    if (!accessToken) {
      setErrorMessage('Please sign in first to initiate a verified wallet recharge.');
      return;
    }
    setLoading(true);
    try {
      const order = await apiRequest<{ id: string; gatewayOrderId: string; provider: string }>(
        '/payments/recharge/initiate',
        {
          method: 'POST',
          token: accessToken,
          body: JSON.stringify({
            amountInr: selectedAmount,
            promoCode: selectedAmount >= 499 ? 'VEDIC150' : undefined,
            paymentMethod,
            idempotencyKey: `web_rcg_${Date.now()}`,
          }),
        },
      );
      setStatusMessage(
        `Payment order ${order.gatewayOrderId} created via ${order.provider}. Complete checkout signature verification to credit your ledger.`,
      );
    } catch (err) {
      setErrorMessage((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <Badge tone="gold">Audited Double-Entry Ledger</Badge>
            <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
              Vedic Dakshina Wallet
            </h1>
          </div>
          <Card className="flex items-center gap-4 py-4 px-6">
            <MaterialIcon name="account_balance_wallet" className="text-3xl text-[#f08a2c]" />
            <div>
              <div className="text-label-sm text-[#c5b49d]">Available Balance</div>
              <div className="font-headline-lg text-headline-lg text-[#f7ee7a]">
                {formatInrFromPaise(walletQuery.data?.balancePaise ?? user?.walletBalancePaise ?? 0)}
              </div>
            </div>
          </Card>
        </div>

        {/* Promo Banners */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-gradient-to-r from-[#281b0a] to-[#1f1506] border border-[#f08a2c]/50 p-5">
            <span className="text-label-sm text-[#f7ee7a]">NEW SEEKER OFFER</span>
            <h2 className="font-headline-md text-title text-white mt-1">
              Get 100% Extra Cashback up to ₹200
            </h2>
            <p className="text-body-sm text-[#c5b49d] mt-1">Use code WELCOME100 on ₹200+ packs</p>
          </div>
          <div className="rounded-2xl bg-gradient-to-r from-[#281b0a] to-[#1f1506] border border-[#f7ee7a]/50 p-5">
            <span className="text-label-sm text-[#5edf7e]">SANCTUARY BONUS</span>
            <h2 className="font-headline-md text-title text-white mt-1">
              Flat +₹150 Vedic Credits on ₹499+
            </h2>
            <p className="text-body-sm text-[#c5b49d] mt-1">Automatically applied with VEDIC150</p>
          </div>
        </div>

        {/* Recharge Packs & Payment Method */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <Card className="lg:col-span-7 space-y-5">
            <h2 className="font-headline-md text-headline-md text-white">Select Recharge Pack</h2>
            <div className="grid grid-cols-2 gap-4">
              {PACKS.map((p) => {
                const active = selectedAmount === p.amount;
                return (
                  <button
                    key={p.amount}
                    type="button"
                    onClick={() => setSelectedAmount(p.amount)}
                    className={`rounded-2xl p-4 text-left border transition-all ${
                      active
                        ? 'bg-[#281b0a] border-[#f7ee7a] shadow-[0_0_16px_rgba(247,238,122,0.2)]'
                        : 'bg-[#150d01] border-[#3f301d] hover:border-[#f08a2c]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-headline-lg text-white">₹{p.amount}</span>
                      {p.featured ? <Badge tone="saffron">Popular</Badge> : null}
                    </div>
                    <div className="text-label-sm text-[#5edf7e] mt-2">{p.bonus}</div>
                    <div className="text-xs text-[#c5b49d]">{p.tag}</div>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card elevated className="lg:col-span-5 space-y-5">
            <h2 className="font-headline-md text-headline-md text-white">
              Choose Payment Method & Pay
            </h2>
            <div className="space-y-2.5">
              {(['UPI', 'CARD', 'NETBANKING'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`w-full flex items-center justify-between p-3.5 rounded-xl border ${
                    paymentMethod === m
                      ? 'bg-[#281b0a] border-[#f7ee7a] text-white'
                      : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                  }`}
                >
                  <span className="font-semibold">{m}</span>
                  <MaterialIcon
                    name={paymentMethod === m ? 'radio_button_checked' : 'radio_button_unchecked'}
                    className="text-[#f7ee7a]"
                  />
                </button>
              ))}
            </div>

            {errorMessage ? (
              <div className="rounded-xl bg-error-container/60 border border-error/40 p-3 text-body-sm text-on-error-container">
                {errorMessage}
              </div>
            ) : null}
            {statusMessage ? (
              <div className="rounded-xl bg-tertiary/15 border border-tertiary/40 p-3 text-body-sm text-tertiary">
                {statusMessage}
              </div>
            ) : null}

            <Button onClick={handleInitiateRecharge} isLoading={loading} shimmer className="w-full">
              Proceed to Pay ₹{selectedAmount}
            </Button>
            {!user ? (
              <Link href="/login" className="block text-center text-body-sm text-[#f7ee7a] hover:underline">
                Sign in to link recharge to your account →
              </Link>
            ) : null}
          </Card>
        </div>

        {/* Transaction History */}
        <Card className="space-y-4">
          <h2 className="font-headline-md text-headline-md text-white">Recent Transaction History</h2>
          {walletQuery.data?.recentTransactions?.length ? (
            <div className="divide-y divide-[#3f301d]">
              {walletQuery.data.recentTransactions.map((tx) => (
                <div key={tx.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-white">{tx.description}</div>
                    <div className="text-xs text-[#c5b49d]">
                      {tx.type} • {formatIstDateTime(tx.createdAt)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`font-bold ${
                        tx.amountPaise >= 0 ? 'text-[#5edf7e]' : 'text-[#ffb780]'
                      }`}
                    >
                      {tx.amountPaise >= 0 ? '+' : ''}
                      {formatInrFromPaise(tx.amountPaise)}
                    </div>
                    <div className="text-xs text-[#7e6c55]">
                      Bal: {formatInrFromPaise(tx.balanceAfterPaise)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-body-sm text-[#c5b49d]">
              Sign in to view your audited Dakshina wallet passbook entries.
            </p>
          )}
        </Card>
      </div>
    </PublicShell>
  );
}
