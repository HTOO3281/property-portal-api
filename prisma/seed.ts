import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { env } from '../src/config/env.js';
import {
  Furnishing,
  ListingStatus,
  OwnershipDoc,
  PropertyType,
  Purpose,
  Role,
  VerificationStatus,
} from '../src/generated/prisma/enums.js';
import { hashPassword } from '../src/lib/auth.js';
import { prisma } from '../src/lib/prisma.js';

const YANGON_TOWNSHIPS = [
  'Ahlone',
  'Bahan',
  'Botahtaung',
  'Dagon',
  'Dagon Seikkan',
  'Dawbon',
  'East Dagon',
  'Hlaing',
  'Hlaingthaya',
  'Insein',
  'Kamayut',
  'Kyauktada',
  'Kyimyindaing',
  'Lanmadaw',
  'Latha',
  'Mayangon',
  'Mingaladon',
  'Mingala Taungnyunt',
  'North Dagon',
  'North Okkalapa',
  'Pabedan',
  'Pazundaung',
  'Sanchaung',
  'Seikkan',
  'Shwepyitha',
  'South Dagon',
  'South Okkalapa',
  'Tamwe',
  'Thaketa',
  'Thingangyun',
  'Yankin',
  'Dala',
  'Hlegu',
];

const MANDALAY_TOWNSHIPS = [
  'Aungmyethazan',
  'Chanayethazan',
  'Chanmyathazi',
  'Maha Aungmye',
  'Pyigyidagun',
  'Amarapura',
  'Patheingyi',
  'Pyin Oo Lwin',
];

function toSlug(name: string): string {
  return name.toLowerCase().trim().replace(/\s+/g, '-');
}

const PALETTES = [
  ['#1e3a5f', '#3b82f6'],
  ['#14532d', '#22c55e'],
  ['#581c87', '#a855f7'],
  ['#7c2d12', '#f97316'],
  ['#134e4a', '#14b8a6'],
  ['#701a75', '#ec4899'],
];

async function createPlaceholderImagePair(
  baseName: string,
  label: string,
  paletteIdx: number
): Promise<string> {
  await fs.mkdir(env.uploadDirAbs, { recursive: true });
  const [bg1, bg2] = PALETTES[paletteIdx % PALETTES.length];
  const safeLabel = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const svg = `<svg width="1200" height="800" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="800" fill="url(#g)"/>
    <rect x="60" y="60" width="1080" height="680" rx="24" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.3)" stroke-width="3"/>
    <text x="600" y="380" font-family="sans-serif" font-size="44" font-weight="bold" fill="#ffffff" text-anchor="middle">${safeLabel}</text>
    <text x="600" y="440" font-family="sans-serif" font-size="24" fill="rgba(255,255,255,0.85)" text-anchor="middle">Myanmar Property Portal</text>
  </svg>`;

  const buf = Buffer.from(svg);
  const fullPath = path.join(env.uploadDirAbs, `${baseName}.webp`);
  const thumbPath = path.join(env.uploadDirAbs, `${baseName}_thumb.webp`);

  await sharp(buf).resize(1200, 800).webp({ quality: 82 }).toFile(fullPath);
  await sharp(buf).resize(400, 267).webp({ quality: 75 }).toFile(thumbPath);

  return `/uploads/${baseName}.webp`;
}

interface SeedListingSpec {
  townshipSlug: string;
  purpose: Purpose;
  propertyType: PropertyType;
  title: string;
  description: string;
  priceMmk: number;
  priceNegotiable?: boolean;
  bedrooms?: number | null;
  bathrooms?: number | null;
  areaSqft?: number | null;
  landWidthFt?: number | null;
  landLengthFt?: number | null;
  floor?: number | null;
  hasLift?: boolean | null;
  ownershipDoc?: OwnershipDoc | null;
  furnishing?: Furnishing | null;
  advanceMonths?: number | null;
  address: string;
  byAgent?: boolean;
}

