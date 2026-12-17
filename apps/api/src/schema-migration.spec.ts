import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  AstrologerVerificationStatus,
  BroadcastAudience,
  BroadcastChannel,
  BroadcastStatus,
  DossierOrderStatus,
  PayoutStatus,
  PrismaClient,
  PromoBonusType,
  RefundTarget,
  ReviewModerationStatus,
  TicketStatus,
  WalletTransactionType,
} from '@prisma/client';
import { describe, expect, it } from 'vitest';

const API_ROOT = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(API_ROOT, 'prisma', 'schema.prisma');
const MIGRATIONS_DIR = path.join(API_ROOT, 'prisma', 'migrations');
const BASELINE_DIR = path.join(MIGRATIONS_DIR, '20261207180000_init');
const MIGRATION_SQL_PATH = path.join(BASELINE_DIR, 'migration.sql');
const AUTH_SESSION_MIGRATION_DIR = path.join(MIGRATIONS_DIR, '20261215120000_auth_session_family');
const AUTH_SESSION_MIGRATION_SQL_PATH = path.join(AUTH_SESSION_MIGRATION_DIR, 'migration.sql');
const PAYMENT_PROMO_MIGRATION_DIR = path.join(MIGRATIONS_DIR, '20261215150000_payment_promo_code');
const PAYMENT_PROMO_MIGRATION_SQL_PATH = path.join(PAYMENT_PROMO_MIGRATION_DIR, 'migration.sql');
const CONSULTATION_MIGRATION_DIR = path.join(MIGRATIONS_DIR, '20261215180000_consultation_billing_idempotency');
const CONSULTATION_MIGRATION_SQL_PATH = path.join(CONSULTATION_MIGRATION_DIR, 'migration.sql');
const MIGRATION_LOCK_PATH = path.join(MIGRATIONS_DIR, 'migration_lock.toml');
const SEED_PATH = path.join(API_ROOT, 'prisma', 'seed.ts');

const EXPECTED_TABLES = [
  'roles',
  'users',
  'user_sessions',
  'otp_verifications',
  'astrologers',
  'astrologer_availability',
  'services',
  'booking_slots',
  'bookings',
  'booking_status_history',
  'consultation_sessions',
  'consultation_messages',
  'wallets',
  'wallet_transactions',
  'payments',
  'payment_webhook_events',
  'refunds',
  'birth_profiles',
  'kundli_reports',
  'horoscopes',
  'panchang_entries',
  'tarot_orders',
  'pooja_orders',
  'reviews',
  'notifications',
  'admin_audit_logs',
  'auto_recharge_configs',
  'support_tickets',
  'astrologer_payouts',
  'platform_settings',
  'notification_broadcasts',
  'dossier_orders',
  'promo_codes',
] as const;

