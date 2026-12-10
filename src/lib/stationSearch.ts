import type { StationRecord } from "../api/stations";

function fold(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase("sv")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

/**
 * Rank stations for the timetable search: exact signature, then name prefix,
 * then a word prefix, then a signature prefix, then a name substring.
 */
export function searchStations(
  stations: readonly StationRecord[],
  query: string,
  limit = 8,
): StationRecord[] {
  const q = fold(query);
  if (!q) return [];

  const scored: { station: StationRecord; score: number }[] = [];
  for (const station of stations) {
    const name = fold(station.name);
    const signature = fold(station.signature);
    let score: number | null = null;
    if (signature === q) score = 0;
    else if (name.startsWith(q)) score = 1;
    else if (name.split(/\s+/).some((part) => part.startsWith(q))) score = 2;
    else if (q.length >= 2 && signature.startsWith(q)) score = 3;
    else if (name.includes(q)) score = 4;
    if (score == null) continue;
    scored.push({ station, score });
  }

  scored.sort(
    (a, b) =>
      a.score - b.score ||
      a.station.name.localeCompare(b.station.name, "sv") ||
      a.station.signature.localeCompare(b.station.signature, "sv"),
  );

  return scored.slice(0, limit).map((item) => item.station);
}
