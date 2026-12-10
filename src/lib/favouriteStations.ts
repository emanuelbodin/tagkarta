const STORAGE_KEY = "tagkarta.favouriteStations";

const MAX_FAVOURITES = 8;
const MAX_SIGNATURE_LENGTH = 16;
const MAX_NAME_LENGTH = 80;

const SIGNATURE_RE = /^[\p{L}\p{N}]{1,16}$/u;

export type FavouriteStation = {
  signature: string;
  name: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeSignature(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const signature = value.trim();
  if (!signature || signature.length > MAX_SIGNATURE_LENGTH) return null;
  if (!SIGNATURE_RE.test(signature)) return null;
  return signature;
}

function sanitizeName(value: unknown, signature: string): string {
  if (typeof value !== "string") return signature;
  const name = value.trim().slice(0, MAX_NAME_LENGTH);
  return name || signature;
}

/** Parse a localStorage payload. Invalid JSON or a non-array falls back to none. */
export function parseFavouriteStations(raw: string): FavouriteStation[] {
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const stations: FavouriteStation[] = [];
    const seen = new Set<string>();
    for (const item of data) {
      if (!isRecord(item)) continue;
      const signature = sanitizeSignature(item.signature);
      if (!signature || seen.has(signature)) continue;
      seen.add(signature);
      stations.push({
        signature,
        name: sanitizeName(item.name, signature),
      });
      if (stations.length >= MAX_FAVOURITES) break;
    }
    return stations;
  } catch {
    return [];
  }
}

export function loadFavouriteStations(): FavouriteStation[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return parseFavouriteStations(raw);
  } catch {
    return [];
  }
}

export function saveFavouriteStations(stations: readonly FavouriteStation[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    const payload = parseFavouriteStations(JSON.stringify(stations));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Quota or private mode: in-memory favourites still apply for this visit.
  }
}

export function favouriteLimit(): number {
  return MAX_FAVOURITES;
}
