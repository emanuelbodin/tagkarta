import type { StationAnnouncement } from "../api/announcements";
import type { StationRecord } from "../api/stations";
import type { ParsedTrain } from "../api/trains";
import { formatStockholmClock, stockholmDateKey } from "./formatTime";

/** Keep a train on the board briefly after its effective time. */
export const BOARD_GRACE_MS = 3 * 60 * 1000;

export type BoardRow = {
  id: string;
  advertisedIso: string;
  advertisedMs: number;
  advertisedTime: string;
  dayLabel?: string;
  estimatedTime?: string;
  delayed: boolean;
  canceled: boolean;
  trainNumber: string;
  operator?: string;
  operatorLabel?: string;
  destination?: string;
  origin?: string;
  via?: string;
  track?: string;
  note?: string;
};

function primaryLocation(
  locations: StationAnnouncement["toLocation"],
): StationAnnouncement["toLocation"][number] | undefined {
  if (locations.length === 0) return undefined;
  return locations
    .map((location, index) => ({ location, index }))
    .sort((a, b) => {
      const order = (a.location.order ?? a.index) - (b.location.order ?? b.index);
      if (order !== 0) return order;
      return (a.location.priority ?? 99) - (b.location.priority ?? 99);
    })[0]?.location;
}

function resolvedName(
  signature: string | undefined,
  stations: ReadonlyMap<string, StationRecord>,
): string | undefined {
  if (!signature) return undefined;
  return stations.get(signature)?.name;
}

function dayLabel(iso: string, now: number): string | undefined {
  const day = stockholmDateKey(iso);
  const today = stockholmDateKey(new Date(now).toISOString());
  if (!day || !today || day === today) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm",
    day: "numeric",
    month: "short",
  }).format(date);
}

function placeName(
  signature: string | undefined,
  stations: ReadonlyMap<string, StationRecord>,
  hereSignature: string,
  hereName: string | undefined,
  fallbackName: string | undefined,
): string | undefined {
  if (!signature || signature === hereSignature) return undefined;
  const mapped = resolvedName(signature, stations);
  if (mapped && mapped !== hereName) return mapped;
  if (!mapped && fallbackName && fallbackName !== hereName) return fallbackName;
  return undefined;
}

export function toBoardRows(
  announcements: readonly StationAnnouncement[],
  stations: ReadonlyMap<string, StationRecord>,
  now: number,
  activity: "Avgang" | "Ankomst",
): BoardRow[] {
  const rows: BoardRow[] = [];

  for (const announcement of announcements) {
    if (
      announcement.activityType &&
      announcement.activityType !== activity
    ) {
      continue;
    }

    const advertisedMs = Date.parse(announcement.advertisedTimeAtLocation);
    if (!Number.isFinite(advertisedMs)) continue;

    const estimatedMs = announcement.estimatedTimeAtLocation
      ? Date.parse(announcement.estimatedTimeAtLocation)
      : Number.NaN;
    const hasEstimate = Number.isFinite(estimatedMs);
    const effectiveMs =
      !announcement.canceled && hasEstimate ? estimatedMs : advertisedMs;
    if (effectiveMs < now - BOARD_GRACE_MS) continue;

    const advertisedTime = formatStockholmClock(
      announcement.advertisedTimeAtLocation,
    );
    const estimatedClock =
      hasEstimate && !announcement.canceled
        ? formatStockholmClock(announcement.estimatedTimeAtLocation ?? "")
        : "";
    const estimateDiffers =
      estimatedClock !== "" && estimatedClock !== advertisedTime;

    const hereName = resolvedName(announcement.locationSignature, stations);
    const destinationRef = primaryLocation(announcement.toLocation);
    const destination = placeName(
      destinationRef?.signature,
      stations,
      announcement.locationSignature,
      hereName,
      announcement.toName,
    );

    const originRef = primaryLocation(announcement.fromLocation);
    const originName = originRef
      ? resolvedName(originRef.signature, stations)
      : undefined;
    const origin =
      originRef &&
      originRef.signature !== announcement.locationSignature &&
      originName &&
      originName !== hereName
        ? originName
        : undefined;

    const viaNames: string[] = [];
    const viaSorted = [...announcement.viaToLocation].sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0),
    );
    for (const via of viaSorted) {
      const name = resolvedName(via.signature, stations);
      if (!name || name === destination || name === hereName) continue;
      if (!viaNames.includes(name)) viaNames.push(name);
    }

    const operatorLabel = announcement.product || announcement.operator;

    rows.push({
      id: announcement.activityId,
      advertisedIso: announcement.advertisedTimeAtLocation,
      advertisedMs,
      advertisedTime,
      dayLabel: dayLabel(announcement.advertisedTimeAtLocation, now),
      estimatedTime: estimateDiffers ? estimatedClock : undefined,
      delayed: estimateDiffers && hasEstimate && estimatedMs > advertisedMs,
      canceled: announcement.canceled,
      trainNumber: announcement.advertisedTrainIdent,
      operator: announcement.operator,
      operatorLabel,
      destination,
      origin,
      via: viaNames.length > 0 ? viaNames.slice(0, 3).join(", ") : undefined,
      track: announcement.trackAtLocation,
      note: announcement.deviation,
    });
  }

  rows.sort(
    (a, b) =>
      a.advertisedMs - b.advertisedMs ||
      a.trainNumber.localeCompare(b.trainNumber, "sv", { numeric: true }),
  );
  return rows;
}

export function matchTrainOnMap(
  trains: readonly ParsedTrain[],
  trainNumber: string,
  advertisedIso: string,
): ParsedTrain | null {
  const number = trainNumber.trim();
  if (!number) return null;

  const matches = trains.filter(
    (train) =>
      train.advertisedTrainNumber === number ||
      train.operationalTrainNumber === number,
  );
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0];

  const day = stockholmDateKey(advertisedIso);
  if (!day) return matches[0];

  const dated = matches.filter((train) => {
    const departure = train.operationalTrainDepartureDate.trim();
    if (!departure) return false;
    return stockholmDateKey(departure) === day || departure.startsWith(day);
  });
  return dated[0] ?? matches[0];
}
