import { PrismaClient, PromoBonusType, ServiceCategory, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { calculateDailyPanchang } from '@astrodev/utils';

const prisma = new PrismaClient();

const DEV_SEED_DEFAULT_PASSWORD = 'AstroDevSanctuary#2026';

async function main() {
  const isProd = process.env.NODE_ENV === 'production';
  const configuredPassword = process.env.SEED_DEFAULT_PASSWORD?.trim();

  if (isProd) {
    if (
      !configuredPassword ||
      configuredPassword.length < 12 ||
      configuredPassword === DEV_SEED_DEFAULT_PASSWORD
    ) {
      throw new Error(
        'Refusing to run seed in production without an explicit, strong SEED_DEFAULT_PASSWORD (>= 12 chars, non-default).',
      );
    }
  }

  // 1. Seed Roles
  const roleDefs = [
    {
      code: UserRole.CUSTOMER,
      name: 'Customer',
      description: 'Seeker accessing consultations, wallet, Kundli, and poojas.',
      permissions: ['booking:create', 'wallet:read', 'consultation:join', 'kundli:create'],
    },
    {
      code: UserRole.ASTROLOGER,
      name: 'Astrologer',
      description: 'Acharya managing availability, consultations, and remedies.',
      permissions: ['astrologer:panel', 'availability:manage', 'consultation:host'],
    },
    {
      code: UserRole.ADMIN,
      name: 'Administrator',
      description: 'Sansthan operator managing services, payments, refunds, and audit logs.',
      permissions: ['admin:all'],
    },
  ];

  for (const r of roleDefs) {
    await prisma.role.upsert({
      where: { code: r.code },
      update: { name: r.name, description: r.description, permissions: r.permissions },
      create: r,
    });
  }

  const astrologerRole = await prisma.role.findUniqueOrThrow({
    where: { code: UserRole.ASTROLOGER },
  });
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.ADMIN } });
  const customerRole = await prisma.role.findUniqueOrThrow({
    where: { code: UserRole.CUSTOMER },
  });

  // 2. Seed Primary Astrologer (Acharya Dev Sharma) & Admin & Sample Customer
  const defaultHash = await bcrypt.hash(
    configuredPassword || DEV_SEED_DEFAULT_PASSWORD,
    10,
  );

  const acharyaUser = await prisma.user.upsert({
    where: { email: 'acharya@astrodev.in' },
    update: {},
    create: {
      roleId: astrologerRole.id,
      fullName: 'Acharya Dev Sharma',
      email: 'acharya@astrodev.in',
      phone: '+919900112233',
      passwordHash: defaultHash,
      isEmailVerified: true,
      isPhoneVerified: true,
      wallet: { create: { balancePaise: 0 } },
    },
  });

  const astrologer = await prisma.astrologer.upsert({
    where: { userId: acharyaUser.id },
    update: {},
    create: {
      userId: acharyaUser.id,
      displayName: 'Acharya Dev Sharma',
      slug: 'acharya-dev-sharma',
      title: 'Jyotish Acharya • Kashi Vidvat Parishad Lineage',
      lineage: 'Traditional Varanasi Vedic Jyotish & Navamsha Specialist',
      bio: 'With over 18 years of dedicated practice in Varanasi, Acharya Dev Sharma combines classical Parashari Jyotish, Prashna Kundli, and practical Vedic remedies for clarity in marriage, career, and spiritual growth.',
      experienceYears: 18,
      languages: ['English', 'Hindi', 'Sanskrit'],
      specializations: [
        'Vedic Jyotish',
        'Kundli Matching',
        'Love & Marriage',
        'Career & Finance',
        'Vastu & Muhurat',
      ],
      chatRatePaisePerMin: 2100, // ₹21/min
      audioRatePaisePerMin: 3100, // ₹31/min
      videoRatePaisePerMin: 4100, // ₹41/min
      ratingAvg: 4.9,
      totalConsultations: 12480,
      isOnline: true,
    },
  });

  // 3. Seed Weekly Availability (Mon-Sun 09:00-21:00 IST)
  for (let day = 0; day <= 6; day++) {
    await prisma.astrologerAvailability.upsert({
      where: {
        astrologerId_dayOfWeek_startTimeIst: {
          astrologerId: astrologer.id,
          dayOfWeek: day,
          startTimeIst: '09:00',
        },
      },
      update: {},
      create: {
        astrologerId: astrologer.id,
        dayOfWeek: day,
        startTimeIst: '09:00',
        endTimeIst: '21:00',
        slotMinutes: 30,
        isActive: true,
      },
    });
  }

  // 4. Seed Admin & Demo Seeker (demo seeker only in non-production unless ALLOW_DEMO_SEED=true)
  await prisma.user.upsert({
    where: { email: 'admin@astrodev.in' },
    update: {},
    create: {
      roleId: adminRole.id,
      fullName: 'Sansthan Administrator',
      email: 'admin@astrodev.in',
      phone: '+919900112200',
      passwordHash: defaultHash,
      isEmailVerified: true,
      isPhoneVerified: true,
      wallet: { create: { balancePaise: 0 } },
    },
  });

  const allowDemoSeeker = !isProd || process.env.ALLOW_DEMO_SEED === 'true';
  let seekerId: string | null = null;

  if (allowDemoSeeker) {
    const seeker = await prisma.user.upsert({
      where: { email: 'rahul.verma@example.com' },
      update: {},
      create: {
        roleId: customerRole.id,
        fullName: 'Rahul Verma',
        email: 'rahul.verma@example.com',
        phone: '+919876543210',
        passwordHash: defaultHash,
        isEmailVerified: true,
        isPhoneVerified: true,
        wallet: { create: { balancePaise: 49900 } },
      },
    });
    seekerId = seeker.id;

    const seekerWallet = await prisma.wallet.findUnique({ where: { userId: seeker.id } });
    if (seekerWallet) {
      const existingTx = await prisma.walletTransaction.count({ where: { walletId: seekerWallet.id } });
      if (existingTx === 0) {
        await prisma.walletTransaction.create({
          data: {
            walletId: seekerWallet.id,
            userId: seeker.id,
            type: 'RECHARGE_CREDIT',
            amountPaise: 49900,
            balanceAfterPaise: 49900,
            description: 'Initial Sanctuary Dakshina Pack',
            idempotencyKey: 'seed-initial-credit-rahul',
          },
        });
      }
    }
  }

  // 5. Seed Core Services
  const services = [
    {
      slug: 'chat-consultation',
      name: '1-on-1 Live Vedic Chat Consultation',
      category: ServiceCategory.CONSULTATION,
      description: 'Private encrypted chat with Acharya Dev Sharma with live Kundli & Dasha review.',
      durationMinutes: 30,
      pricePaise: 63000,
      ratePerMinPaise: 2100,
    },
    {
      slug: 'audio-consultation',
      name: 'Sacred Audio Call Consultation',
      category: ServiceCategory.CONSULTATION,
      description: 'Direct voice guidance with Acharya Dev Sharma for urgent decisions and remedies.',
      durationMinutes: 30,
      pricePaise: 93000,
      ratePerMinPaise: 3100,
    },
    {
      slug: 'video-consultation',
      name: 'Live Video Kundli Consultation',
      category: ServiceCategory.CONSULTATION,
      description: 'Face-to-face video sanctuary with live screen-shared D-1 & D-9 divisional chart walkthrough.',
      durationMinutes: 30,
      pricePaise: 123000,
      ratePerMinPaise: 4100,
    },
    {
      slug: 'maha-mrityunjaya-jaap',
      name: 'Maha Mrityunjaya Jaap & Hawan',
      category: ServiceCategory.POOJA,
      description: '1,25,000 Vedic mantra recitations in Kashi with personal Sankalp & Prasad dispatch.',
      durationMinutes: 120,
      pricePaise: 510000,
    },
    {
      slug: 'navagraha-shanti-pooja',
      name: 'Navagraha Shanti Anushthan',
      category: ServiceCategory.POOJA,
      description: 'Nine-planet pacification ritual tailored to afflicted Dashas and Graha Doshas.',
      durationMinutes: 90,
      pricePaise: 310000,
    },
    {
      slug: 'kashi-rudrabhishek',
      name: 'Kashi Rudrabhishek Anushthan',
      category: ServiceCategory.POOJA,
      description: 'Sacred Shiva Rudri Abhishek by Kashi Purohits with live Sankalp stream & prasad dispatch.',
      durationMinutes: 90,
      pricePaise: 310000,
    },
    {
      slug: 'kaal-sarp-nivaran',
      name: 'Kaal Sarp & Rahu-Ketu Shanti',
      category: ServiceCategory.POOJA,
      description: 'Traditional Vedic appeasement for Rahu-Ketu axis obstacles and career stagnation.',
      durationMinutes: 120,
      pricePaise: 850000,
    },
    {
      slug: 'vivah-badha-nivaran',
      name: 'Vivah Badha & Mangal Shanti',
      category: ServiceCategory.POOJA,
      description: 'Kumbh Vivah / Katyayani mantra anushthan for harmonious marriage timing.',
      durationMinutes: 90,
      pricePaise: 450000,
    },
    {
      slug: 'sri-sukta-lakshmi-hawan',
      name: 'Sri Sukta & Dhan Lakshmi Hawan',
      category: ServiceCategory.POOJA,
      description: 'Sacred lotus-ghee oblation for business stability, debt relief & righteous prosperity.',
      durationMinutes: 90,
      pricePaise: 610000,
    },
    {
      slug: 'janam-kundli-dossier',
      name: 'Comprehensive Janam Kundli Dossier',
      category: ServiceCategory.DOSSIER,
      description: '24-page Lahiri Ayanamsa birth chart, Shadbala, Ashtakavarga & Vimshottari Dasha PDF.',
      durationMinutes: 60,
      pricePaise: 49900,
    },
    {
      slug: 'yearly-2026-forecast',
      name: 'Yearly 2026 Varshaphala Forecast',
      category: ServiceCategory.DOSSIER,
      description: '12-month Muntha, Tajika Yoga & monthly Gochar transit guidance.',
      durationMinutes: 60,
      pricePaise: 69900,
    },
    {
      slug: 'gemstone-advisory',
      name: 'Vedic Gemstone & Ratna Advisory',
      category: ServiceCategory.DOSSIER,
      description: 'Lagna-lord carat, metal, finger, and Muhurat energization dossier.',
      durationMinutes: 45,
      pricePaise: 34900,
    },
    {
      slug: 'tarot-celtic-cross',
      name: 'Sacred Tarot Spread Consultation',
      category: ServiceCategory.TAROT,
      description: 'Intuitive 3-card or 10-card Celtic Cross reading combined with Vedic timing insights.',
      durationMinutes: 20,
      pricePaise: 49900,
    },
  ];

  for (const s of services) {
    await prisma.service.upsert({
      where: { slug: s.slug },
      update: s,
      create: s,
    });
  }

  // 6. Seed Today's Panchang Entry
  const todayIso = new Date().toISOString().slice(0, 10);
  const panchangData = calculateDailyPanchang(todayIso);
  await prisma.panchangEntry.upsert({
    where: { panchangDate_locationKey: { panchangDate: todayIso, locationKey: 'varanasi' } },
    update: { dataJson: panchangData as object },
    create: {
      panchangDate: todayIso,
      locationKey: 'varanasi',
      dataJson: panchangData as object,
    },
  });

  // 7. Seed Verified Reviews (only when demo seeker is enabled)
  if (seekerId) {
    const reviewCount = await prisma.review.count();
    if (reviewCount === 0) {
      await prisma.review.createMany({
        data: [
          {
            userId: seekerId,
            rating: 5,
            topic: 'Career & Finance',
            comment:
              'Acharya Dev Sharma identified my Saturn Antardasha transition to the exact week and gave practical remedies without pushing expensive stones.',
            isVerified: true,
            isPublished: true,
          },
          {
            userId: seekerId,
            rating: 5,
            topic: 'Kundli Matching',
            comment:
              'Very calm, transparent explanation of Bhakoot and Nadi points during our pre-marriage consultation.',
            isVerified: true,
            isPublished: true,
          },
        ],
      });
    }
  }

  // 8. Seed Default Platform Governance Settings
  await prisma.platformSetting.upsert({
    where: { id: 'global' },
    update: {},
    create: {
      id: 'global',
      platformCommissionPercent: 20,
      gstPercent: 18,
      minRechargeInr: 199,
      freeTrialEnabled: true,
      maintenanceBanner: '',
      maintenanceMode: false,
    },
  });

  // 9. Seed Default Wallet Promo Codes
  const promos = [
    {
      code: 'WELCOME100',
      description: '100% Extra Credits up to ₹200',
      minAmountPaise: 20000,
      bonusType: PromoBonusType.PERCENT,
      bonusValue: 100,
      maxBonusPaise: 20000,
      isActive: true,
    },
    {
      code: 'VEDIC150',
      description: 'Flat +₹150 on ₹499+',
      minAmountPaise: 49900,
      bonusType: PromoBonusType.FLAT,
      bonusValue: 15000,
      maxBonusPaise: 15000,
      isActive: true,
    },
  ];

  for (const promo of promos) {
    await prisma.promoCode.upsert({
      where: { code: promo.code },
      update: {},
      create: promo,
    });
  }

  console.log('AstroDev seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
