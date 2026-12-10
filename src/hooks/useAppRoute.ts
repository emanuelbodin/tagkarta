import { useCallback, useEffect, useState } from "react";
import { currentPath, parseRoute, type AppRoute } from "../lib/route";

export function useAppRoute() {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute());

  useEffect(() => {
    const sync = () => setRoute(parseRoute());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const navigate = useCallback((path: string, mode: "push" | "replace" = "push") => {
    if (currentPath() !== path) {
      if (mode === "replace") window.history.replaceState(null, "", path);
      else window.history.pushState(null, "", path);
    }
    setRoute(parseRoute());
  }, []);

  return { route, navigate };
}
