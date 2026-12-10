import { useEffect, useMemo, useRef, useState } from "react";
import type { StationRecord } from "../api/stations";
import type { ParsedTrain } from "../api/trains";
import type { StationBoardSlice } from "../hooks/useStationBoard";
import type { FavouriteToggleResult } from "../hooks/useFavouriteStations";
import { formatStockholm } from "../lib/formatTime";
import {
  favouriteLimit,
  type FavouriteStation,
} from "../lib/favouriteStations";
import {
  matchTrainOnMap,
  toBoardRows,
  type BoardRow,
} from "../lib/stationBoard";
import { searchStations } from "../lib/stationSearch";

type BoardTab = "departures" | "arrivals";

type TimetablePanelProps = {
  open: boolean;
  onToggle: () => void;
  trainPanelOpen: boolean;
  favourites: readonly FavouriteStation[];
  onToggleFavourite: (station: FavouriteStation) => FavouriteToggleResult;
  stationsBySignature: ReadonlyMap<string, StationRecord>;
  stationsLoading: boolean;
  stationsError: string | null;
  board: Record<string, StationBoardSlice>;
  boardLoading: boolean;
  boardUpdatedAt: Date | null;
  trains: readonly ParsedTrain[];
  onSelectTrain: (train: ParsedTrain) => void;
};

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
      <path
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.6"
        d="M10 2.6 12.2 7.3 17.3 7.8 13.4 11.3 14.6 16.4 10 13.8 5.4 16.4 6.6 11.3 2.7 7.8 7.8 7.3 10 2.6z"
      />
    </svg>
  );
}

function rowMeta(row: BoardRow): string {
  const parts: string[] = [];
  if (row.operatorLabel) parts.push(row.operatorLabel);
  if (row.track) parts.push(`Spår ${row.track}`);
  if (row.canceled) parts.push("Inställt");
  else if (row.delayed) parts.push("Försenat");
  return parts.join(" · ");
}

function placeLine(row: BoardRow, tab: BoardTab): string | null {
  if (tab === "arrivals" && row.origin) return `Från ${row.origin}`;
  if (!row.destination) return null;
  return tab === "arrivals" ? `Mot ${row.destination}` : row.destination;
}

