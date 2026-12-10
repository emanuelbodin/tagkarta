import { useCallback, useEffect, useMemo, useState } from "react";
import { StatusOverlay } from "./components/StatusOverlay";
import { TimetableMapLink, TimetablePage } from "./components/TimetablePage";
import { TrainMap, type TrainFocusRequest } from "./components/TrainMap";
import { TrainPanel } from "./components/TrainPanel";
import { useAppRoute } from "./hooks/useAppRoute";
import { useDisruptions } from "./hooks/useDisruptions";
import { useFavouriteStations } from "./hooks/useFavouriteStations";
import { useOperatorMemory } from "./hooks/useOperatorMemory";
import { useStationBoard } from "./hooks/useStationBoard";
import { useStations } from "./hooks/useStations";
import { useTrainDetails } from "./hooks/useTrainDetails";
import { useTrainPositions } from "./hooks/useTrainPositions";
import { useUserLocation } from "./hooks/useUserLocation";
import type { ParsedTrain } from "./api/trains";
import {
  filterTrains,
  snapshotHasUnknownOperator,
  snapshotOperators,
} from "./lib/filters";
import {
  applicableOperators,
  loadStoredFilters,
  saveStoredFilters,
} from "./lib/filterStorage";
import { groupDisruptionsByStation } from "./lib/disruptionStations";
import { trainMapPath } from "./lib/route";
import { matchTrainOnMap } from "./lib/stationBoard";

const MISSING_TRAIN_NOTICE = "Tåget syns inte på kartan just nu";
const FILTER_BYPASS_NOTICE = "Visas även om filtret döljer det.";

