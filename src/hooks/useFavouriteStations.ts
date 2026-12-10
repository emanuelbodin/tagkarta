import { useCallback, useEffect, useRef, useState } from "react";
import {
  favouriteLimit,
  loadFavouriteStations,
  saveFavouriteStations,
  type FavouriteStation,
} from "../lib/favouriteStations";

export type FavouriteToggleResult = "added" | "removed" | "limit";

export function useFavouriteStations() {
  const [favourites, setFavourites] = useState<FavouriteStation[]>(() =>
    loadFavouriteStations(),
  );
  const favouritesRef = useRef(favourites);
  favouritesRef.current = favourites;

  useEffect(() => {
    saveFavouriteStations(favourites);
  }, [favourites]);

  const toggleFavourite = useCallback(
    (station: FavouriteStation): FavouriteToggleResult => {
      const signature = station.signature.trim();
      const name = station.name.trim() || signature;
      if (!signature) return "limit";

      const prev = favouritesRef.current;
      if (prev.some((item) => item.signature === signature)) {
        const next = prev.filter((item) => item.signature !== signature);
        favouritesRef.current = next;
        setFavourites(next);
        return "removed";
      }
      if (prev.length >= favouriteLimit()) return "limit";

      const next = [{ signature, name }, ...prev];
      favouritesRef.current = next;
      setFavourites(next);
      return "added";
    },
    [],
  );

  return { favourites, toggleFavourite };
}