function BoardRowItem({
  row,
  tab,
  train,
  onSelectTrain,
}: {
  row: BoardRow;
  tab: BoardTab;
  train: ParsedTrain | null;
  onSelectTrain: (train: ParsedTrain) => void;
}) {
  const place = placeLine(row, tab);
  const meta = rowMeta(row);
  const tone = row.canceled ? "text-red-800" : "text-gray-900";

  const body = (
    <>
      <div className="w-14 shrink-0 text-right tabular-nums">
        {row.dayLabel ? (
          <p className="m-0 text-[10px] leading-tight text-gray-500">
            {row.dayLabel}
          </p>
        ) : null}
        <p
          className={`m-0 text-sm leading-tight ${
            row.canceled ? "line-through" : "font-semibold"
          }`}
        >
          {row.advertisedTime}
        </p>
        {row.estimatedTime ? (
          <p className="m-0 text-[11px] font-medium leading-tight text-amber-800">
            ber. {row.estimatedTime}
          </p>
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <p
          className={`m-0 text-sm font-medium leading-tight ${
            row.canceled ? "line-through" : ""
          }`}
        >
          {row.trainNumber}
        </p>
        {place ? (
          <p className="m-0 truncate text-sm leading-snug">{place}</p>
        ) : null}
        {row.via && row.destination ? (
          <p className="m-0 truncate text-xs leading-snug text-gray-500">
            via {row.via}
          </p>
        ) : null}
        {meta ? (
          <p className="m-0 text-xs leading-snug text-gray-600">{meta}</p>
        ) : null}
        {row.note ? (
          <p className="m-0 text-xs leading-snug text-amber-800">{row.note}</p>
        ) : null}
      </div>
      {train ? (
        <span className="shrink-0 self-center text-gray-400" aria-hidden="true">
          ›
        </span>
      ) : null}
    </>
  );

  const className = `flex w-full items-start gap-3 px-3 py-2.5 text-left ${tone}`;

  if (!train) {
    return <li className={className}>{body}</li>;
  }

  return (
    <li>
      <button
        type="button"
        className={`${className} hover:bg-gray-50`}
        aria-label={`Visa tåg ${row.trainNumber} på kartan`}
        onClick={() => onSelectTrain(train)}
      >
        {body}
      </button>
    </li>
  );
}

function StationSection({
  station,
  slice,
  tab,
  onTab,
  now,
  stationsBySignature,
  trains,
  onSelectTrain,
  onRemove,
}: {
  station: FavouriteStation;
  slice: StationBoardSlice | undefined;
  tab: BoardTab;
  onTab: (tab: BoardTab) => void;
  now: number;
  stationsBySignature: ReadonlyMap<string, StationRecord>;
  trains: readonly ParsedTrain[];
  onSelectTrain: (train: ParsedTrain) => void;
  onRemove: () => void;
}) {
  const name =
    stationsBySignature.get(station.signature)?.name ?? station.name;
  const departures = useMemo(
    () =>
      toBoardRows(slice?.departures ?? [], stationsBySignature, now, "Avgang"),
    [slice, stationsBySignature, now],
  );
  const arrivals = useMemo(
    () =>
      toBoardRows(slice?.arrivals ?? [], stationsBySignature, now, "Ankomst"),
    [slice, stationsBySignature, now],
  );
  const rows = tab === "departures" ? departures : arrivals;
  const error =
    tab === "departures" ? slice?.departureError : slice?.arrivalError;
  const emptyLabel =
    tab === "departures"
      ? "Inga avgångar den närmaste tiden."
      : "Inga ankomster den närmaste tiden.";
  const loadingLabel =
    tab === "departures" ? "Hämtar avgångar…" : "Hämtar ankomster…";

  return (
    <section className="rounded-lg border border-gray-200" aria-label={name}>
      <header className="flex items-center gap-2 border-b border-gray-100 px-3 py-2">
        <h3 className="m-0 min-w-0 flex-1 truncate text-sm font-semibold">
          {name}
        </h3>
        <button
          type="button"
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-amber-500 hover:bg-amber-50"
          aria-pressed="true"
          aria-label={`Ta bort ${name} som favorit`}
          onClick={onRemove}
        >
          <StarIcon filled />
        </button>
      </header>
      <div
        className="grid grid-cols-2 gap-1 p-1"
        role="tablist"
        aria-label={`Avgångar och ankomster för ${name}`}
      >
        <button
          type="button"
          role="tab"
          id={`${station.signature}-departures-tab`}
          aria-selected={tab === "departures"}
          aria-controls={`${station.signature}-board`}
          className={`rounded-md px-2 py-1.5 text-sm font-medium ${
            tab === "departures"
              ? "bg-sky-700 text-white"
              : "text-gray-700 hover:bg-gray-100"
          }`}
          onClick={() => onTab("departures")}
        >
          Avgångar{slice ? ` ${departures.length}` : ""}
        </button>
        <button
          type="button"
          role="tab"
          id={`${station.signature}-arrivals-tab`}
          aria-selected={tab === "arrivals"}
          aria-controls={`${station.signature}-board`}
          className={`rounded-md px-2 py-1.5 text-sm font-medium ${
            tab === "arrivals"
              ? "bg-sky-700 text-white"
              : "text-gray-700 hover:bg-gray-100"
          }`}
          onClick={() => onTab("arrivals")}
        >
          Ankomster{slice ? ` ${arrivals.length}` : ""}
        </button>
      </div>
      <div
        id={`${station.signature}-board`}
        role="tabpanel"
        aria-labelledby={`${station.signature}-${tab}-tab`}
      >
        {!slice ? (
          <p className="m-0 px-3 py-3 text-sm text-gray-600">{loadingLabel}</p>
        ) : null}
        {slice && error ? (
          <p className="m-0 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        {slice && !error && rows.length === 0 ? (
          <p className="m-0 px-3 py-3 text-sm text-gray-600">{emptyLabel}</p>
        ) : null}
        {rows.length > 0 ? (
          <ol className="m-0 list-none divide-y divide-gray-100 p-0">
            {rows.map((row) => (
              <BoardRowItem
                key={row.id}
                row={row}
                tab={tab}
                train={matchTrainOnMap(trains, row.trainNumber, row.advertisedIso)}
                onSelectTrain={onSelectTrain}
              />
            ))}
          </ol>
        ) : null}
      </div>
    </section>
  );
}

export function TimetablePanel({
  open,
  onToggle,
  trainPanelOpen,
  favourites,
  onToggleFavourite,
  stationsBySignature,
  stationsLoading,
  stationsError,
  board,
  boardLoading,
  boardUpdatedAt,
  trains,
  onSelectTrain,
}: TimetablePanelProps) {
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [tabs, setTabs] = useState<Record<string, BoardTab>>({});
  const [now, setNow] = useState(() => Date.now());
  const searchRef = useRef<HTMLInputElement>(null);

  const stations = useMemo(
    () => [...stationsBySignature.values()],
    [stationsBySignature],
  );
  const matches = useMemo(
    () => searchStations(stations, query),
    [stations, query],
  );
  const favouriteSignatures = useMemo(
    () => new Set(favourites.map((station) => station.signature)),
    [favourites],
  );

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open || favourites.length > 0) return;
    searchRef.current?.focus();
  }, [open, favourites.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onToggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onToggle]);

  function activate(station: Pick<StationRecord, "signature" | "name">) {
    const result = onToggleFavourite({
      signature: station.signature,
      name: station.name,
    });
    if (result === "added") {
      setQuery("");
      setNotice(null);
      return;
    }
    if (result === "limit") {
      setNotice(`Du kan spara högst ${favouriteLimit()} stationer.`);
      return;
    }
    setNotice(null);
  }

  const buttonClass = [
    "absolute right-3 bottom-14 z-[1000] inline-flex items-center rounded-[10px] bg-white/95 px-3 py-2 text-sm font-medium text-gray-900 shadow-[0_1px_8px_rgba(17,24,39,0.18)] hover:bg-white",
    "lg:bottom-auto lg:top-3",
    trainPanelOpen ? "md:right-[23.75rem]" : "",
    open ? "lg:hidden" : "",
  ].join(" ");

  const panelClass = [
    "fixed z-[1050] flex flex-col overflow-hidden rounded-xl bg-white text-gray-900 shadow-[0_8px_30px_rgba(17,24,39,0.18)]",
    // Sit below the top-left overlay and above the zoom/locate controls.
    "right-3 bottom-32 left-3 top-[min(17rem,calc(100dvh-26rem))]",
    "lg:top-3 lg:bottom-8 lg:left-auto",
    trainPanelOpen
      ? "md:right-[23.75rem] lg:w-[min(24rem,calc(100vw-45rem))]"
      : "lg:w-[min(24rem,calc(100vw-1.5rem))]",
  ].join(" ");

  return (
    <>
      <button
        type="button"
        className={buttonClass}
        aria-expanded={open}
        aria-controls={open ? "timetable-panel" : undefined}
        onClick={onToggle}
      >
        Tidtabell
      </button>
      {open ? (
        <aside
          id="timetable-panel"
          className={panelClass}
          role="dialog"
          aria-label="Tidtabell"
        >
          <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-gray-300 lg:hidden" />
          <header className="flex items-start gap-3 px-3 pt-2 pb-2 lg:pt-3">
            <div className="min-w-0 flex-1">
              <h2 className="m-0 text-base font-semibold tracking-tight">
                Tidtabell
              </h2>
              {boardUpdatedAt ? (
                <p className="m-0 text-xs text-gray-500">
                  Uppdaterad {formatStockholm(boardUpdatedAt)}
                </p>
              ) : boardLoading && favourites.length > 0 ? (
                <p className="m-0 text-xs text-gray-500">Hämtar tidtabell…</p>
              ) : (
                <p className="m-0 text-xs text-gray-500">
                  Avgångar och ankomster för dina favoriter
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onToggle}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-lg leading-none text-gray-600 hover:bg-gray-100"
              aria-label="Stäng"
            >
              ×
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
            <div className="sticky top-0 z-10 bg-white pb-2">
              <label className="block">
                <span className="sr-only">Sök station</span>
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && matches[0]) {
                      event.preventDefault();
                      activate(matches[0]);
                    }
                  }}
                  placeholder="Sök station"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  className="w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-sky-600"
                />
              </label>
              {notice ? (
                <p className="mt-1 mb-0 text-xs text-amber-800">{notice}</p>
              ) : null}
              {query.trim() && stationsLoading && stations.length === 0 ? (
                <p className="mt-1 mb-0 text-xs text-gray-500">
                  Hämtar stationer…
                </p>
              ) : null}
              {query.trim() && stationsError && stations.length === 0 ? (
                <p className="mt-1 mb-0 text-xs text-red-700">{stationsError}</p>
              ) : null}
              {query.trim() && !stationsLoading && matches.length === 0 && stations.length > 0 ? (
                <p className="mt-1 mb-0 text-xs text-gray-500">
                  Ingen station hittades.
                </p>
              ) : null}
              {matches.length > 0 ? (
                <ul className="mt-1 mb-0 max-h-48 list-none overflow-y-auto rounded-md border border-gray-200 p-0">
                  {matches.map((station) => {
                    const selected = favouriteSignatures.has(station.signature);
                    return (
                      <li key={station.signature}>
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm hover:bg-gray-50"
                          aria-pressed={selected}
                          aria-label={
                            selected
                              ? `Ta bort ${station.name} som favorit`
                              : `Lägg till ${station.name} som favorit`
                          }
                          onClick={() => activate(station)}
                        >
                          <span
                            className={
                              selected ? "text-amber-500" : "text-gray-400"
                            }
                          >
                            <StarIcon filled={selected} />
                          </span>
                          <span className="min-w-0 flex-1 truncate">
                            {station.name}
                          </span>
                          <span className="shrink-0 text-xs text-gray-500">
                            {station.signature}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>

            {favourites.length === 0 ? (
              <p className="m-0 text-sm leading-snug text-gray-600">
                Inga favoritstationer ännu. Sök en station och märk den med
                stjärnan, så visas avgångar och ankomster här.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {favourites.map((station) => (
                  <StationSection
                    key={station.signature}
                    station={station}
                    slice={board[station.signature]}
                    tab={tabs[station.signature] ?? "departures"}
                    onTab={(next) =>
                      setTabs((prev) => ({
                        ...prev,
                        [station.signature]: next,
                      }))
                    }
                    now={now}
                    stationsBySignature={stationsBySignature}
                    trains={trains}
                    onSelectTrain={onSelectTrain}
                    onRemove={() =>
                      activate({
                        signature: station.signature,
                        name:
                          stationsBySignature.get(station.signature)?.name ??
                          station.name,
                      })
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </aside>
      ) : null}
    </>
  );
}