export default function App() {
  const { route, navigate } = useAppRoute();
  const trainQuery = route.view === "map" ? route.train : null;
  const trainAt = route.view === "map" ? route.at : null;
  const onTimetable = route.view === "timetable";

  const { trains, updatedAt, error, loading } = useTrainPositions();
  const {
    bySignature: stationsBySignature,
    error: stationsError,
    loading: stationsLoading,
  } = useStations();
  const [selected, setSelected] = useState<ParsedTrain | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [missingTrain, setMissingTrain] = useState(false);
  const [focusRequest, setFocusRequest] = useState<TrainFocusRequest | null>(
    null,
  );
  const [userCenterDone, setUserCenterDone] = useState(false);
  const { favourites, toggleFavourite } = useFavouriteStations();
  const favouriteSignatures = useMemo(
    () => favourites.map((station) => station.signature),
    [favourites],
  );
  const {
    bySignature: stationBoard,
    loading: boardLoading,
    updatedAt: boardUpdatedAt,
  } = useStationBoard(favouriteSignatures, onTimetable);
  const [storedFilters] = useState(() => loadStoredFilters());
  const [numberQuery, setNumberQuery] = useState(storedFilters.numberQuery);
  const [selectedOperators, setSelectedOperators] = useState<Set<string>>(
    () => new Set(storedFilters.selectedOperators),
  );
  const [showTracks, setShowTracks] = useState(storedFilters.showTracks);
  const [showDisruptions, setShowDisruptions] = useState(
    storedFilters.showDisruptions,
  );
  const [overlayOpen, setOverlayOpen] = useState(storedFilters.overlayOpen);
  const { disruptions, error: disruptionsError } =
    useDisruptions(showDisruptions);
  const { coords: userLocation, error: locationError } = useUserLocation();

  const { details, loading: detailsLoading, error: detailsError, notFound } =
    useTrainDetails(selected?.advertisedTrainNumber ?? null);

  const trainsWithOperators = useOperatorMemory(
    trains,
    selected,
    details?.operator,
  );

  const operatorOptions = useMemo(
    () => snapshotOperators(trainsWithOperators),
    [trainsWithOperators],
  );
  const unknownOperatorAvailable = useMemo(
    () => snapshotHasUnknownOperator(trainsWithOperators),
    [trainsWithOperators],
  );
  const appliedOperators = useMemo(
    () =>
      applicableOperators(
        selectedOperators,
        operatorOptions,
        unknownOperatorAvailable,
      ),
    [selectedOperators, operatorOptions, unknownOperatorAvailable],
  );

  const visibleTrains = useMemo(
    () => filterTrains(trainsWithOperators, numberQuery, appliedOperators),
    [trainsWithOperators, numberQuery, appliedOperators],
  );

  useEffect(() => {
    saveStoredFilters({
      numberQuery,
      selectedOperators: [...selectedOperators],
      showTracks,
      showDisruptions,
      overlayOpen,
    });
  }, [
    numberQuery,
    selectedOperators,
    showTracks,
    showDisruptions,
    overlayOpen,
  ]);

  useEffect(() => {
    document.title = onTimetable ? "Tidtabell · tågkarta" : "tågkarta";
  }, [onTimetable]);

  useEffect(() => {
    if (trainQuery) setUserCenterDone(true);
  }, [trainQuery]);

  useEffect(() => {
    if (!trainQuery) {
      setMissingTrain(false);
      setPinnedId(null);
      return;
    }
    if (loading && updatedAt == null) return;

    const match = matchTrainOnMap(
      trainsWithOperators,
      trainQuery,
      trainAt ?? "",
    );
    if (!match) {
      setPinnedId(null);
      setSelected(null);
      setMissingTrain(true);
      return;
    }

    setMissingTrain(false);
    setPinnedId(match.id);
    setSelected(match);
    setFocusRequest((prev) =>
      prev?.id === match.id ? prev : { id: match.id, token: Date.now() },
    );
  }, [trainQuery, trainAt, loading, updatedAt, trainsWithOperators]);

  const disruptionGroups = useMemo(
    () => groupDisruptionsByStation(disruptions, stationsBySignature),
    [disruptions, stationsBySignature],
  );

  const disruptionsNote = showDisruptions
    ? disruptionsError ??
      (disruptions.length > 0 && stationsError ? stationsError : null)
    : null;

  const pinnedTrain = useMemo(() => {
    if (!pinnedId) return null;
    return trainsWithOperators.find((train) => train.id === pinnedId) ?? null;
  }, [pinnedId, trainsWithOperators]);

  const mapTrains = useMemo(() => {
    if (!pinnedTrain) return visibleTrains;
    if (visibleTrains.some((train) => train.id === pinnedTrain.id)) {
      return visibleTrains;
    }
    return [...visibleTrains, pinnedTrain];
  }, [visibleTrains, pinnedTrain]);

  const outsideFilter =
    pinnedTrain != null &&
    !visibleTrains.some((train) => train.id === pinnedTrain.id);

  const panelTrain = useMemo(() => {
    if (!selected) return null;
    return trainsWithOperators.find((train) => train.id === selected.id) ?? null;
  }, [selected, trainsWithOperators]);

  useEffect(() => {
    if (!selected) return;
    if (!trainsWithOperators.some((train) => train.id === selected.id)) {
      setSelected(null);
    }
  }, [selected, trainsWithOperators]);

  const onSelect = useCallback(
    (train: ParsedTrain) => {
      setSelected(train);
      setMissingTrain(false);
      const sameAsQuery =
        trainQuery != null &&
        (train.advertisedTrainNumber === trainQuery ||
          train.operationalTrainNumber === trainQuery);
      if (!sameAsQuery) {
        setPinnedId(null);
        if (trainQuery) navigate("/", "replace");
      }
    },
    [navigate, trainQuery],
  );

  const onDeselect = useCallback(() => {
    setSelected(null);
    setPinnedId(null);
    setMissingTrain(false);
    if (trainQuery) navigate("/", "replace");
  }, [navigate, trainQuery]);

  const onUserCentered = useCallback(() => {
    setUserCenterDone(true);
  }, []);

  const onToggleOperator = useCallback((key: string) => {
    setSelectedOperators((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const onClearFilters = useCallback(() => {
    setNumberQuery("");
    setSelectedOperators(new Set());
  }, []);

  const openTimetable = useCallback(() => {
    setSelected(null);
    setPinnedId(null);
    setMissingTrain(false);
    navigate("/tidtabell");
  }, [navigate]);

  const openMap = useCallback(() => {
    navigate("/");
  }, [navigate]);

  const openTrainOnMap = useCallback(
    (trainNumber: string, advertisedIso: string) => {
      navigate(trainMapPath(trainNumber, advertisedIso));
    },
    [navigate],
  );

  if (onTimetable) {
    return (
      <TimetablePage
        favourites={favourites}
        onToggleFavourite={toggleFavourite}
        stationsBySignature={stationsBySignature}
        stationsLoading={stationsLoading}
        stationsError={stationsError}
        board={stationBoard}
        boardLoading={boardLoading}
        boardUpdatedAt={boardUpdatedAt}
        onBack={openMap}
        onOpenTrain={openTrainOnMap}
      />
    );
  }

  const showMissing =
    trainQuery != null && missingTrain && !(loading && updatedAt == null);

  return (
    <div className="relative h-full w-full">
      <TrainMap
        trains={mapTrains}
        selectedId={panelTrain?.id ?? null}
        showTracks={showTracks}
        disruptionGroups={disruptionGroups}
        showDisruptions={showDisruptions}
        userLocation={userLocation}
        locationError={locationError}
        centerOnUser={!userCenterDone && !trainQuery}
        onUserCentered={onUserCentered}
        focusRequest={focusRequest}
        onSelect={onSelect}
        onDeselect={onDeselect}
      />
      <TimetableMapLink
        trainPanelOpen={panelTrain != null}
        onNavigate={openTimetable}
      />
      {showMissing ? (
        <p
          role="status"
          className="absolute bottom-28 left-14 right-28 z-[1000] m-0 rounded-[10px] bg-white/95 px-3 py-2 text-center text-sm text-gray-900 shadow-[0_1px_8px_rgba(17,24,39,0.18)]"
        >
          {MISSING_TRAIN_NOTICE}
        </p>
      ) : null}
      <StatusOverlay
        filteredCount={visibleTrains.length}
        totalCount={trainsWithOperators.length}
        updatedAt={updatedAt}
        error={error}
        loading={loading}
        numberQuery={numberQuery}
        onNumberQueryChange={setNumberQuery}
        operatorOptions={operatorOptions}
        unknownOperatorAvailable={unknownOperatorAvailable}
        selectedOperators={appliedOperators}
        onToggleOperator={onToggleOperator}
        onClearFilters={onClearFilters}
        showTracks={showTracks}
        onToggleTracks={() => setShowTracks((on) => !on)}
        showDisruptions={showDisruptions}
        onToggleDisruptions={() => setShowDisruptions((on) => !on)}
        disruptionsError={disruptionsNote}
        locationError={userLocation ? null : locationError}
        overlayOpen={overlayOpen}
        onToggleOverlay={() => setOverlayOpen((open) => !open)}
      />
      {panelTrain ? (
        <TrainPanel
          train={panelTrain}
          details={details}
          loading={detailsLoading}
          notFound={notFound}
          error={detailsError}
          onClose={onDeselect}
          notice={outsideFilter ? FILTER_BYPASS_NOTICE : null}
        />
      ) : null}
    </div>
  );
}
