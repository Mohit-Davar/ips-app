// Data model for the IPS app. Mirrors the PC project's config.json format
// (config_manager.py / config.json) so a config exported from the PC
// dashboard can be imported here unchanged.
//
// NOTHING is hardcoded: the app starts with an empty config. Anchors appear
// from live BLE discovery, and the floor plan comes from an imported
// config.json (or stays empty until one is imported).

export interface Anchor {
  id: string;
  uuid: string | null; // null -> use config.beaconUuid
  major: number;
  mac: string | null;
  x: number;
  y: number;
  txPower: number; // calibrated 1 m RSSI in dBm
  pathLossN: number; // path-loss exponent (2.0 free space, 2.5-4 indoors)
  thresholdM: number; // alert radius around the live position
  customMessage?: string;
}

export interface Room {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Wall {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface FloorPlan {
  widthM: number;
  heightM: number;
  rooms: Room[];
  walls: Wall[];
}

export interface AppConfig {
  beaconUuid: string; // default UUID accepted for anchors
  defaultTxPower: number;
  defaultPathLossN: number;
  anchors: Anchor[];
  floorPlan: FloorPlan | null;
  smoothingWindow: number; // RSSI median window
  staleThresholdS: number;
  emaAlpha: number;
  positionSmoothingWindow: number;
}

export interface PositionResult {
  x: number;
  y: number;
  confidence: number;
  residualM: number;
}

export interface DiscoveredBeacon {
  uuid: string;
  major: number;
  minor: number;
  txPower: number;
  rssi: number;
  name: string;
  address: string;
  firstSeen: number;
  lastSeen: number;
  samples: number;
}

export interface ReadingSnapshot {
  anchorId: string;
  major: number;
  rssi: number | null; // EMA-smoothed RSSI, null when no samples
  lastTxPower: number | null;
  lastSeen: number; // epoch millis, 0 when never seen
  stale: boolean;
}

export function emptyConfig(): AppConfig {
  return {
    beaconUuid: '',
    defaultTxPower: -59,
    defaultPathLossN: 2.5,
    anchors: [],
    floorPlan: null,
    smoothingWindow: 10,
    staleThresholdS: 5.0,
    emaAlpha: 0.4,
    positionSmoothingWindow: 5,
  };
}

function num(v: any, fallback: number): number {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

function str(v: any, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

/** Tolerant parse: missing fields fall back to defaults, never throws. */
export function parseConfig(text: string): AppConfig {
  const root: any = JSON.parse(text);
  const cfg = emptyConfig();
  cfg.beaconUuid = str(root.beacon_uuid, '');
  cfg.defaultTxPower = num(root.default_tx_power, -59);
  cfg.defaultPathLossN = num(root.default_path_loss_n, 2.5);
  cfg.smoothingWindow = Math.max(1, Math.floor(num(root.rssi_smoothing_window, 10)));
  cfg.staleThresholdS = num(root.stale_threshold_seconds, 5.0);
  cfg.emaAlpha = num(root.rssi_ema_alpha, 0.4);
  cfg.positionSmoothingWindow = Math.max(1, Math.floor(num(root.position_smoothing_window, 5)));

  if (Array.isArray(root.anchors)) {
    cfg.anchors = root.anchors.map((o: any, i: number) => ({
      id: str(o.id, `a${i + 1}`),
      uuid: str(o.uuid, '') || null,
      major: Math.floor(num(o.major, 0)),
      mac: str(o.mac, '') || null,
      x: num(o.x, 0),
      y: num(o.y, 0),
      txPower: Math.floor(num(o.tx_power, -59)),
      pathLossN: num(o.path_loss_n, 2.5),
      thresholdM: num(o.threshold_m, 3.0),
      customMessage: str(o.custom_message, ''),
    }));
  }

  const fp = root.floorplan;
  if (fp && typeof fp === 'object') {
    cfg.floorPlan = {
      widthM: num(fp.width_m, 20),
      heightM: num(fp.height_m, 20),
      rooms: Array.isArray(fp.rooms)
        ? fp.rooms.map((o: any, i: number) => ({
            id: str(o.id, `r${i}`),
            name: str(o.name, ''),
            x: num(o.x, 0),
            y: num(o.y, 0),
            w: num(o.w, 0),
            h: num(o.h, 0),
          }))
        : [],
      walls: Array.isArray(fp.walls)
        ? fp.walls.map((o: any, i: number) => ({
            id: str(o.id, `w${i}`),
            x1: num(o.x1, 0),
            y1: num(o.y1, 0),
            x2: num(o.x2, 0),
            y2: num(o.y2, 0),
          }))
        : [],
    };
  }
  return cfg;
}

export function configToJson(cfg: AppConfig): string {
  return JSON.stringify(
    {
      beacon_uuid: cfg.beaconUuid,
      default_tx_power: cfg.defaultTxPower,
      default_path_loss_n: cfg.defaultPathLossN,
      rssi_smoothing_window: cfg.smoothingWindow,
      stale_threshold_seconds: cfg.staleThresholdS,
      rssi_ema_alpha: cfg.emaAlpha,
      position_smoothing_window: cfg.positionSmoothingWindow,
      anchors: cfg.anchors.map(a => ({
        id: a.id,
        uuid: a.uuid,
        major: a.major,
        mac: a.mac,
        x: a.x,
        y: a.y,
        tx_power: a.txPower,
        path_loss_n: a.pathLossN,
        threshold_m: a.thresholdM,
        custom_message: a.customMessage ?? '',
      })),
      floorplan: cfg.floorPlan
        ? {
            width_m: cfg.floorPlan.widthM,
            height_m: cfg.floorPlan.heightM,
            rooms: cfg.floorPlan.rooms,
            walls: cfg.floorPlan.walls,
          }
        : null,
    },
    null,
    2,
  );
}
