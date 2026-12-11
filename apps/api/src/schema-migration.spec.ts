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

  it('includes all 33 models and required Phase 2A.1 extensions in schema.prisma', () => {
    const mappedTables = [...schema.matchAll(/@@map\("([a-z_]+)"\)/g)].map((m) => m[1]);
    expect(mappedTables).toHaveLength(EXPECTED_TABLES.length);
    for (const table of EXPECTED_TABLES) {
      expect(mappedTables).toContain(table);
    }

    expect(schema).toContain('verifiedStatus      AstrologerVerificationStatus @default(VERIFIED) @map("verified_status")');
    expect(schema).toContain('holdPaise        Int                @default(0) @map("hold_paise")');
    expect(schema).toContain('pausedAt           DateTime?          @map("paused_at")');
    expect(schema).toContain('totalPausedSeconds Int                @default(0) @map("total_paused_seconds")');
    expect(schema).toContain('freeTrialSeconds   Int                @default(0) @map("free_trial_seconds")');
    expect(schema).toContain('isFlagged          Boolean            @default(false) @map("is_flagged")');
    expect(schema).toContain('moderatorNote      String?            @map("moderator_note")');
    expect(schema).toContain('orderCode        String   @unique @default(cuid()) @map("order_code")');
    expect(schema).toContain('livestreamUrl    String?  @map("livestream_url")');
    expect(schema).toContain('prasadTrackingId String?  @map("prasad_tracking_id")');
    expect(schema).toContain('deliveryAddress  String?  @map("delivery_address")');
    expect(schema).toContain('moderationStatus ReviewModerationStatus @default(VISIBLE) @map("moderation_status")');
    expect(schema).toContain('@@unique([userId, bookingId])');
    expect(schema).toContain('refundTarget    RefundTarget @default(WALLET) @map("refund_target")');
    expect(schema).toContain('broadcastId String?                @map("broadcast_id")');
    expect(schema).toContain('@@index([action, createdAt])');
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

    expect(baseDdl.trim()).toBe(schemaDiff.trim());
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