describe('Phase 2A.1 Offline Schema, Migration & Seed Regression Suite', () => {
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  const migrationSql = fs.readFileSync(MIGRATION_SQL_PATH, 'utf8');
  const authSessionMigrationSql = fs.readFileSync(AUTH_SESSION_MIGRATION_SQL_PATH, 'utf8');
  const paymentPromoMigrationSql = fs.readFileSync(PAYMENT_PROMO_MIGRATION_SQL_PATH, 'utf8');
  const consultationMigrationSql = fs.readFileSync(CONSULTATION_MIGRATION_SQL_PATH, 'utf8');
  const migrationLock = fs.readFileSync(MIGRATION_LOCK_PATH, 'utf8');
  const seedSource = fs.readFileSync(SEED_PATH, 'utf8');

  it('generates Prisma Client runtime delegates for all 7 new models and required enums', () => {
    const prisma = new PrismaClient();
    expect(prisma.autoRechargeConfig).toBeDefined();
    expect(prisma.supportTicket).toBeDefined();
    expect(prisma.astrologerPayout).toBeDefined();
    expect(prisma.platformSetting).toBeDefined();
    expect(prisma.notificationBroadcast).toBeDefined();
    expect(prisma.dossierOrder).toBeDefined();
    expect(prisma.promoCode).toBeDefined();

    expect(WalletTransactionType.DOSSIER_DEBIT).toBe('DOSSIER_DEBIT');
    expect(WalletTransactionType.BOOKING_RELEASE).toBe('BOOKING_RELEASE');
    expect(AstrologerVerificationStatus).toEqual({ VERIFIED: 'VERIFIED', REVIEW: 'REVIEW' });
    expect(TicketStatus).toEqual({ OPEN: 'OPEN', IN_PROGRESS: 'IN_PROGRESS', RESOLVED: 'RESOLVED' });
    expect(PayoutStatus).toEqual({
      PROCESSING: 'PROCESSING',
      SETTLED: 'SETTLED',
      REJECTED: 'REJECTED',
    });
    expect(DossierOrderStatus).toEqual({
      PENDING: 'PENDING',
      PROCESSING: 'PROCESSING',
      DELIVERED: 'DELIVERED',
      FAILED: 'FAILED',
      CANCELLED: 'CANCELLED',
    });
    expect(BroadcastAudience).toEqual({ ALL: 'ALL', SEEKERS: 'SEEKERS', ASTROLOGER: 'ASTROLOGER' });
    expect(BroadcastChannel).toEqual({ IN_APP: 'IN_APP', EMAIL: 'EMAIL', PUSH: 'PUSH' });
    expect(BroadcastStatus).toEqual({ QUEUED: 'QUEUED', SENT: 'SENT', FAILED: 'FAILED' });
    expect(PromoBonusType).toEqual({ FLAT: 'FLAT', PERCENT: 'PERCENT' });
    expect(RefundTarget).toEqual({ WALLET: 'WALLET', SOURCE_GATEWAY: 'SOURCE_GATEWAY' });
    expect(ReviewModerationStatus).toEqual({
      VISIBLE: 'VISIBLE',
      FLAGGED: 'FLAGGED',
      HIDDEN: 'HIDDEN',
    });
  });

  it('includes all 34 models and required Phase 2A.1 extensions in schema.prisma', () => {
    const mappedTables = [...schema.matchAll(/@@map\("([a-z_]+)"\)/g)].map((m) => m[1]);
    expect(mappedTables).toHaveLength(EXPECTED_TABLES.length + 1);
    expect(mappedTables).toContain('consultation_adjustments');
    for (const table of EXPECTED_TABLES) {
      expect(mappedTables).toContain(table);
    }

    expect(schema).toContain('verifiedStatus      AstrologerVerificationStatus @default(VERIFIED) @map("verified_status")');
    expect(schema).toContain('holdPaise        Int                @default(0) @map("hold_paise")');
    expect(schema).toMatch(/pausedAt\s+DateTime\?\s+@map\("paused_at"\)/);
    expect(schema).toMatch(/totalPausedSeconds\s+Int\s+@default\(0\)\s+@map\("total_paused_seconds"\)/);
    expect(schema).toMatch(/freeTrialSeconds\s+Int\s+@default\(0\)\s+@map\("free_trial_seconds"\)/);
    expect(schema).toMatch(/paidContinuationAuthorizedAt\s+DateTime\?\s+@map\("paid_continuation_authorized_at"\)/);
    expect(schema).toMatch(/endReason\s+String\?\s+@map\("end_reason"\)/);
    expect(schema).toMatch(/isFlagged\s+Boolean\s+@default\(false\)\s+@map\("is_flagged"\)/);
    expect(schema).toMatch(/moderatorNote\s+String\?\s+@map\("moderator_note"\)/);
    expect(schema).toMatch(/clientMessageId\s+String\?\s+@map\("client_message_id"\)/);
    expect(schema).toContain('@@unique([sessionId, clientMessageId])');
    expect(schema).toContain('orderCode        String   @unique @default(cuid()) @map("order_code")');
    expect(schema).toContain('livestreamUrl    String?  @map("livestream_url")');
    expect(schema).toContain('prasadTrackingId String?  @map("prasad_tracking_id")');
    expect(schema).toContain('deliveryAddress  String?  @map("delivery_address")');
    expect(schema).toContain('moderationStatus ReviewModerationStatus @default(VISIBLE) @map("moderation_status")');
    expect(schema).toContain('@@unique([userId, bookingId])');
    expect(schema).toContain('refundTarget    RefundTarget @default(WALLET) @map("refund_target")');
    expect(schema).toContain('broadcastId String?                @map("broadcast_id")');
    expect(schema).toContain('@@index([action, createdAt])');
    expect(schema).toContain('familyId            String    @default(cuid()) @map("family_id")');
    expect(schema).toContain('parentSessionId     String?   @map("parent_session_id")');
    expect(schema).toContain('replacedBySessionId String?   @map("replaced_by_session_id")');
    expect(schema).toContain('rotatedAt           DateTime? @map("rotated_at")');
    expect(schema).toContain('revokedReason       String?   @map("revoked_reason")');
    expect(schema).toContain('reuseAttempts       Int       @default(0) @map("reuse_attempts")');
    expect(schema).toContain('@@index([familyId, revokedAt])');
  });

  it('provides a complete PostgreSQL baseline migration matching schema.prisma diff', () => {
    expect(migrationLock).toContain('provider = "postgresql"');

    const createdTables = [...migrationSql.matchAll(/CREATE TABLE "([a-z_]+)"/g)].map((m) => m[1]);
    expect(createdTables).toHaveLength(EXPECTED_TABLES.length);
    for (const table of EXPECTED_TABLES) {
      expect(createdTables).toContain(table);
    }

    const customMarker = '-- Custom PostgreSQL Safety Constraints (Phase 2A.1)';
    expect(migrationSql).toContain(customMarker);
    const migrationSections = migrationSql.split(customMarker);
    expect(migrationSections).toHaveLength(2);
    const [baseDdl, customSql] = migrationSections;
    if (baseDdl === undefined || customSql === undefined) {
      throw new Error('Expected migration.sql to contain base DDL and custom safety constraints sections');
    }

    const schemaDiff = execFileSync(
      'bunx',
      ['prisma', 'migrate', 'diff', '--from-empty', '--to-schema-datamodel', 'prisma/schema.prisma', '--script'],
      {
        cwd: API_ROOT,
        env: {
          ...process.env,
          DATABASE_URL:
            process.env.DATABASE_URL ??
            'postgresql://astrodev:astrodev_secret@localhost:5432/astrodev?schema=public',
        },
        encoding: 'utf8',
      },
    );

    const ratingsMigration = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '20261217090000_review_ratings', 'migration.sql'), 'utf8',
    );
    expect(ratingsMigration).toContain('ALTER TABLE "astrologers" ALTER COLUMN "rating_avg" SET DEFAULT 0');
    expect(schemaDiff).toContain('"rating_avg" DOUBLE PRECISION NOT NULL DEFAULT 0');
    const earningsMigration = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '20261217130000_astrologer_earnings', 'migration.sql'), 'utf8',
    );
    expect(earningsMigration).toContain('CREATE UNIQUE INDEX payout_transfer_reference_unique');
    expect(schemaDiff).toContain('    "commission_percent" INTEGER,');
    const normalizedSchemaDiff = schemaDiff
      .replace('    "commission_percent" INTEGER,\n', '')
      .replace(/-- (?:CreateEnum|CreateTable|CreateIndex|AddForeignKey)\n[^\n]*(?:"AdjustmentStatus"|"consultation_adjustments")[^;]*;\n*/g, (ddl) => {
        expect(earningsMigration).toContain(ddl.trim());
        return '';
      })
      .replace('"rating_avg" DOUBLE PRECISION NOT NULL DEFAULT 0,', '"rating_avg" DOUBLE PRECISION NOT NULL DEFAULT 4.9,')
      .replace(/\r\n/g, '\n')
      .replace('    "family_id" TEXT NOT NULL,\n', '')
      .replace('    "parent_session_id" TEXT,\n', '')
      .replace('    "replaced_by_session_id" TEXT,\n', '')
      .replace('    "rotated_at" TIMESTAMP(3),\n', '')
      .replace('    "revoked_reason" TEXT,\n', '')
      .replace('    "reuse_attempts" INTEGER NOT NULL DEFAULT 0,\n', '')
      .replace('    "promo_code" TEXT,\n', '')
      .replace('    "paid_continuation_authorized_at" TIMESTAMP(3),\n', '')
      .replace('    "end_reason" TEXT,\n', '')
      .replace('    "client_message_id" TEXT,\n', '')
      .replace(
        '-- CreateIndex\nCREATE UNIQUE INDEX "consultation_messages_session_id_client_message_id_key" ON "consultation_messages"("session_id", "client_message_id");\n\n',
        '',
      )
      .replace(
        '-- CreateIndex\nCREATE INDEX "user_sessions_family_id_revoked_at_idx" ON "user_sessions"("family_id", "revoked_at");\n\n',
        '',
      )
      .replace(
        '-- CreateIndex\nCREATE INDEX "payments_user_id_promo_code_status_idx" ON "payments"("user_id", "promo_code", "status");\n\n',
        '',
      )
      .replace(
        '-- CreateIndex\nCREATE INDEX "payments_promo_code_status_idx" ON "payments"("promo_code", "status");\n\n',
        '',
      );

    expect(baseDdl.replace(/\r\n/g, '\n').trim()).toBe(normalizedSchemaDiff.trim());
    expect(schemaDiff).toContain('"paid_continuation_authorized_at" TIMESTAMP(3)');
    expect(consultationMigrationSql).toContain(
      'ALTER TABLE "consultation_sessions" ADD COLUMN "paid_continuation_authorized_at" TIMESTAMP(3);',
    );
    expect(consultationMigrationSql).toContain(
      'ALTER TABLE "consultation_messages" ADD COLUMN "client_message_id" TEXT;',
    );
    expect(schemaDiff).toContain('"promo_code" TEXT');
    expect(paymentPromoMigrationSql).toContain('ALTER TABLE "payments" ADD COLUMN "promo_code" TEXT;');
    expect(paymentPromoMigrationSql).toContain(
      'CREATE INDEX "payments_user_id_promo_code_status_idx" ON "payments"("user_id", "promo_code", "status");',
    );
    expect(paymentPromoMigrationSql).toContain(
      'CREATE INDEX "payments_promo_code_status_idx" ON "payments"("promo_code", "status");',
    );
    expect(schemaDiff).toContain('"family_id" TEXT NOT NULL');
    expect(schemaDiff).toContain('CREATE INDEX "user_sessions_family_id_revoked_at_idx" ON "user_sessions"("family_id", "revoked_at");');
    expect(authSessionMigrationSql).toContain('ALTER TABLE "user_sessions" ADD COLUMN "family_id" TEXT;');
    expect(authSessionMigrationSql).toContain('UPDATE "user_sessions" SET "family_id" = "id" WHERE "family_id" IS NULL;');
    expect(authSessionMigrationSql).toContain('ALTER TABLE "user_sessions" ALTER COLUMN "family_id" SET NOT NULL;');
    expect(authSessionMigrationSql).toContain('ALTER TABLE "user_sessions" ADD COLUMN "parent_session_id" TEXT;');
    expect(authSessionMigrationSql).toContain('ALTER TABLE "user_sessions" ADD COLUMN "replaced_by_session_id" TEXT;');
    expect(authSessionMigrationSql).toContain('ALTER TABLE "user_sessions" ADD COLUMN "rotated_at" TIMESTAMP(3);');
    expect(authSessionMigrationSql).toContain('ALTER TABLE "user_sessions" ADD COLUMN "revoked_reason" TEXT;');
    expect(authSessionMigrationSql).toContain('ALTER TABLE "user_sessions" ADD COLUMN "reuse_attempts" INTEGER NOT NULL DEFAULT 0;');
    expect(authSessionMigrationSql).toContain('CREATE INDEX "user_sessions_family_id_revoked_at_idx" ON "user_sessions"("family_id", "revoked_at");');
    expect(customSql).toContain('CREATE EXTENSION IF NOT EXISTS btree_gist;');
    expect(customSql).toContain('CREATE OR REPLACE FUNCTION "astrodev_utc_tstzrange"(start_ts TIMESTAMP(3), end_ts TIMESTAMP(3))');
    expect(customSql).toContain('IMMUTABLE');
    expect(customSql).toContain("tstzrange(start_ts AT TIME ZONE 'UTC', end_ts AT TIME ZONE 'UTC', '[)')");
    expect(customSql).toContain('ALTER TABLE "booking_slots"');
    expect(customSql).toContain('ADD CONSTRAINT "booking_slots_valid_range_check"');
    expect(customSql).toContain('ADD CONSTRAINT "booking_slots_no_overlap_excl"');
    expect(customSql).toContain('EXCLUDE USING gist');
    expect(customSql).toContain('WHERE ("is_reserved" = true)');
    expect(customSql).toContain('ADD CONSTRAINT "wallets_balance_non_negative_check"');
    expect(customSql).toContain('ADD CONSTRAINT "wallets_locked_non_negative_check"');
    expect(customSql).toContain('ADD CONSTRAINT "wallets_locked_lte_balance_check"');
  });

  it('seeds all 6 Poojas, 3 Dossiers, global PlatformSetting, and initial PromoCodes idempotently', () => {
    const requiredSlugs = [
      'chat-consultation',
      'audio-consultation',
      'video-consultation',
      'maha-mrityunjaya-jaap',
      'navagraha-shanti-pooja',
      'kashi-rudrabhishek',
      'kaal-sarp-nivaran',
      'vivah-badha-nivaran',
      'sri-sukta-lakshmi-hawan',
      'janam-kundli-dossier',
      'yearly-2026-forecast',
      'gemstone-advisory',
      'tarot-celtic-cross',
    ];

    for (const slug of requiredSlugs) {
      expect(seedSource).toContain(`slug: '${slug}'`);
    }

    expect(seedSource).toContain("prisma.platformSetting.upsert");
    expect(seedSource).toContain("id: 'global'");
    expect(seedSource).toContain('prisma.promoCode.upsert');
    expect(seedSource).toContain("code: 'WELCOME100'");
    expect(seedSource).toContain("code: 'VEDIC150'");
  });
});
