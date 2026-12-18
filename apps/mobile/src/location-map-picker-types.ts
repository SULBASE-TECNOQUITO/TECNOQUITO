import type { Coords } from "./geo";

export type LocationMapPickerProps = {
  initialLatitude?: number | null;
  initialLongitude?: number | null;
  locked: boolean;
  locateNonce?: number;
  onCenterChange: (coords: Coords) => void;
};