# AGENTS.md

## Project

Vite + React + TypeScript + Tailwind CSS v4 + react-leaflet frontend. GitHub repo is `tagkarta`; product name in the UI is **tågkarta**. It shows live positions for all trains in Sweden on an OpenStreetMap map.

Frontend-only: no Node/Express backend, no CORS proxy service, no React Router. The browser never calls Trafikverket XML. All data is JSON from [trafikverket-api](https://github.com/emanuelbodin/trafikverket-api) at `https://trafikverket-api-production.up.railway.app/`. That repo owns the API contract — consume fields as-is; do not invent them.

No tests, linter, or formatter are configured.

## Setup

```bash
npm ci
npm run dev          # Vite, usually http://localhost:5173
npm run build        # tsc -b && vite build → dist/
PORT=3000 npm start  # serve dist on 0.0.0.0:$PORT (Railway)
```

- Package manager is npm (`package-lock.json`).
- Dev: Vite proxies `/api` → `https://trafikverket-api-production.up.railway.app/api` (`vite.config.ts`).
- Production build calls the Railway origin directly. That API must send CORS (`Access-Control-Allow-Origin` for this origin, or `*`). Do not add a backend to work around CORS.
- Railway/Nixpacks: build `npm run build`, start `npm start`. `serve -s dist` rewrites unknown paths to `index.html`. No Dockerfile.

## Commands

| Task | Command |
|------|---------|
| Dev | `npm run dev` |
| Typecheck + production bundle | `npm run build` |
| Serve `dist` | `PORT=3000 npm start` |

## Layout

```
src/main.tsx                 # React mount
src/App.tsx                  # poll hook + selection + panel
src/index.css                # Tailwind + Leaflet + marker discs + heading chevron
src/api/trains.ts            # GET /api/train/position, WGS84 parse, optional snapshot fields
src/api/journey.ts           # GET /api/trains/:id
src/hooks/useTrainPositions.ts
src/hooks/useTrainDetails.ts # fetch only when a train is selected
src/hooks/useOperatorMemory.ts
src/hooks/useStations.ts
src/hooks/useDisruptions.ts  # poll 60s
src/hooks/useUserLocation.ts # watchPosition; no map pan on first fix
src/hooks/useAppRoute.ts        # / and /tidtabell, plus /?train=
src/hooks/useFavouriteStations.ts # localStorage station favourites
src/hooks/useStationBoard.ts # departures/arrivals only while /tidtabell is open
src/components/TrainMap.tsx  # OSM + OpenRailwayMap overlay, DivIcon markers
src/components/TrainPanel.tsx
src/components/TimetablePage.tsx # /tidtabell favourite-station board
src/components/StatusOverlay.tsx # compact overlay; title is sr-only
src/components/TrackLegend.tsx   # OpenRailwayMap standard-style swatches
src/components/DisruptionPopup.tsx
src/api/stations.ts          # GET /api/stations, geometry.WGS84
src/api/announcements.ts     # GET /api/stations/:signature/departures|arrivals
src/api/disruptions.ts       # GET /api/disruptions (500-safe)
src/lib/filters.ts           # client-side number + operator matching
src/lib/filterStorage.ts     # localStorage restore for overlay filters and fold state
src/lib/route.ts             # / , /tidtabell, /?train=
src/lib/favouriteStations.ts # localStorage restore for starred stations
src/lib/stationSearch.ts     # client-side station search for the board
src/lib/stationBoard.ts      # sort, grace window, signature → name
src/lib/timetable.ts         # collapse noisy stops into one row per station
src/lib/operator.ts          # short codes, disc colors, Commons logo paths
src/lib/heading.ts            # client-side bearing from successive positions
src/lib/trainIcon.ts
src/lib/disruptionIcon.ts
src/lib/userLocationIcon.ts  # blue pulsing “you are here” dot
src/lib/disruptionStations.ts
src/lib/formatTime.ts        # Europe/Stockholm
public/logo.png              # favicon and apple-touch-icon (not shown in the overlay)
public/operators/            # Wikimedia Commons logos (letter fallback if missing)
vite.config.ts               # /api proxy (dev only)
```

## API contract to consume (do not invent fields)

Base: `https://trafikverket-api-production.up.railway.app/`  
Dev paths: `/api/...` via the Vite proxy. Prod: absolute Railway URLs (`import.meta.env.DEV` in `src/api/`).

- `GET /api/train/position` — JSON **array** of:

  ```
  {
    train: {
      operationalTrainNumber, operationalTrainDepartureDate,
      journeyPlanNumber, journeyPlanDepartureDate,
      advertisedTrainNumber
    },
    position: { wgs84 },   // typically "POINT (lon lat)" → Leaflet [lat, lon]
    status: { active },
    modifiedTime
  }
  ```

  Optional, omit-safe (top-level or under `train`): `operator`, `fromName`, `toName`. Optional top-level `speed` (number); missing is fine. Skip records with unparseable geometry. Do not fake positions on fetch failure; show Swedish error copy in the overlay. Heading is not on the DTO — derive it in `src/lib/heading.ts` from previous lat/lon across polls.

- `GET /api/trains/:id` — `:id` is `advertisedTrainNumber`. JSON:

  ```
  { id, operator, fromName, toName, canceled, stops[] }
  ```

  Stop rows are noisy (duplicate arrival/departure, empty names). Collapse in `src/lib/timetable.ts`. 404: still show the panel with number + last known position and “Ingen tidtabell hittades”. **Fetch only for the selected train.** Never N+1 this for the map.

- `GET /api/disruptions` — JSON **array** of `{ id, header?, description?, reason?, startTime?, endTime?, modifiedTime?, stations?: [{ signature, name? }], trains?: string[] }`. Empty list is `[]`. Optional `?station=` is not used in v1 (fetch the national list). HTTP 500 / network / parse errors must not crash the train map: empty disruption layer + short Swedish overlay note. Never fake disruptions.

- `GET /api/stations` — JSON array `{ locationName, locationSignature, geometry.WGS84 }`. Fetch **once** and index by `locationSignature`. Place disruption markers only at signatures with parseable POINT geometry. Do not N+1 `GET /api/stations/:sig`. The same index names stations in the timetable and powers its search.

- `GET /api/stations/:signature/departures` and `GET /api/stations/:signature/arrivals` — JSON arrays of announcements (`activityType` `Avgang` / `Ankomst`, `advertisedTimeAtLocation`, `estimatedTimeAtLocation`, `advertisedTrainIdent`, `toLocation`, `viaToLocation`, `trackAtLocation`, `canceled`, `operator`, `deviation`, …). Always send `from` and `to` (ISO-8601 bounds on `AdvertisedTimeAtLocation`); without them the payload is several MB across multiple days. Use about 15 minutes back and 3 hours ahead. `toLocation[].locationName` and `viaToLocation[].locationName` are station **signatures** — map them through the station index. `fromName` on these rows is the announcement's own station, not the journey origin. `fromLocation` is not in the current payload; show an origin only when that field is present. Fetch only for favourite stations and only while `/tidtabell` is open. Do not let a board error blank the train map. A row navigates to `/?train=<advertisedTrainIdent>` (optional `at` is the advertised time, used only to pick among trains with the same number). Wait until positions have arrived, then select and fly. If that train is missing from the snapshot, show “Tåget syns inte på kartan just nu” and do not fly. A `?train=` visit skips the one-time GPS `flyTo`. If saved filters would hide the train, still show and select it.

- Later / not v1: SSE `GET /api/positions/stream`, `GET /api/trains/:id/position`. Do not implement unless asked.

## Conventions

- Swedish UI copy. English README and this file.
- Default map: Sweden (`center ~[62.0, 15.5]`, zoom `~5`). User can pan/zoom. Do not filter to a corridor. Overlay filters (train number substring, operator chips from the current snapshot) are client-side only; empty filters show every train. Persist number query, selected operators, Spår, Störningar, and whether the overlay is folded in `localStorage` (`src/lib/filterStorage.ts`) and restore them on load. Invalid JSON falls back to defaults. Operator keys that are not in the current snapshot are ignored (not applied, not shown as active) until they appear again. The overlay arrow folds the whole card (default expanded). Folded, it is one row: the arrow and the Uppdaterad timestamp. Hide the count, errors, Spår, Störningar, legend, search, and operator chips while folded. Do not reset filter values. Do not add API query params or N+1 fetches for filtering.
- Poll positions every `POLL_MS` (3s) in `useTrainPositions`. Marker identity: `operationalTrainNumber + operationalTrainDepartureDate` (fallback `advertisedTrainNumber`). Update markers in place; do not wipe the layer each poll.
- Operator badges: colored disc + short letters (`src/lib/operator.ts`). Use snapshot `operator` when present; otherwise copy from selected-train details. Do not fetch `/api/trains/:id` for every train. Marker discs use Wikimedia Commons logos in `public/operators/` (object-fit contain, light disc); keep letter-code fallback when the operator or file is missing (SKÅJ, NJ, unknown). Do not invent or generate logos. Heading chevron rotates with CSS and sits outside the disc; keep operator letters and logos upright. Hide the arrow until a significant move (~25 m at 3s polls); hide again when displacement is tiny (~12 m, GPS jitter) or `speed === 0`.
- Railway tracks: OpenRailwayMap `standard` tiles as a Leaflet overlay on OSM (default on, overlay toggle “Spår”). Compact “Teckenförklaring” next to Spår recreates the standard-style legend in HTML/CSS (collapsed by default; hide when Spår is off). Do not paste a screenshot. Do not fetch Trafikverket geometry or add a rail-network backend.
- Disruptions: overlay toggle “Störningar” (default on). Poll `GET /api/disruptions` every 60s (trains stay at 3s). Amber warning markers at affected stations; one marker per station, popup lists events. 500-safe. Do not N+1 station lookups.
- User location: `navigator.geolocation.watchPosition` in `useUserLocation`. Blue pulsing “you are here” marker (not a train disc). On the first fix after load, `flyTo` the user once at the locate-control zoom (`USER_LOCATION_ZOOM`, station/neighborhood scale), unless that load opened `/?train=` — then the train fly wins and the GPS center does not run. Later fixes must not move the map. Permission denied / unavailable / insecure context: stay on the Sweden overview; no crash; optional overlay note “Kunde inte hämta din position”; trains still load.
- Station favourites: persist signature and name in `localStorage` (`tagkarta.favouriteStations`, `src/lib/favouriteStations.ts`). Invalid JSON falls back to an empty list. Star and unstar stations on `/tidtabell`. Do not change overlay folding or saved map filters for the board. Poll the board about every 45s, and only while that page is open.
- Routes: `/` is the map, `/tidtabell` is the favourite-station board, `/?train=<advertisedTrainIdent>` selects a train on the map. Sync with `history.pushState` in `src/lib/route.ts` (no React Router). `serve -s` already falls back to `index.html`.
- Times in the UI: `Europe/Stockholm`.
- Do not add a backend, another router, or dummy trains. The two views above are the only routes.
- Prefer small React components and hooks over new frameworks. Keep `npm run build` succeeding.
