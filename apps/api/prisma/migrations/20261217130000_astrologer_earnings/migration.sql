BEGIN;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM astrologer_payouts WHERE gateway_reference IS NOT NULL
    GROUP BY upper(btrim(gateway_reference)) HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Resolve duplicate normalized payout references before migration';
  END IF;
END $$;

CREATE UNIQUE INDEX payout_transfer_reference_unique
  ON astrologer_payouts (upper(btrim(gateway_reference))) WHERE gateway_reference IS NOT NULL;

-- CreateEnum
CREATE TYPE "AdjustmentStatus" AS ENUM ('PENDING', 'APPLIED');

-- AlterTable
ALTER TABLE "consultation_sessions" ADD COLUMN     "commission_percent" INTEGER;

-- CreateTable
CREATE TABLE "consultation_adjustments" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "evidence_reference" TEXT NOT NULL,
    "operator_id" TEXT NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "status" "AdjustmentStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "applied_at" TIMESTAMP(3),

    CONSTRAINT "consultation_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "consultation_adjustments_evidence_reference_key" ON "consultation_adjustments"("evidence_reference");

-- CreateIndex
CREATE INDEX "consultation_adjustments_session_id_status_idx" ON "consultation_adjustments"("session_id", "status");

-- AddForeignKey
ALTER TABLE "consultation_adjustments" ADD CONSTRAINT "consultation_adjustments_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "consultation_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_adjustments" ADD CONSTRAINT "consultation_adjustments_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE consultation_sessions ADD CHECK (commission_percent BETWEEN 0 AND 60);
ALTER TABLE consultation_adjustments ADD CHECK (amount_paise > 0),
  ADD CHECK ((status = 'APPLIED') = (applied_at IS NOT NULL));

CREATE INDEX consultation_debit_reference ON wallet_transactions(reference_id)
  WHERE type = 'CONSULTATION_DEBIT' AND reference_type = 'CONSULTATION_SESSION';

-- The same evidence must support the historical snapshot and every subsequent withdrawal.
CREATE VIEW matched_consultation_charges AS
SELECT s.id, s.astrologer_id, s.format, s.ended_at, s.total_charged_paise, s.commission_percent
FROM consultation_sessions s
JOIN bookings b ON b.id = s.booking_id AND b.astrologer_id = s.astrologer_id AND b.format = s.format
JOIN wallet_transactions d ON d.reference_id = s.id AND d.user_id = b.user_id
JOIN wallets w ON w.id = d.wallet_id AND w.user_id = b.user_id
WHERE b.deleted_at IS NULL AND b.status = 'COMPLETED' AND s.status = 'COMPLETED'
  AND s.ended_at > s.started_at AND s.total_charged_paise > 0
  AND d.type = 'CONSULTATION_DEBIT' AND d.reference_type = 'CONSULTATION_SESSION'
  AND d.amount_paise = -s.total_charged_paise
  AND NOT EXISTS (
    SELECT 1 FROM wallet_transactions other
    WHERE other.reference_id = s.id AND other.type = 'CONSULTATION_DEBIT'
      AND other.reference_type = 'CONSULTATION_SESSION' AND other.id <> d.id
  );

-- A fresh database has no settings until seed. Use the PlatformSetting default in that case.
UPDATE consultation_sessions SET commission_percent = COALESCE(
  (SELECT platform_commission_percent FROM platform_settings WHERE id = 'global'), 20)
WHERE id IN (SELECT id FROM matched_consultation_charges);

COMMIT;
