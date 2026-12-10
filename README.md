# tågkarta

Live map of trains in Sweden. Positions are fetched as JSON from the wrapper API — the client does not call Trafikverket directly.

Click a train to open a side panel with operator, route, and timetable (`GET /api/trains/:id` for the selected advertised train number only). Filter the map by train number or operator in the overlay (client-side on polled positions; empty filters show every train). The number query, selected operators, the Spår and Störningar toggles, and whether the overlay is folded are remembered in the browser and restored on the next visit; a bad stored value is ignored, and operator names missing from the current snapshot are not applied. Fold the overlay with the arrow so only that arrow and the update time stay on the map; active filters still apply while it is folded. Railway tracks are an OpenRailwayMap tile overlay on OSM (toggle **Spår** in the overlay). A compact **Teckenförklaring** next to that toggle recreates the OpenRailwayMap standard-style track legend in HTML/CSS (hidden when Spår is off). Current railway disruptions come from `GET /api/disruptions` (toggle **Störningar**, default on); HTTP 500 is treated as an empty layer with a short overlay note, never fake events. Markers sit on affected stations using `GET /api/stations` once — no per-disruption station fetches. **Tidtabell** is its own page at `/tidtabell` (the map stays at `/`). The button on the map and **Karta** on the timetable page move between them without a reload. Favourites are stored in the browser the same way as the map filters, under their own key. The page searches the station list already loaded for the map — star a station to add it, star it again to remove it. While that page is open it polls `GET /api/stations/:signature/departures` and `GET /api/stations/:signature/arrivals` about every 45 seconds, only for those favourites, with `from`/`to` set to a short window (about 15 minutes back and 3 hours ahead) so the response stays small. `toLocation` and `viaToLocation` values are station signatures and are shown with names from `GET /api/stations`. The live announcements do not include an origin (`fromLocation`); an arrival shows "Från …" only when that field is present. Passed trains drop off after a few minutes. A row opens `/?train=<number>` and, once positions have arrived, selects that train, flies to it, and opens the side panel. The one-time GPS center is skipped for that visit. If a saved filter would hide the train, it is still shown and the panel says so. If it has no live position, the map stays up with “Tåget syns inte på kartan just nu”. HTTP and network errors stay on that station and do not affect the train map.

The browser can also show your own position (blue pulsing marker) via geolocation. The first fix after load flies the map to that point once, at the same zoom as **Centrera på min position**; later GPS updates do not move the map. Permission denied or an insecure context keeps the Sweden overview.

Markers are larger discs with a padded hit target so they are easier to click at Sweden-wide zoom. Known operators (SJ, SL/SLL, VY, Arriva, Mälartåg/TDEV, MTRX, Arlanda Express, Snälltåget) use logos from Wikimedia Commons in `public/operators/`; letter codes remain the fallback when the operator or file is missing. Those marks belong to the operators. Positions poll every 3 seconds. Heading arrows are derived client-side from successive positions (the bulk DTO has no bearing); optional top-level `speed` is parsed if present, and `speed === 0` hides the arrow. `GET /api/train/position` may include optional `operator`, `fromName`, and `toName` (omitted when unknown). The client parses them as optional — missing fields are fine today, and operator badges / route text light up when the API starts sending them. Selecting a train also copies operator from the details response onto that marker. The app does not fetch details for every train.

## Setup

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173). In development, `/api` is proxied to the API so local CORS is not required.

## Build

```bash
npm run build
```

The production build calls the Railway origin directly.

## Railway

- Build command: `npm run build`
- Start command: `npm start` (`serve -s dist` on `0.0.0.0:$PORT`)

Production browsers call the wrapper API from this origin, so that API must send CORS headers. The Vite `/api` proxy is only used during `npm run dev`.

## API

- Base URL: https://trafikverket-api-production.up.railway.app/
- Positions: `GET /api/train/position`
- Timetable (on click): `GET /api/trains/:id` where `:id` is the advertised train number
- Station board: `GET /api/stations/:signature/departures` and `GET /api/stations/:signature/arrivals` (`from` and `to` query params bound `AdvertisedTimeAtLocation`)