const SAMPLE_LISTINGS: SeedListingSpec[] = [
  {
    townshipSlug: 'pabedan',
    purpose: Purpose.RENT,
    propertyType: PropertyType.CONDO,
    title: '2BR Modern Condo near Junction City',
    description: 'Bright 2-bedroom condo within walking distance to Junction City, Bogyoke Market, and downtown offices. 24-hour security, backup generator, and covered parking included.',
    priceMmk: 1200000,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 1100,
    floor: 8,
    hasLift: true,
    furnishing: Furnishing.FULLY_FURNISHED,
    advanceMonths: 6,
    address: 'Shwedagon Pagoda Road, Pabedan',
    byAgent: true,
  },
  {
    townshipSlug: 'bahan',
    purpose: Purpose.SALE,
    propertyType: PropertyType.CONDO,
    title: 'Luxury 3BR Condo Overlooking Inya & Shwedagon',
    description: 'Spacious 3-bedroom residence in Golden Valley, Bahan. Features imported kitchen fittings, maid room, swimming pool, and gym access.',
    priceMmk: 650000000,
    priceNegotiable: true,
    bedrooms: 3,
    bathrooms: 3,
    areaSqft: 1950,
    floor: 12,
    hasLift: true,
    ownershipDoc: OwnershipDoc.GRANT,
    address: 'Kaba Aye Pagoda Road, Bahan',
    byAgent: true,
  },
  {
    townshipSlug: 'sanchaung',
    purpose: Purpose.RENT,
    propertyType: PropertyType.APARTMENT,
    title: 'Cozy 2BR Apartment near Myaynigone Junction',
    description: 'Well-maintained 2-bedroom apartment on a quiet street in Sanchaung, 5 minutes walk to Dagon Centre and City Mart.',
    priceMmk: 650000,
    bedrooms: 2,
    bathrooms: 1,
    areaSqft: 850,
    floor: 4,
    hasLift: false,
    furnishing: Furnishing.SEMI_FURNISHED,
    advanceMonths: 6,
    address: 'Kyun Taw Street, Sanchaung',
  },
  {
    townshipSlug: 'yankin',
    purpose: Purpose.SALE,
    propertyType: PropertyType.MINI_CONDO,
    title: 'Brand New 2BR Mini Condo in Yankin Center Area',
    description: 'Newly completed mini condo with lift and backup generator in a peaceful residential lane near Myanmar Plaza and Yankin Center.',
    priceMmk: 280000000,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 1250,
    floor: 5,
    hasLift: true,
    ownershipDoc: OwnershipDoc.CONTRACT,
    address: 'Yan Shin Road, Yankin',
    byAgent: true,
  },
  {
    townshipSlug: 'kamayut',
    purpose: Purpose.RENT,
    propertyType: PropertyType.CONDO,
    title: '3BR Family Condo near Inya Lake & Hledan',
    description: 'High-floor family unit with panoramic city view, full air-conditioning, water heater, and 24/7 security near Hledan Center.',
    priceMmk: 1800000,
    priceNegotiable: true,
    bedrooms: 3,
    bathrooms: 2,
    areaSqft: 1500,
    floor: 10,
    hasLift: true,
    furnishing: Furnishing.FULLY_FURNISHED,
    advanceMonths: 6,
    address: 'Pyay Road, Kamayut',
    byAgent: true,
  },
  {
    townshipSlug: 'hlaing',
    purpose: Purpose.SALE,
    propertyType: PropertyType.APARTMENT,
    title: 'Affordable 2BR First-Floor Apartment near MICT Park',
    description: 'Convenient first-floor apartment ideal for small families or professionals working near MICT Park and Hlaing Universities.',
    priceMmk: 145000000,
    bedrooms: 2,
    bathrooms: 1,
    areaSqft: 900,
    floor: 1,
    hasLift: false,
    ownershipDoc: OwnershipDoc.CONTRACT,
    address: 'Parami Road, Hlaing',
  },
  {
    townshipSlug: 'mayangon',
    purpose: Purpose.SALE,
    propertyType: PropertyType.LANDED_HOUSE,
    title: '2-Storey Modern House in 8 Mile Residential Area',
    description: 'Detached two-storey home with spacious compound, parking for 3 cars, and mature garden in a quiet 8 Mile neighborhood.',
    priceMmk: 980000000,
    priceNegotiable: true,
    bedrooms: 4,
    bathrooms: 4,
    areaSqft: 3200,
    landWidthFt: 50,
    landLengthFt: 70,
    ownershipDoc: OwnershipDoc.GRANT,
    address: '8 Mile, Pyay Road, Mayangon',
    byAgent: true,
  },
  {
    townshipSlug: 'tamwe',
    purpose: Purpose.RENT,
    propertyType: PropertyType.MINI_CONDO,
    title: 'Bright 1BR Mini Condo near Ocean Supercenter',
    description: 'Clean and airy 1-bedroom mini condo with lift access, suitable for couples or expats. Close to Tamwe Market and Ocean.',
    priceMmk: 550000,
    bedrooms: 1,
    bathrooms: 1,
    areaSqft: 750,
    floor: 6,
    hasLift: true,
    furnishing: Furnishing.FULLY_FURNISHED,
    advanceMonths: 3,
    address: 'Banyardala Road, Tamwe',
  },
  {
    townshipSlug: 'dagon',
    purpose: Purpose.RENT,
    propertyType: PropertyType.OFFICE,
    title: '2,200 sqft Ready-to-Move Office Space in Dagon',
    description: 'Fitted office floor with meeting room, reception area, and high-speed fiber internet readiness near Embassies and Pyay Road.',
    priceMmk: 2500000,
    bedrooms: 0,
    bathrooms: 2,
    areaSqft: 2200,
    floor: 3,
    hasLift: true,
    furnishing: Furnishing.SEMI_FURNISHED,
    advanceMonths: 6,
    address: 'Alan Pya Pagoda Road, Dagon',
    byAgent: true,
  },
  {
    townshipSlug: 'north-dagon',
    purpose: Purpose.SALE,
    propertyType: PropertyType.LAND,
    title: '40x60 Residential Land Plot in North Dagon Ward 35',
    description: 'Flat, ready-to-build corner-adjacent land plot with concrete road access and nearby electricity supply in North Dagon.',
    priceMmk: 220000000,
    priceNegotiable: true,
    landWidthFt: 40,
    landLengthFt: 60,
    ownershipDoc: OwnershipDoc.GRANT,
    address: 'Pinlon Road, Ward 35, North Dagon',
  },
  {
    townshipSlug: 'thingangyun',
    purpose: Purpose.SALE,
    propertyType: PropertyType.LANDED_HOUSE,
    title: '3BR Family House near Thuwunna Junction',
    description: 'Well-kept 2-storey house with teak flooring, modern kitchen, and easy access to Waizayantar Road and Thuwunna Park.',
    priceMmk: 420000000,
    bedrooms: 3,
    bathrooms: 3,
    areaSqft: 2100,
    landWidthFt: 30,
    landLengthFt: 60,
    ownershipDoc: OwnershipDoc.GRANT,
    address: 'Waizayantar Road, Thingangyun',
    byAgent: true,
  },
  {
    townshipSlug: 'kyauktada',
    purpose: Purpose.RENT,
    propertyType: PropertyType.SHOPHOUSE,
    title: 'Ground Floor Shophouse on Busy 37th Street',
    description: 'High-footfall ground floor commercial shophouse ideal for retail, clinic, or showroom in downtown Kyauktada.',
    priceMmk: 1500000,
    bedrooms: 1,
    bathrooms: 1,
    areaSqft: 1000,
    floor: 0,
    hasLift: false,
    furnishing: Furnishing.UNFURNISHED,
    advanceMonths: 12,
    address: '37th Street, Kyauktada',
  },
  {
    townshipSlug: 'botahtaung',
    purpose: Purpose.SALE,
    propertyType: PropertyType.CONDO,
    title: 'River-View 2BR Condo in Botahtaung Township',
    description: 'High-floor 2-bedroom unit with Yangon River view, modern finishes, gym, and 24-hour power backup.',
    priceMmk: 360000000,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 1300,
    floor: 14,
    hasLift: true,
    ownershipDoc: OwnershipDoc.CONTRACT,
    address: 'Strand Road, Botahtaung',
    byAgent: true,
  },
  {
    townshipSlug: 'hlaingthaya',
    purpose: Purpose.RENT,
    propertyType: PropertyType.WAREHOUSE,
    title: '10,000 sqft Industrial Warehouse in Hlaingthaya',
    description: 'High-ceiling steel structure warehouse with 3-phase industrial power, container truck access, and 24/7 gated compound.',
    priceMmk: 4500000,
    bedrooms: 0,
    bathrooms: 2,
    areaSqft: 10000,
    floor: 0,
    furnishing: Furnishing.UNFURNISHED,
    advanceMonths: 12,
    address: 'Industrial Zone 3, Hlaingthaya',
    byAgent: true,
  },
  {
    townshipSlug: 'ahlone',
    purpose: Purpose.RENT,
    propertyType: PropertyType.APARTMENT,
    title: 'Renovated 2BR Apartment near Ahlone Strand',
    description: 'Freshly painted apartment with new kitchen cabinets, 2 air-cons, and convenient access to Lower Kyimyindaing Road.',
    priceMmk: 580000,
    bedrooms: 2,
    bathrooms: 1,
    areaSqft: 880,
    floor: 3,
    hasLift: false,
    furnishing: Furnishing.SEMI_FURNISHED,
    advanceMonths: 6,
    address: 'Lower Kyimyindaing Road, Ahlone',
  },
  {
    townshipSlug: 'south-okkalapa',
    purpose: Purpose.SALE,
    propertyType: PropertyType.MINI_CONDO,
    title: 'Spacious 3BR Mini Condo on Parami Road',
    description: 'Large 1,450 sqft mini condo with master bedroom, lift, and car parking slot in South Okkalapa.',
    priceMmk: 235000000,
    bedrooms: 3,
    bathrooms: 2,
    areaSqft: 1450,
    floor: 4,
    hasLift: true,
    ownershipDoc: OwnershipDoc.CONTRACT,
    address: 'Parami Road, Ward 9, South Okkalapa',
  },
  {
    townshipSlug: 'lanmadaw',
    purpose: Purpose.RENT,
    propertyType: PropertyType.CONDO,
    title: '2BR Furnished Condo near Chinatown & Hospitals',
    description: 'Move-in ready 2-bedroom condo close to Yangon General Hospital and Chinatown night market.',
    priceMmk: 950000,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 1050,
    floor: 7,
    hasLift: true,
    furnishing: Furnishing.FULLY_FURNISHED,
    advanceMonths: 6,
    address: 'Anawrahta Road, Lanmadaw',
    byAgent: true,
  },
  {
    townshipSlug: 'mingaladon',
    purpose: Purpose.SALE,
    propertyType: PropertyType.LAND,
    title: '60x80 Corner Land Plot near Yangon Airport',
    description: 'Prime corner land plot with permit title, suitable for residence or small logistics office near Mingaladon Airport.',
    priceMmk: 310000000,
    landWidthFt: 60,
    landLengthFt: 80,
    ownershipDoc: OwnershipDoc.PERMIT,
    address: 'Pyay Road, Mingaladon',
  },
  {
    townshipSlug: 'east-dagon',
    purpose: Purpose.SALE,
    propertyType: PropertyType.LAND,
    title: '40x60 Affordable Land Plot in East Dagon',
    description: 'Quiet residential plot with clear grant documentation and easy access to Min Ye Kyaw Swar Road.',
    priceMmk: 95000000,
    landWidthFt: 40,
    landLengthFt: 60,
    ownershipDoc: OwnershipDoc.GRANT,
    address: 'Ward 7, East Dagon',
  },
  {
    townshipSlug: 'insein',
    purpose: Purpose.RENT,
    propertyType: PropertyType.LANDED_HOUSE,
    title: '3BR Single-Storey House with Garden in Insein',
    description: 'Peaceful single-storey home with gated parking for 2 cars, quiet neighborhood near Insein Park.',
    priceMmk: 750000,
    bedrooms: 3,
    bathrooms: 2,
    areaSqft: 1600,
    landWidthFt: 40,
    landLengthFt: 60,
    floor: 0,
    furnishing: Furnishing.UNFURNISHED,
    advanceMonths: 6,
    address: 'Mingyi Road, Insein',
  },
  // Mandalay listings (10)
  {
    townshipSlug: 'chanayethazan',
    purpose: Purpose.RENT,
    propertyType: PropertyType.CONDO,
    title: '2BR Central Condo near Mandalay Zegyo Market',
    description: 'Modern 2-bedroom condo in the heart of Chanayethazan with 24-hour security, lift, and views of Mandalay Hill.',
    priceMmk: 900000,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 1150,
    floor: 6,
    hasLift: true,
    furnishing: Furnishing.FULLY_FURNISHED,
    advanceMonths: 6,
    address: '78th Street, Chanayethazan, Mandalay',
    byAgent: true,
  },
  {
    townshipSlug: 'chanayethazan',
    purpose: Purpose.SALE,
    propertyType: PropertyType.SHOPHOUSE,
    title: '3-Storey Commercial Shophouse on 73rd Street',
    description: 'Prime commercial shophouse with showroom ground floor and residential upper floors in central Mandalay.',
    priceMmk: 550000000,
    priceNegotiable: true,
    bedrooms: 4,
    bathrooms: 4,
    areaSqft: 2800,
    landWidthFt: 20,
    landLengthFt: 50,
    ownershipDoc: OwnershipDoc.GRANT,
    address: '73rd Street, Chanayethazan, Mandalay',
    byAgent: true,
  },
  {
    townshipSlug: 'chanmyathazi',
    purpose: Purpose.SALE,
    propertyType: PropertyType.LANDED_HOUSE,
    title: '2-Storey New House near Mingalar Mandalay',
    description: 'Contemporary 4-bedroom house in a fast-growing residential area close to Mingalar Mandalay shopping complex.',
    priceMmk: 480000000,
    bedrooms: 4,
    bathrooms: 4,
    areaSqft: 2600,
    landWidthFt: 40,
    landLengthFt: 60,
    ownershipDoc: OwnershipDoc.GRANT,
    address: '62nd Street, Chanmyathazi, Mandalay',
    byAgent: true,
  },
  {
    townshipSlug: 'aungmyethazan',
    purpose: Purpose.RENT,
    propertyType: PropertyType.APARTMENT,
    title: 'Quiet 2BR Apartment near Mandalay Hill',
    description: 'Clean and breezy 2-bedroom apartment close to Mandalay Hill and the Royal Palace moat.',
    priceMmk: 450000,
    bedrooms: 2,
    bathrooms: 1,
    areaSqft: 850,
    floor: 2,
    hasLift: false,
    furnishing: Furnishing.SEMI_FURNISHED,
    advanceMonths: 6,
    address: '19th Street, Aungmyethazan, Mandalay',
  },
  {
    townshipSlug: 'maha-aungmye',
    purpose: Purpose.RENT,
    propertyType: PropertyType.OFFICE,
    title: '1,800 sqft Commercial Office on 35th Street',
    description: 'Accessible commercial office floor with parking space and partitioned rooms in Maha Aungmye.',
    priceMmk: 1400000,
    bedrooms: 0,
    bathrooms: 2,
    areaSqft: 1800,
    floor: 2,
    hasLift: false,
    furnishing: Furnishing.UNFURNISHED,
    advanceMonths: 6,
    address: '35th Street, Maha Aungmye, Mandalay',
  },
  {
    townshipSlug: 'pyigyidagun',
    purpose: Purpose.SALE,
    propertyType: PropertyType.WAREHOUSE,
    title: '8,000 sqft Warehouse & Yard in Pyigyidagun',
    description: 'Spacious industrial warehouse with high roof and loading bay near Mandalay Industrial Zone.',
    priceMmk: 720000000,
    bedrooms: 0,
    bathrooms: 2,
    areaSqft: 8000,
    landWidthFt: 80,
    landLengthFt: 120,
    ownershipDoc: OwnershipDoc.GRANT,
    address: 'Industrial Zone, Pyigyidagun, Mandalay',
    byAgent: true,
  },
  {
    townshipSlug: 'amarapura',
    purpose: Purpose.SALE,
    propertyType: PropertyType.LAND,
    title: '50x70 Residential Land near U Bein Bridge',
    description: 'Scenic residential plot with Form-7/ancestral documentation in peaceful Amarapura.',
    priceMmk: 165000000,
    landWidthFt: 50,
    landLengthFt: 70,
    ownershipDoc: OwnershipDoc.ANCESTRAL,
    address: 'Taungthaman Road, Amarapura, Mandalay',
  },
  {
    townshipSlug: 'pyin-oo-lwin',
    purpose: Purpose.SALE,
    propertyType: PropertyType.LANDED_HOUSE,
    title: 'Pine-Garden 3BR Villa in Pyin Oo Lwin',
    description: 'Charming hill-station villa with fireplace, large pine garden, and cool year-round climate.',
    priceMmk: 520000000,
    priceNegotiable: true,
    bedrooms: 3,
    bathrooms: 3,
    areaSqft: 2400,
    landWidthFt: 60,
    landLengthFt: 80,
    ownershipDoc: OwnershipDoc.GRANT,
    address: 'Circular Road, Pyin Oo Lwin',
    byAgent: true,
  },
  {
    townshipSlug: 'pyin-oo-lwin',
    purpose: Purpose.RENT,
    propertyType: PropertyType.LANDED_HOUSE,
    title: 'Furnished 3BR Holiday Home in Pyin Oo Lwin',
    description: 'Fully furnished 3-bedroom cottage available for long-term rent near National Kandawgyi Gardens.',
    priceMmk: 1100000,
    bedrooms: 3,
    bathrooms: 2,
    areaSqft: 1900,
    floor: 0,
    furnishing: Furnishing.FULLY_FURNISHED,
    advanceMonths: 6,
    address: 'Kandawgyi Road, Pyin Oo Lwin',
  },
  {
    townshipSlug: 'patheingyi',
    purpose: Purpose.SALE,
    propertyType: PropertyType.LAND,
    title: '80x100 Acreage Plot in Patheingyi Foothills',
    description: 'Large quiet plot with mountain views, ideal for a private retreat or agricultural investment.',
    priceMmk: 130000000,
    landWidthFt: 80,
    landLengthFt: 100,
    ownershipDoc: OwnershipDoc.FORM_7,
    address: 'Patheingyi Main Road, Mandalay',
  },
];

