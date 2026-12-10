import { API_ORIGIN } from "./trains";

/** Look back far enough to keep a train that is a few minutes late. */
export const BOARD_LOOKBACK_MS = 15 * 60 * 1000;
/** Forward window. Unfiltered announcements span multiple days and several MB. */
export const BOARD_LOOKAHEAD_MS = 3 * 60 * 60 * 1000;
export const BOARD_POLL_MS = 45_000;

export type BoardKind = "departures" | "arrivals";

export type AnnouncementLocation = {
  /** Station signature. The API field is `locationName`, but the value is a signature. */
  signature: string;
  priority?: number;
  order?: number;
};

export type StationAnnouncement = {
  activityId: string;
  activityType?: string;
  locationSignature: string;
  advertisedTimeAtLocation: string;
  estimatedTimeAtLocation?: string;
  estimatedTimeIsPreliminary?: boolean;
  advertisedTrainIdent: string;
  toLocation: AnnouncementLocation[];
  viaToLocation: AnnouncementLocation[];
  /**
   * Journey origin, when the payload includes it. The live departures/arrivals
   * responses do not send `fromLocation`. `fromName` on these rows is the
   * announcement's own station, not the origin, so it is not parsed as one.
   */
  fromLocation: AnnouncementLocation[];
  trackAtLocation?: string;
  canceled: boolean;
  operator?: string;
  product?: string;
  deviation?: string;
  /** Destination name already resolved by the API, when present. */
  toName?: string;
};

export type TimeWindow = {
  from: string;
  to: string;
};

export function boardWindow(now = Date.now()): TimeWindow {
  return {
    from: new Date(now - BOARD_LOOKBACK_MS).toISOString(),
    to: new Date(now + BOARD_LOOKAHEAD_MS).toISOString(),
  };
}

function readString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function readLocations(value: unknown): AnnouncementLocation[] {
  if (!Array.isArray(value)) return [];
  const locations: AnnouncementLocation[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const signature = readString(rec.locationName);
    if (!signature) continue;
    const location: AnnouncementLocation = { signature };
    if (typeof rec.priority === "number" && Number.isFinite(rec.priority)) {
      location.priority = rec.priority;
    }
    if (typeof rec.order === "number" && Number.isFinite(rec.order)) {
      location.order = rec.order;
    }
    locations.push(location);
  }
  return locations;
}

function readDeviation(value: unknown): string | undefined {
  const texts: string[] = [];
  const collect = (item: unknown) => {
    if (!item || typeof item !== "object") return;
    const description = readString(
      (item as Record<string, unknown>).description,
    );
    if (description) texts.push(description);
  };
  if (Array.isArray(value)) value.forEach(collect);
  else collect(value);
  return texts.length > 0 ? texts.join(". ") : undefined;
}

function readProduct(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const description = readString(
      (item as Record<string, unknown>).description,
    );
    if (description) return description;
  }
  return undefined;
}

function parseOne(item: unknown): StationAnnouncement | null {
  if (!item || typeof item !== "object") return null;
  const rec = item as Record<string, unknown>;

  const advertisedTimeAtLocation = readString(rec.advertisedTimeAtLocation);
  const advertisedTrainIdent = readString(rec.advertisedTrainIdent);
  if (!advertisedTimeAtLocation || !advertisedTrainIdent) return null;

  const activityType = readString(rec.activityType);
  const locationSignature = readString(rec.locationSignature) ?? "";

  const announcement: StationAnnouncement = {
    activityId:
      readString(rec.activityId) ??
      `${locationSignature}|${advertisedTrainIdent}|${advertisedTimeAtLocation}`,
    locationSignature,
    advertisedTimeAtLocation,
    advertisedTrainIdent,
    toLocation: readLocations(rec.toLocation),
    viaToLocation: readLocations(rec.viaToLocation),
    fromLocation: readLocations(rec.fromLocation),
    canceled: rec.canceled === true,
  };

  if (activityType) announcement.activityType = activityType;

  const estimated = readString(rec.estimatedTimeAtLocation);
  if (estimated) announcement.estimatedTimeAtLocation = estimated;
  if (typeof rec.estimatedTimeIsPreliminary === "boolean") {
    announcement.estimatedTimeIsPreliminary = rec.estimatedTimeIsPreliminary;
  }

  const track = readString(rec.trackAtLocation);
  if (track) announcement.trackAtLocation = track;

  const operator = readString(rec.operator);
  if (operator) announcement.operator = operator;

  const product = readProduct(rec.productInformation);
  if (product) announcement.product = product;

  const deviation = readDeviation(rec.deviation);
  if (deviation) announcement.deviation = deviation;

  const toName = readString(rec.toName);
  if (toName) announcement.toName = toName;

  return announcement;
}

export function parseAnnouncements(payload: unknown): StationAnnouncement[] {
  if (!Array.isArray(payload)) {
    throw new Error("Tidtabellen kunde inte tolkas.");
  }
  const announcements: StationAnnouncement[] = [];
  for (const item of payload) {
    const parsed = parseOne(item);
    if (parsed) announcements.push(parsed);
  }
  return announcements;
}

function announcementsUrl(
  signature: string,
  kind: BoardKind,
  window: TimeWindow,
): string {
  const params = new URLSearchParams({
    from: window.from,
    to: window.to,
  });
  const path = `/api/stations/${encodeURIComponent(signature)}/${kind}?${params.toString()}`;
  return import.meta.env.DEV ? path : `${API_ORIGIN}${path}`;
}

function failureMessage(kind: BoardKind, status?: number): string {
  const what = kind === "departures" ? "avgångar" : "ankomster";
  if (status == null) {
    return `Kunde inte hämta ${what}. Kontrollera nätverket.`;
  }
  return `Kunde inte hämta ${what} (HTTP ${status}).`;
}

export async function fetchStationAnnouncements(
  signature: string,
  kind: BoardKind,
  window: TimeWindow,
  signal?: AbortSignal,
): Promise<StationAnnouncement[]> {
  let response: Response;
  try {
    response = await fetch(announcementsUrl(signature, kind, window), {
      headers: { Accept: "application/json" },
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error(failureMessage(kind));
  }

  if (!response.ok) {
    throw new Error(failureMessage(kind, response.status));
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Tidtabellen kunde inte tolkas.");
  }

  return parseAnnouncements(payload);
}
