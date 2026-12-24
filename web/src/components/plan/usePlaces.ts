"use client";

import { useEffect, useState } from "react";
import { PRESET_GEO_LOCATIONS, type GeoLocationItem } from "@/lib/setup/geoLocations";

/** Places to choose from: the built-in ones, then the user's list once it's loaded. */
export function usePlaces(): GeoLocationItem[] {
  const [places, setPlaces] = useState<GeoLocationItem[]>(PRESET_GEO_LOCATIONS);
  useEffect(() => {
    let alive = true;
    fetch("/api/setup/locations")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (alive && Array.isArray(data?.locations) && data.locations.length > 0) setPlaces(data.locations);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return places;
}
