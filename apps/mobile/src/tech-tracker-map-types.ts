import type { StyleProp, ViewStyle } from "react-native";

export type TechPersonMarker = {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  color: string;
  stale?: boolean;
};

export type TechStopMarker = {
  id: string;
  stopNumber: number;
  title: string;
  latitude: number;
  longitude: number;
  color: string;
};

export type TechTrackerMapProps = {
  people: TechPersonMarker[];
  stops?: TechStopMarker[];
  focusId?: string | null;
  style?: StyleProp<ViewStyle>;
};