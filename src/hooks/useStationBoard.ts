import { useEffect, useRef, useState } from "react";
import {
  BOARD_POLL_MS,
  boardWindow,
  fetchStationAnnouncements,
  type StationAnnouncement,
} from "../api/announcements";

export type StationBoardSlice = {
  departures: StationAnnouncement[];
  arrivals: StationAnnouncement[];
  departureError: string | null;
  arrivalError: string | null;
};

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

/**
 * Departures and arrivals for favourite stations. Fetches only while `enabled`
 * (the timetable panel is open) and only for the given signatures.
 */
export function useStationBoard(
  signatures: readonly string[],
  enabled: boolean,
) {
  const [bySignature, setBySignature] = useState<
    Record<string, StationBoardSlice>
  >({});
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const dataRef = useRef(bySignature);
  dataRef.current = bySignature;
  const key = signatures.join("\n");

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    const sigs = key ? key.split("\n") : [];
    if (sigs.length === 0) {
      setBySignature({});
      dataRef.current = {};
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let inFlight = false;
    let cancelled = false;

    const load = async () => {
      if (inFlight || controller.signal.aborted) return;
      inFlight = true;
      const windowBounds = boardWindow();
      try {
        const entries = await Promise.all(
          sigs.map(async (signature) => {
            const previous = dataRef.current[signature];
            const slice: StationBoardSlice = {
              departures: previous?.departures ?? [],
              arrivals: previous?.arrivals ?? [],
              departureError: null,
              arrivalError: null,
            };

            const [departures, arrivals] = await Promise.allSettled([
              fetchStationAnnouncements(
                signature,
                "departures",
                windowBounds,
                controller.signal,
              ),
              fetchStationAnnouncements(
                signature,
                "arrivals",
                windowBounds,
                controller.signal,
              ),
            ]);
            if (controller.signal.aborted) return null;

            if (departures.status === "fulfilled") {
              slice.departures = departures.value;
            } else if (!isAbort(departures.reason)) {
              slice.departureError = errorText(
                departures.reason,
                "Kunde inte hämta avgångar.",
              );
            }

            if (arrivals.status === "fulfilled") {
              slice.arrivals = arrivals.value;
            } else if (!isAbort(arrivals.reason)) {
              slice.arrivalError = errorText(
                arrivals.reason,
                "Kunde inte hämta ankomster.",
              );
            }

            return [signature, slice] as const;
          }),
        );

        if (cancelled || controller.signal.aborted) return;

        const next: Record<string, StationBoardSlice> = {};
        for (const entry of entries) {
          if (!entry) continue;
          next[entry[0]] = entry[1];
        }
        dataRef.current = next;
        setBySignature(next);
        setUpdatedAt(new Date());
      } finally {
        inFlight = false;
        if (!cancelled && !controller.signal.aborted) setLoading(false);
      }
    };

    setLoading(true);
    void load();
    const id = window.setInterval(() => {
      void load();
    }, BOARD_POLL_MS);

    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(id);
    };
  }, [enabled, key]);

  return { bySignature, loading, updatedAt };
}