async function main() {
  console.log('Seeding cities and townships...');

  const yangon = await prisma.city.upsert({
    where: { slug: 'yangon' },
    update: { name: 'Yangon' },
    create: { name: 'Yangon', slug: 'yangon' },
  });

  const mandalay = await prisma.city.upsert({
    where: { slug: 'mandalay' },
    update: { name: 'Mandalay' },
    create: { name: 'Mandalay', slug: 'mandalay' },
  });

  const townshipMap = new Map<string, number>();

  for (const name of YANGON_TOWNSHIPS) {
    const slug = toSlug(name);
    const t = await prisma.township.upsert({
      where: { slug },
      update: { name, cityId: yangon.id },
      create: { name, slug, cityId: yangon.id },
    });
    townshipMap.set(slug, t.id);
  }

  for (const name of MANDALAY_TOWNSHIPS) {
    const slug = toSlug(name);
    const t = await prisma.township.upsert({
      where: { slug },
      update: { name, cityId: mandalay.id },
      create: { name, slug, cityId: mandalay.id },
    });
    townshipMap.set(slug, t.id);
  }

  console.log(`Seeded ${YANGON_TOWNSHIPS.length} Yangon + ${MANDALAY_TOWNSHIPS.length} Mandalay townships.`);

  const adminPasswordHash = await hashPassword(env.ADMIN_PASSWORD);
  await prisma.user.upsert({
    where: { email: env.ADMIN_EMAIL.toLowerCase() },
    update: {
      name: 'Portal Admin',
      role: Role.ADMIN,
    },
    create: {
      email: env.ADMIN_EMAIL.toLowerCase(),
      passwordHash: adminPasswordHash,
      name: 'Portal Admin',
      phone: '09700000000',
      role: Role.ADMIN,
    },
  });

  const demoPassHash = await hashPassword('password123');
  const agentUser = await prisma.user.upsert({
    where: { email: 'agent@portal.local' },
    update: {
      role: Role.AGENT,
      agentVerification: VerificationStatus.APPROVED,
      agencyName: 'Golden Yangon Realty',
    },
    create: {
      email: 'agent@portal.local',
      passwordHash: demoPassHash,
      name: 'Ko Aung Myo',
      phone: '09791234567',
      viberPhone: '09791234567',
      messengerUsername: 'koaung.realty',
      role: Role.AGENT,
      agentVerification: VerificationStatus.APPROVED,
      agencyName: 'Golden Yangon Realty',
    },
  });

  const regularUser = await prisma.user.upsert({
    where: { email: 'user@portal.local' },
    update: {},
    create: {
      email: 'user@portal.local',
      passwordHash: demoPassHash,
      name: 'Ma Su Su',
      phone: '09421234567',
      viberPhone: '09421234567',
      role: Role.USER,
      agentVerification: VerificationStatus.NONE,
    },
  });

  const existingListingCount = await prisma.listing.count();
  if (existingListingCount === 0) {
    console.log('Seeding 30 demo listings with sharp-generated placeholder images...');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);

    for (let i = 0; i < SAMPLE_LISTINGS.length; i++) {
      const item = SAMPLE_LISTINGS[i];
      const townshipId = townshipMap.get(item.townshipSlug);
      if (!townshipId) throw new Error(`Missing township slug: ${item.townshipSlug}`);

      const ownerId = item.byAgent ? agentUser.id : regularUser.id;
      const publishedAt = new Date(now.getTime() - i * 3600 * 1000);

      const listing = await prisma.listing.create({
        data: {
          ownerId,
          townshipId,
          purpose: item.purpose,
          propertyType: item.propertyType,
          title: item.title,
          description: item.description,
          priceMmk: BigInt(item.priceMmk),
          priceNegotiable: item.priceNegotiable ?? false,
          bedrooms: item.bedrooms ?? null,
          bathrooms: item.bathrooms ?? null,
          areaSqft: item.areaSqft ?? null,
          landWidthFt: item.landWidthFt ?? null,
          landLengthFt: item.landLengthFt ?? null,
          floor: item.floor ?? null,
          hasLift: item.hasLift ?? null,
          ownershipDoc: item.ownershipDoc ?? null,
          furnishing: item.furnishing ?? null,
          advanceMonths: item.advanceMonths ?? null,
          address: item.address,
          status: ListingStatus.ACTIVE,
          publishedAt,
          expiresAt,
        },
      });

      const img1 = await createPlaceholderImagePair(
        `seed_${listing.id}_1`,
        `${item.propertyType.replace('_', ' ')} (${item.purpose})`,
        i
      );
      const img2 = await createPlaceholderImagePair(
        `seed_${listing.id}_2`,
        item.townshipSlug.replace(/-/g, ' ').toUpperCase(),
        i + 2
      );

      await prisma.listingImage.createMany({
        data: [
          { listingId: listing.id, url: img1, position: 0 },
          { listingId: listing.id, url: img2, position: 1 },
        ],
      });
    }
    console.log(`Seeded ${SAMPLE_LISTINGS.length} ACTIVE listings.`);
  } else {
    console.log(`Skipping listing seed (${existingListingCount} listings already exist).`);
  }
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
