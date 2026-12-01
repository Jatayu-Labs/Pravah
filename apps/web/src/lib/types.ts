export type RiskLevel = 'green' | 'yellow' | 'orange' | 'red';

export interface ZoneProperties {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  elevation_mean: number;
  slope_mean: number;
  slope_max: number;
  relief: number;
  drainage_density: number;
  risk_score: number;
  level: RiskLevel;
  factors: Record<string, number>;
  risk_ts: string | null;
}

export interface ZoneFeature {
  type: 'Feature';
  id: string;
  geometry: {
    type: 'Polygon';
    coordinates: number[][][];
  };
  properties: ZoneProperties;
}

export interface ZoneFeatureCollection {
  type: 'FeatureCollection';
  features: ZoneFeature[];
}

export interface WeatherHistoryPoint {
  ts: string;
  rain_1h: number;
  rain_3h: number;
  rain_6h: number;
  rain_24h: number;
  rain_72h: number;
  soil_moisture: number;
  forecast_6h: number;
  forecast_12h: number;
  forecast_24h: number;
}

export interface RiskHistoryPoint {
  ts: string;
  ml_prob: number | null;
  rule_score: number;
  risk_score: number;
  level: RiskLevel;
  factors: Record<string, number>;
}

export interface ZoneDetailResponse {
  zone: {
    id: string;
    name: string;
    region: string;
    lat: number;
    lon: number;
    elevation_mean: number;
    slope_mean: number;
    slope_max: number;
    relief: number;
    drainage_density: number;
  };
  latest_risk: RiskHistoryPoint | null;
  latest_weather: WeatherHistoryPoint | null;
  weather_history: WeatherHistoryPoint[];
  risk_history: RiskHistoryPoint[];
}

export const RISK_COLORS: Record<
  RiskLevel,
  { fill: string; stroke: string; badgeBg: string; badgeText: string; label: string }
> = {
  green: {
    fill: '#5db872',
    stroke: '#3c8c4e',
    badgeBg: 'bg-[#5db872]/15 border-[#5db872]/40',
    badgeText: 'text-[#2e6f3d]',
    label: 'Normal',
  },
  yellow: {
    fill: '#d4a017',
    stroke: '#9e750b',
    badgeBg: 'bg-[#d4a017]/15 border-[#d4a017]/40',
    badgeText: 'text-[#876206]',
    label: 'Watch',
  },
  orange: {
    fill: '#e88b43',
    stroke: '#b95d17',
    badgeBg: 'bg-[#e8a55a]/25 border-[#cc785c]/50',
    badgeText: 'text-[#9e4920]',
    label: 'Alert',
  },
  red: {
    fill: '#c64545',
    stroke: '#8f2525',
    badgeBg: 'bg-[#c64545]/15 border-[#c64545]/45',
    badgeText: 'text-[#9a2626]',
    label: 'Urgent',
  },
};
