'use client';

import { usePlatform } from '@/components/PlatformConfig';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  MaterialIcon,
  Modal,
  Pagination,
  Tabs,
  useToast,
} from '@astrodev/ui';
import type { AutoRechargeConfigUpdateRequest } from '@astrodev/types';
import { formatInrFromPaise, formatIstDateTime } from '@astrodev/utils';
import { autoRechargeConfigSchema, initiateRechargeSchema } from '@astrodev/validations';
import { PublicShell } from '@/components/layout/PublicShell';
import { apiRequest } from '@/lib/api';
import { openRazorpayCheckout } from '@/lib/razorpay';
import {
  computePromoBonusPreviewPaise,
  isSandboxCheckoutOrder,
  type InitiatedPaymentMetadata,
} from '@/lib/wallet-helpers';
import {
  fetchAutoRechargeConfig,
  fetchWalletSummary,
  fetchWalletTransactions,
  updateAutoRechargeConfig,
} from '@/services/sanctuary.service';
import { useAuthStore } from '@/store/auth.store';

interface InitiatedOrder {
  id: string;
  gatewayOrderId: string;
  provider: string;
  amountPaise: number;
  bonusPaise: number;
  metadata?: InitiatedPaymentMetadata;
}

export default function WalletPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user, accessToken, updateWalletBalance } = useAuthStore();

  const [selectedAmount, setSelectedAmount] = useState(499);
  const [customAmount, setCustomAmount] = useState('499');
  const [promoCode, setPromoCode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'CARD' | 'NETBANKING' | 'WALLET'>('UPI');
  const [upiId, setUpiId] = useState('rahul@okaxis');
  const [showQr, setShowQr] = useState(false);

  const [txPage, setTxPage] = useState(1);
  const [txFilter, setTxFilter] = useState<'ALL' | 'CREDIT' | 'DEBIT' | 'REFUND'>('ALL');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Checkout verification modal state
  const [checkoutOrder, setCheckoutOrder] = useState<InitiatedOrder | null>(null);
  const [gwPaymentId, setGwPaymentId] = useState('');
  const [gwSignature, setGwSignature] = useState('');
  const [verifying, setVerifying] = useState(false);

  // Auto-recharge modal state
  const [autoModalOpen, setAutoModalOpen] = useState(false);
  const [autoError, setAutoError] = useState<string | null>(null);
  const [autoConfig, setAutoConfig] = useState<AutoRechargeConfigUpdateRequest>({
    enabled: false,
    thresholdInr: 100,
    topupInr: 499,
    paymentMethod: 'UPI',
  });
  const attemptIdemKeyRef = useRef<string | null>(null);

  useEffect(() => {
    attemptIdemKeyRef.current = null;
  }, [selectedAmount, promoCode, paymentMethod]);

  const walletQuery = useQuery({
    queryKey: ['wallet-summary'],
    queryFn: () => fetchWalletSummary(accessToken!),
    enabled: Boolean(accessToken),
  });

  const txQuery = useQuery({
    queryKey: ['wallet-transactions', txPage, txFilter],
    queryFn: () => fetchWalletTransactions(accessToken!, txPage, 10, txFilter),
    enabled: Boolean(accessToken),
  });

  const autoRechargeQuery = useQuery({
    queryKey: ['wallet-auto-recharge'],
    queryFn: () => fetchAutoRechargeConfig(accessToken!),
    enabled: Boolean(accessToken),
  });

  useEffect(() => {
    if (autoRechargeQuery.data) {
      setAutoConfig({
        enabled: autoRechargeQuery.data.enabled,
        thresholdInr: autoRechargeQuery.data.thresholdInr,
        topupInr: autoRechargeQuery.data.topupInr,
        paymentMethod: autoRechargeQuery.data.paymentMethod,
      });
    }
  }, [autoRechargeQuery.data]);

  const { config: policy, paused, notice, explainError } = usePlatform();
  const previewBonusPaise = policy
    ? computePromoBonusPreviewPaise(selectedAmount, promoCode, policy.activePromos) : 0;

  const saveAutoRechargeMutation = useMutation({
    mutationFn: (payload: AutoRechargeConfigUpdateRequest) =>
      updateAutoRechargeConfig(accessToken!, payload),
    onSuccess: (saved) => {
      queryClient.setQueryData(['wallet-auto-recharge'], saved);
      setAutoError(null);
      setAutoModalOpen(false);
      toast.success('Auto-recharge preference saved.');
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Unable to save auto-recharge preference.';
      setAutoError(msg);
      toast.error(msg);
    },
  });

  useEffect(() => {
    if (walletQuery.data?.balancePaise !== undefined) {
      updateWalletBalance(walletQuery.data.balancePaise);
    }
  }, [walletQuery.data?.balancePaise, updateWalletBalance]);

  const filteredTxs = useMemo(
    () => txQuery.data?.items ?? walletQuery.data?.recentTransactions ?? [],
    [txQuery.data?.items, walletQuery.data?.recentTransactions],
  );

  async function finalizeVerifiedCapture(payload: {
    paymentId: string;
    gatewayOrderId: string;
    gatewayPaymentId: string;
    gatewaySignature: string;
  }) {
    if (!accessToken) return;
    const verified = await apiRequest<{ wallet: { balancePaise: number } }>(
      '/payments/recharge/verify',
      {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify(payload),
      },
    );
    updateWalletBalance(verified.wallet.balancePaise);
    attemptIdemKeyRef.current = null;
    setCheckoutOrder(null);
    queryClient.invalidateQueries({ queryKey: ['wallet-summary'] });
    queryClient.invalidateQueries({ queryKey: ['wallet-transactions'] });
    toast.success('Wallet credited & audited in double-entry passbook!');
  }

  async function handleInitiateRecharge() {
    setErrorMessage(null);
    if (!accessToken) {
      setErrorMessage('Please sign in first to initiate a verified wallet recharge.');
      return;
    }

    if (!policy || paused || loading) return;
    if (selectedAmount < policy.minRechargeInr) {
      setErrorMessage(`Minimum recharge is ₹${policy.minRechargeInr} per platform policy.`);
      return;
    }

    if (!attemptIdemKeyRef.current) {
      attemptIdemKeyRef.current = `web_rcg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }

    const parsed = initiateRechargeSchema.safeParse({
      amountInr: selectedAmount,
      ...(promoCode.trim() ? { promoCode: promoCode.trim() } : {}),
      paymentMethod,
      idempotencyKey: attemptIdemKeyRef.current,
    });

    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Invalid recharge amount');
      return;
    }

    setLoading(true);
    try {
      const order = await apiRequest<InitiatedOrder>('/payments/recharge/initiate', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify(parsed.data),
      });

      if (isSandboxCheckoutOrder(order.metadata)) {
        setCheckoutOrder(order);
        setGwPaymentId(order.metadata?.checkoutConfig?.sampleGatewayPaymentId ?? '');
        setGwSignature(order.metadata?.checkoutConfig?.devSignatureHint ?? '');
        toast.info(`Development sandbox order ${order.gatewayOrderId} ready.`);
        return;
      }

      const keyId = order.metadata?.checkoutConfig?.keyId;
      if (!keyId) {
        throw new Error('Gateway checkout key is unavailable.');
      }

      const rzpPayload = await openRazorpayCheckout({
        key: keyId,
        amount: order.amountPaise,
        currency: 'INR',
        name: 'AstroDev Sanctuary',
        description: 'Vedic Dakshina Wallet Recharge',
        order_id: order.gatewayOrderId,
        prefill: {
          name: user?.fullName,
          email: user?.email ?? undefined,
          contact: user?.phone ?? undefined,
        },
        theme: { color: '#f08a2c' },
      });

      await finalizeVerifiedCapture({
        paymentId: order.id,
        gatewayOrderId: rzpPayload.razorpay_order_id || order.gatewayOrderId,
        gatewayPaymentId: rzpPayload.razorpay_payment_id,
        gatewaySignature: rzpPayload.razorpay_signature,
      });
    } catch (err) {
      const msg = explainError(err);
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutOrder || !accessToken) return;
    setVerifying(true);
    try {
      await finalizeVerifiedCapture({
        paymentId: checkoutOrder.id,
        gatewayOrderId: checkoutOrder.gatewayOrderId,
        gatewayPaymentId: gwPaymentId.trim(),
        gatewaySignature: gwSignature.trim(),
      });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <PublicShell>
      <div className="max-w-[1240px] mx-auto px-4 md:px-8 py-8 space-y-8">
        {/* Header & Live Balance */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <Badge tone="gold">Audited Double-Entry Ledger • PCI-DSS Ready</Badge>
            <h1 className="font-display text-display-mobile md:text-display text-white mt-2">
              Vedic Dakshina Wallet
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-3 max-w-full">
            <Card className="flex items-center gap-3 sm:gap-4 py-3.5 px-4 sm:px-5 max-w-full">
              <MaterialIcon name="account_balance_wallet" className="text-3xl text-[#f08a2c]" />
              <div>
                <div className="text-label-sm text-[#c5b49d]">Available Balance</div>
                <div className="font-headline-lg text-headline-lg text-[#f7ee7a]">
                  {formatInrFromPaise(
                    walletQuery.data?.availablePaise ??
                      walletQuery.data?.balancePaise ??
                      user?.walletBalancePaise ??
                      0,
                  )}
                </div>
                {walletQuery.data?.lockedPaise ? (
                  <div className="text-[11px] text-[#ffb780]">
                    Held in active booking: {formatInrFromPaise(walletQuery.data.lockedPaise)}
                  </div>
                ) : null}
              </div>
            </Card>
            <Button type="button" variant="outline" size="sm" onClick={() => setAutoModalOpen(true)}>
              Auto-Recharge
            </Button>
          </div>
        </div>

        {/* Dynamic DB-Backed Promo Banners */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {policy?.activePromos.map((promo, idx) => (
            <div
              key={promo.code}
              className={`rounded-2xl bg-gradient-to-r from-[#281b0a] to-[#1f1506] border ${
                idx % 2 === 0 ? 'border-[#f08a2c]/50' : 'border-[#f7ee7a]/50'
              } p-5 flex items-center justify-between gap-4`}
            >
              <div>
                <span
                  className={`text-label-sm ${idx % 2 === 0 ? 'text-[#f7ee7a]' : 'text-[#5edf7e]'}`}
                >
                  VERIFIED PROMO • MIN ₹{Math.ceil(promo.minAmountPaise / 100)}
                </span>
                <h2 className="font-headline-md text-title text-white mt-1">
                  {promo.description || `Code ${promo.code}`}
                </h2>
                <p className="text-body-sm text-[#c5b49d] mt-1">Code: {promo.code}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setPromoCode(promo.code);
                  toast.info(`Applied ${promo.code} promo code.`);
                }}
              >
                Apply
              </Button>
            </div>
          ))}
        </div>

        {/* Recharge Packs & Payment Method */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <Card className="lg:col-span-7 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline-md text-headline-md text-white">Select Recharge Pack</h2>
              <span className="text-xs text-[#c5b49d]">{policy && `Min recharge: ₹${policy.minRechargeInr}`}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {policy?.rechargePacks.map((p) => {
                const active = selectedAmount === p.amountInr;
                const belowMin = p.amountInr < policy.minRechargeInr;
                const packBonus = computePromoBonusPreviewPaise(
                  p.amountInr,
                  promoCode,
                  policy.activePromos,
                );
                return (
                  <button
                    key={p.amountInr}
                    type="button"
                    disabled={belowMin}
                    onClick={() => {
                      setSelectedAmount(p.amountInr);
                      setCustomAmount(String(p.amountInr));
                    }}
                    className={`rounded-2xl p-4 text-left border transition-all ${
                      belowMin
                        ? 'opacity-50 cursor-not-allowed bg-[#150d01] border-[#3f301d]'
                        : active
                          ? 'bg-[#281b0a] border-[#f7ee7a] shadow-[0_0_16px_rgba(247,238,122,0.2)]'
                          : 'bg-[#150d01] border-[#3f301d] hover:border-[#f08a2c]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-headline-md text-white">₹{p.amountInr}</span>
                      {p.featured ? <Badge tone="saffron">Popular</Badge> : null}
                    </div>
                    <div className="text-label-sm text-[#5edf7e] mt-2">
                      {belowMin
                        ? `Min ₹${policy.minRechargeInr}`
                        : packBonus > 0
                          ? `+${formatInrFromPaise(packBonus)} Bonus (${promoCode})`
                          : 'Standard credit'}
                    </div>
                    <div className="text-xs text-[#c5b49d]">{p.tag}</div>
                  </button>
                );
              })}

              <div className="rounded-2xl p-4 bg-[#150d01] border border-[#3f301d] space-y-2">
                <span className="text-xs text-[#c5b49d] font-semibold">Custom Amount (₹)</span>
                <input
                  type="number"
                  min={policy?.minRechargeInr}
                  max={100000}
                  value={customAmount}
                  onChange={(e) => {
                    setCustomAmount(e.target.value);
                    const val = Number(e.target.value);
                    setSelectedAmount(Number.isInteger(val) && val > 0 ? val : 0);
                  }}
                  className="w-full h-9 rounded-lg bg-[#0e0801] border border-[#3f301d] px-2.5 text-sm text-white"
                />
                <div className="flex gap-1.5">
                  {[100, 500].map((inc) => (
                    <button
                      key={inc}
                      type="button"
                      onClick={() => {
                        const next = selectedAmount + inc;
                        setSelectedAmount(next);
                        setCustomAmount(String(next));
                      }}
                      className="text-[11px] px-2 py-0.5 rounded bg-[#281b0a] text-[#f7ee7a]"
                    >
                      +₹{inc}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <Input
              label="Promo Code (Optional)"
              placeholder="VEDIC150 or WELCOME100"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
            />
          </Card>

          <Card elevated className="lg:col-span-5 space-y-5">
            <h2 className="font-headline-md text-headline-md text-white">
              Choose Payment Method & Pay
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {(['UPI', 'CARD', 'NETBANKING', 'WALLET'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`flex items-center justify-between p-3 rounded-xl border text-sm ${
                    paymentMethod === m
                      ? 'bg-[#281b0a] border-[#f7ee7a] text-white font-bold'
                      : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                  }`}
                >
                  <span>{m}</span>
                  <MaterialIcon
                    name={paymentMethod === m ? 'radio_button_checked' : 'radio_button_unchecked'}
                    className="text-[#f7ee7a] text-[18px]"
                  />
                </button>
              ))}
            </div>

            {paymentMethod === 'UPI' ? (
              <div className="space-y-3 rounded-xl bg-[#150d01] border border-[#3f301d] p-4">
                <Input
                  label="UPI ID / VPA"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="yourname@upi"
                />
                <button
                  type="button"
                  onClick={() => setShowQr((v) => !v)}
                  className="text-xs text-[#f7ee7a] hover:underline"
                >
                  {showQr ? 'Hide UPI QR Preview' : 'Show Scan & Pay UPI QR'}
                </button>
                {showQr ? (
                  <div className="p-4 rounded-xl bg-white text-[#1c1304] text-center text-xs font-bold">
                    [QR Code for {upiId} • ₹{selectedAmount}]
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="rounded-xl bg-[#150d01] border border-[#3f301d] p-3.5 text-body-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-[#c5b49d]">Recharge Amount</span>
                <span className="text-white font-semibold">₹{selectedAmount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#c5b49d]">Estimated Server Bonus</span>
                <span className="text-[#5edf7e]">
                  {promoCode
                    ? `${promoCode} (${previewBonusPaise > 0 ? `+${formatInrFromPaise(previewBonusPaise)}` : 'Check eligibility at checkout'})`
                    : 'None'}
                </span>
              </div>
            </div>

            {errorMessage ? (
              <div className="rounded-xl bg-error-container/60 border border-error/40 p-3 text-body-sm text-on-error-container">
                {errorMessage}
              </div>
            ) : null}

            {paused && <p role="status">{notice}</p>}
            <Button disabled={paused || !policy || selectedAmount < policy.minRechargeInr} onClick={handleInitiateRecharge} isLoading={loading} shimmer className="w-full">
              Proceed to Pay ₹{selectedAmount} via {paymentMethod} →
            </Button>
            {!user ? (
              <Link href="/login?next=/wallet" className="block text-center text-body-sm text-[#f7ee7a] hover:underline">
                Sign in to link recharge to your account →
              </Link>
            ) : null}
          </Card>
        </div>

        {/* Passbook Transaction History */}
        <Card className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 className="font-headline-md text-headline-md text-white">
              Audited Passbook & Transactions
            </h2>
            <Tabs
              value={txFilter}
              onChange={(nextFilter) => {
                setTxPage(1);
                setTxFilter(nextFilter);
              }}
              items={[
                { key: 'ALL', label: 'All' },
                { key: 'CREDIT', label: 'Credits' },
                { key: 'DEBIT', label: 'Consultations' },
                { key: 'REFUND', label: 'Refunds' },
              ]}
            />
          </div>

          {!accessToken ? (
            <EmptyState
              icon="lock"
              title="Sign in to view your passbook"
              description="Every recharge, consultation hold, and refund is recorded in your personal double-entry ledger."
              action={
                <Link href="/login?next=/wallet">
                  <Button size="sm">Sign In to Wallet</Button>
                </Link>
              }
            />
          ) : txQuery.isLoading ? (
            <LoadingState label="Loading audited ledger entries..." />
          ) : filteredTxs.length > 0 ? (
            <>
              <div className="divide-y divide-[#3f301d]">
                {filteredTxs.map((tx) => (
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
              {txQuery.data?.meta ? (
                <Pagination
                  page={txQuery.data.meta.page}
                  totalPages={txQuery.data.meta.totalPages}
                  total={txQuery.data.meta.total}
                  onPageChange={setTxPage}
                />
              ) : null}
            </>
          ) : (
            <EmptyState
              icon="receipt_long"
              title="No matching passbook entries"
              description="Adjust your passbook filter or initiate your first wallet recharge above."
            />
          )}
        </Card>

        {/* Development Sandbox Payment Verification Modal (never used in production real gateway flows) */}
        <Modal
          open={Boolean(checkoutOrder)}
          onClose={() => setCheckoutOrder(null)}
          title="Development Sandbox Verification"
        >
          {checkoutOrder ? (
            <form onSubmit={handleVerifyCheckout} className="space-y-4">
              <div className="rounded-xl bg-[#2a1d0c] border border-[#f08a2c]/50 p-3 text-xs text-[#f7ee7a]">
                Simulated gateway checkout (<code>ALLOW_DEV_SANDBOX_GATEWAY=true</code>). Production
                environments verify payments natively via Razorpay Checkout &amp; gateway capture lookup.
              </div>
              <div className="rounded-xl bg-surface-container-low border border-outline-variant p-4 space-y-1 text-body-sm">
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Gateway Order ID</span>
                  <strong className="text-primary">{checkoutOrder.gatewayOrderId}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Amount + Bonus</span>
                  <strong className="text-tertiary">
                    {formatInrFromPaise(checkoutOrder.amountPaise)} +{' '}
                    {formatInrFromPaise(checkoutOrder.bonusPaise)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Provider</span>
                  <span>{checkoutOrder.provider}</span>
                </div>
              </div>

              <Input
                label="Sandbox Payment ID"
                value={gwPaymentId}
                onChange={(e) => setGwPaymentId(e.target.value)}
                required
              />
              <Input
                label="Sandbox Verification Signature (HMAC)"
                value={gwSignature}
                onChange={(e) => setGwSignature(e.target.value)}
                placeholder="Sandbox HMAC verification token"
                required
              />
              <div className="flex justify-end gap-3">
                <Button type="button" variant="outline" size="sm" onClick={() => setCheckoutOrder(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" isLoading={verifying}>
                  Verify Sandbox &amp; Credit Wallet
                </Button>
              </div>
            </form>
          ) : null}
        </Modal>

        {/* Auto-Recharge Modal */}
        <Modal
          open={autoModalOpen}
          onClose={() => {
            setAutoError(null);
            setAutoModalOpen(false);
          }}
          title="Configure Auto-Recharge Preferences"
        >
          <div className="space-y-4">
            <div className="rounded-xl bg-[#191004] border border-[#3f301d] p-3 text-xs text-[#c5b49d]">
              Status:{' '}
              <strong className="text-[#f7ee7a]">
                {autoRechargeQuery.data?.executionAvailable
                  ? 'Active Recurring Mandate'
                  : 'Preference Saved Only (Recurring Mandate Inactive)'}
              </strong>
              . Automatic card/UPI top-up charges do not execute until a provider-authorized recurring
              mandate is enabled.
            </div>
            <label className="flex items-center justify-between p-3 rounded-xl bg-surface-container-low border border-outline-variant cursor-pointer">
              <span className="text-body-sm font-semibold text-white">Enable Low-Balance Preference</span>
              <input
                type="checkbox"
                checked={autoConfig.enabled}
                onChange={(e) => setAutoConfig((c) => ({ ...c, enabled: e.target.checked }))}
              />
            </label>
            <Input
              label="Trigger Threshold (₹)"
              type="number"
              min={50}
              max={10000}
              value={autoConfig.thresholdInr}
              onChange={(e) => setAutoConfig((c) => ({ ...c, thresholdInr: Number(e.target.value) }))}
            />
            <Input
              label={policy ? `Auto Top-up Pack (₹, min ₹${policy.minRechargeInr})` : "Auto Top-up Pack"}
              type="number"
              min={policy?.minRechargeInr}
              max={100000}
              value={autoConfig.topupInr}
              onChange={(e) => setAutoConfig((c) => ({ ...c, topupInr: Number(e.target.value) }))}
            />
            <div className="space-y-1.5">
              <span className="text-label-md text-on-surface font-semibold">Preferred Method</span>
              <div className="grid grid-cols-2 gap-2">
                {(['UPI', 'CARD'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setAutoConfig((c) => ({ ...c, paymentMethod: method }))}
                    className={`rounded-xl py-2 px-3 border text-xs font-semibold ${
                      autoConfig.paymentMethod === method
                        ? 'bg-[#281b0a] border-[#f7ee7a] text-white'
                        : 'bg-[#150d01] border-[#3f301d] text-[#c5b49d]'
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>
            {autoError ? (
              <div className="rounded-xl bg-error-container/60 border border-error/40 p-2.5 text-xs text-on-error-container">
                {autoError}
              </div>
            ) : null}
            <div className="flex justify-end gap-3">
              <Button variant="outline" size="sm" onClick={() => setAutoModalOpen(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={!policy} isLoading={saveAutoRechargeMutation.isPending}
                onClick={() => {
                  if (!accessToken) {
                    setAutoError('Sign in first to save auto-recharge preferences.');
                    return;
                  }
                  if (!policy) return;
                  const parsed = autoRechargeConfigSchema.safeParse(autoConfig);
                  if (!parsed.success) {
                    setAutoError(parsed.error.issues[0]?.message ?? 'Invalid auto-recharge values.');
                    return;
                  }
                  if (parsed.data.topupInr < policy.minRechargeInr) {
                    setAutoError(`Auto top-up pack must be at least ₹${policy.minRechargeInr}.`);
                    return;
                  }
                  saveAutoRechargeMutation.mutate(parsed.data);
                }}
              >
                Save Preference
              </Button>
            </div>
          </div>
        </Modal>
      </div>
    </PublicShell>
  );
}
