import { formatStoredDate } from './beijing-date.js';

export interface ListingPhotoRecord {
  id: string;
  position: number | null;
  storageKey: string;
}

export interface ListingDetailRecord {
  id: string;
  name: string;
  placeName: string | null;
  latitude: { toNumber(): number };
  longitude: { toNumber(): number };
  addressLine: string;
  homeType: string;
  areaSquareMeters: { toNumber(): number } | null;
  bedroomCount: number;
  bedCount: number;
  guestCapacity: number;
  checkInTime: string;
  checkOutTime: string;
  minNights: number;
  maxNights: number;
  cleaningNotes: string;
  amenities: string[];
  prohibitions: string[];
  status: string;
  rejectionReason: string | null;
  photos: ListingPhotoRecord[];
  stayRanges: Array<{ startDate: Date; endDate: Date; nights: number }>;
}

export interface ListingDetailView {
  id: string;
  name: string;
  placeName: string | null;
  latitude: number;
  longitude: number;
  addressLine: string;
  homeType: string;
  areaSquareMeters: number | null;
  bedroomCount: number;
  bedCount: number;
  guestCapacity: number;
  photos: Array<{ id: string; position: number | null; url: string | null }>;
  amenities: string[];
  checkInTime: string;
  checkOutTime: string;
  minNights: number;
  maxNights: number;
  stayRanges: Array<{ startDate: string; endDate: string; nights: number }>;
  prohibitions: string[];
  cleaningNotes: string;
  status: string;
  rejectionReason: string | null;
}

export function toListingDetail(
  listing: ListingDetailRecord,
  sign: (storageKey: string) => string | null,
): ListingDetailView {
  const photos = [...listing.photos].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );
  const stayRanges = [...listing.stayRanges].sort((a, b) =>
    a.startDate.getTime() - b.startDate.getTime(),
  );

  return {
    id: listing.id,
    name: listing.name,
    placeName: listing.placeName,
    latitude: listing.latitude.toNumber(),
    longitude: listing.longitude.toNumber(),
    addressLine: listing.addressLine,
    homeType: listing.homeType,
    areaSquareMeters: listing.areaSquareMeters?.toNumber() ?? null,
    bedroomCount: listing.bedroomCount,
    bedCount: listing.bedCount,
    guestCapacity: listing.guestCapacity,
    photos: photos.map((photo) => ({
      id: photo.id,
      position: photo.position,
      url: sign(photo.storageKey),
    })),
    amenities: listing.amenities,
    checkInTime: listing.checkInTime,
    checkOutTime: listing.checkOutTime,
    minNights: listing.minNights,
    maxNights: listing.maxNights,
    stayRanges: stayRanges.map((range) => ({
      startDate: formatStoredDate(range.startDate),
      endDate: formatStoredDate(range.endDate),
      nights: range.nights,
    })),
    prohibitions: listing.prohibitions,
    cleaningNotes: listing.cleaningNotes,
    status: listing.status,
    rejectionReason:
      listing.status === 'REJECTED' ? listing.rejectionReason : null,
  };
}
