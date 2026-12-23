import type {
  City,
  Listing,
  ListingImage,
  Township,
  User,
} from '../generated/prisma/client.js';
import { Role, VerificationStatus } from '../generated/prisma/enums.js';

export function isVerifiedAgent(user: Pick<User, 'role' | 'agentVerification'>): boolean {
  return user.role === Role.AGENT || user.agentVerification === VerificationStatus.APPROVED;
}

export function serializeAuthUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    viberPhone: user.viberPhone,
    messengerUsername: user.messengerUsername,
    role: user.role,
    agentVerification: user.agentVerification,
    agencyName: user.agencyName,
    isVerifiedAgent: isVerifiedAgent(user),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export function toThumbUrl(url: string): string {
  return url.replace(/(\.\w+)$/, '_thumb$1');
}

export function serializeImage(img: ListingImage) {
  return {
    id: img.id,
    url: img.url,
    thumbUrl: toThumbUrl(img.url),
    position: img.position,
  };
}

type ListingWithRelations = Listing & {
  township: Township & { city: City };
  images: ListingImage[];
  owner: Pick<
    User,
    'id' | 'name' | 'role' | 'agentVerification' | 'phone' | 'viberPhone' | 'messengerUsername' | 'agencyName'
  >;
};

export function serializeListingCard(listing: ListingWithRelations) {
  const firstImage = listing.images[0];
  return {
    id: listing.id,
    title: listing.title,
    purpose: listing.purpose,
    propertyType: listing.propertyType,
    priceMmk: Number(listing.priceMmk),
    priceNegotiable: listing.priceNegotiable,
    bedrooms: listing.bedrooms,
    bathrooms: listing.bathrooms,
    areaSqft: listing.areaSqft,
    status: listing.status,
    rejectionReason: listing.rejectionReason,
    township: {
      id: listing.township.id,
      name: listing.township.name,
      slug: listing.township.slug,
      city: {
        id: listing.township.city.id,
        name: listing.township.city.name,
        slug: listing.township.city.slug,
      },
    },
    coverImage: firstImage
      ? { url: firstImage.url, thumbUrl: toThumbUrl(firstImage.url) }
      : null,
    owner: {
      id: listing.owner.id,
      name: listing.owner.name,
      isVerifiedAgent: isVerifiedAgent(listing.owner),
    },
    publishedAt: listing.publishedAt ? listing.publishedAt.toISOString() : null,
    expiresAt: listing.expiresAt ? listing.expiresAt.toISOString() : null,
    createdAt: listing.createdAt.toISOString(),
  };
}

export function serializeListingDetail(listing: ListingWithRelations) {
  return {
    ...serializeListingCard(listing),
    description: listing.description,
    address: listing.address,
    landWidthFt: listing.landWidthFt,
    landLengthFt: listing.landLengthFt,
    floor: listing.floor,
    hasLift: listing.hasLift,
    ownershipDoc: listing.ownershipDoc,
    furnishing: listing.furnishing,
    advanceMonths: listing.advanceMonths,
    viewCount: listing.viewCount,
    images: listing.images.map(serializeImage),
    owner: {
      id: listing.owner.id,
      name: listing.owner.name,
      isVerifiedAgent: isVerifiedAgent(listing.owner),
      phone: listing.owner.phone,
      viberPhone: listing.owner.viberPhone,
      messengerUsername: listing.owner.messengerUsername,
      agencyName: listing.owner.agencyName,
    },
    updatedAt: listing.updatedAt.toISOString(),
  };
}
