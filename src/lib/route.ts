export type AppRoute =
  | { view: "map"; train: string | null; at: string | null }
  | { view: "timetable" };

function clean(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function parseRoute(loc: Location = window.location): AppRoute {
  const path = loc.pathname.replace(/\/+$/, "") || "/";
  if (path === "/tidtabell") return { view: "timetable" };
  const params = new URLSearchParams(loc.search);
  return {
    view: "map",
    train: clean(params.get("train")),
    at: clean(params.get("at")),
  };
}

export function currentPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

/** Map URL that selects a train once positions are available. */
export function trainMapPath(trainNumber: string, advertisedIso?: string): string {
  const params = new URLSearchParams();
  params.set("train", trainNumber.trim());
  if (advertisedIso?.trim()) params.set("at", advertisedIso.trim());
  return `/?${params.toString()}`;
}
