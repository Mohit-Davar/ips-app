// Port of ble_scanner.py (PC project): BLE iBeacon scanner with RSSI
// smoothing (median over a rolling window + EMA) and per-anchor staleness.
//
// Matching rules (same as the PC code):
//  - Advertisement must carry Apple manufacturer data (company id 0x004C)
//    starting with the iBeacon prefix 0x02 0x15.
//  - The Arduino-ESP32 BLEBeacon library transmits the UUID little-endian,
//    so both byte orders are accepted.
//  - An anchor matches by MAC when its mac is set, otherwise by (uuid, major).
//  - Every iBeacon seen is also recorded in the discovery table, so a beacon
//    that is ON shows up in the app even before it is configured as an anchor.
//
// react-native-ble-plx exposes manufacturerData as a base64 string. Its
// layout differs by platform/version: sometimes it starts with the 2-byte
// company id (0x4C 0x00) and sometimes with the iBeacon prefix directly,
// so the parser accepts both.

import { BleManager, Device, ScanMode, State } from 'react-native-ble-plx';
import { decodeBase64 } from './b64';
import type { AppConfig, DiscoveredBeacon, ReadingSnapshot } from './types';

const IBEACON_PAYLOAD_LEN = 23; // 2 prefix + 16 uuid + 2 major + 2 minor + 1 tx

class AnchorReading {
  samples: number[] = [];
  ema: number | null = null;
  lastSeen = 0;
  lastTxPower: number | null = null;

  constructor(public major: number, private window: number) {}

  addSample(rssi: number, txPower: number, emaAlpha: number): void {
    this.samples.push(rssi);
    while (this.samples.length > this.window) this.samples.shift();
    this.lastSeen = Date.now();
    this.lastTxPower = txPower;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    if (emaAlpha >= 0.999) this.ema = median;
    else if (this.ema === null) this.ema = median;
    else this.ema = emaAlpha * median + (1 - emaAlpha) * this.ema;
  }

  smoothedRssi(): number | null {
    return this.ema;
  }
}

function formatUuid(b: number[]): string {
  const hex = (from: number, to: number) =>
    b
      .slice(from, to)
      .map(v => v.toString(16).padStart(2, '0'))
      .join('');
  return `${hex(0, 4)}-${hex(4, 6)}-${hex(6, 8)}-${hex(8, 10)}-${hex(10, 16)}`.toUpperCase();
}

interface ParsedBeacon {
  uuidBe: string;
  uuidLe: string;
  major: number;
  minor: number;
  txPower: number;
}

function parseIBeacon(payload: number[]): ParsedBeacon | null {
  let off = -1;
  if (
    payload[0] === 0x4c &&
    payload[1] === 0x00 &&
    payload[2] === 0x02 &&
    payload[3] === 0x15
  ) {
    off = 4; // company id + iBeacon prefix
  } else if (
    // ESP32 BLEBeacon.setManufacturerId(0x004C) swaps bytes -> 00 4C on air
    payload[0] === 0x00 &&
    payload[1] === 0x4c &&
    payload[2] === 0x02 &&
    payload[3] === 0x15
  ) {
    off = 4;
  } else if (payload[0] === 0x02 && payload[1] === 0x15) {
    off = 2; // iBeacon prefix directly
  } else {
    return null;
  }
  if (payload.length < off + IBEACON_PAYLOAD_LEN - 2) return null;
  const uuidBytes = payload.slice(off, off + 16);
  const major = ((payload[off + 16] << 8) | payload[off + 17]) >>> 0;
  const minor = ((payload[off + 18] << 8) | payload[off + 19]) >>> 0;
  const txUnsigned = payload[off + 20];
  const txPower = txUnsigned > 127 ? txUnsigned - 256 : txUnsigned;
  return {
    uuidBe: formatUuid(uuidBytes),
    uuidLe: formatUuid([...uuidBytes].reverse()),
    major,
    minor,
    txPower,
  };
}

export class BleService {
  private manager = new BleManager();
  private config: AppConfig;
  private readings = new Map<string, AnchorReading>();
  private discovered = new Map<string, DiscoveredBeacon>();
  private scanning = false;
  stats = { raw: 0, withMfg: 0, ibeacon: 0, lastError: '', sampleNonBeacon: '' };

  constructor(config: AppConfig) {
    this.config = config;
  }

  updateConfig(cfg: AppConfig): void {
    this.config = cfg;
    const valid = new Set(cfg.anchors.map(a => a.id));
    for (const id of [...this.readings.keys()]) {
      if (!valid.has(id)) this.readings.delete(id);
    }
  }

  async bluetoothState(): Promise<State> {
    return this.manager.state();
  }

  isScanning(): boolean {
    return this.scanning;
  }

  startScan(): void {
    if (this.scanning) return;
    this.scanning = true;
    this.manager.startDeviceScan(
      null,
      { allowDuplicates: true, scanMode: ScanMode.LowLatency },
      (error, device) => {
        if (error) {
          this.stats.lastError = `${error.errorCode}: ${error.message}`;
          this.scanning = false;
          return;
        }
        if (!device) return;
        this.handle(device);
      },
    );
  }

  stopScan(): void {
    this.scanning = false;
    this.manager.stopDeviceScan();
  }

  destroy(): void {
    try {
      this.manager.stopDeviceScan();
    } catch {}
    this.manager.destroy();
  }

  private handle(device: Device): void {
    this.stats.raw++;
    if (!device.manufacturerData) return;
    this.stats.withMfg++;
    const payload = decodeBase64(device.manufacturerData);
    const parsed = parseIBeacon(payload);
    if (!parsed) {
      const nm = device.name ?? device.localName ?? '';
      if (nm.startsWith('IPS') || !this.stats.sampleNonBeacon) {
        this.stats.sampleNonBeacon = `${nm || device.id}: ${payload.slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join(' ')}`;
      }
      return;
    }
    this.stats.ibeacon++;
    const { uuidBe, uuidLe, major, minor, txPower } = parsed;
    const rssi = device.rssi ?? 0;
    const address = device.id ?? '';
    const name = device.name ?? device.localName ?? '';

    const cfg = this.config;
    let uuidStr = uuidBe;
    const configuredUuids = new Set<string>([cfg.beaconUuid.toUpperCase()]);
    for (const spec of cfg.anchors) {
      configuredUuids.add((spec.uuid ?? cfg.beaconUuid).toUpperCase());
    }
    for (const candidate of [uuidBe, uuidLe]) {
      if (configuredUuids.has(candidate)) {
        uuidStr = candidate;
        break;
      }
    }

    const now = Date.now();
    const key = `${uuidStr}|${major}|${address}`;
    const prev = this.discovered.get(key);
    this.discovered.set(key, {
      uuid: uuidStr,
      major,
      minor,
      txPower,
      rssi,
      name,
      address,
      firstSeen: prev?.firstSeen ?? now,
      lastSeen: now,
      samples: (prev?.samples ?? 0) + 1,
    });

    const macUpper = address.toUpperCase();
    for (const spec of cfg.anchors) {
      const specUuid = (spec.uuid ?? cfg.beaconUuid).toUpperCase();
      const specMac = (spec.mac ?? '').toUpperCase();
      const uuidMatches = uuidBe === specUuid || uuidLe === specUuid;
      if (specMac) {
        if (macUpper !== specMac || !uuidMatches) continue;
      } else {
        if (!uuidMatches || major !== spec.major) continue;
      }
      let reading = this.readings.get(spec.id);
      if (!reading) {
        reading = new AnchorReading(spec.major, cfg.smoothingWindow);
        this.readings.set(spec.id, reading);
      }
      reading.addSample(rssi, txPower, cfg.emaAlpha);
    }
  }

  snapshot(): Map<string, ReadingSnapshot> {
    const now = Date.now();
    const out = new Map<string, ReadingSnapshot>();
    for (const [id, r] of this.readings) {
      out.set(id, {
        anchorId: id,
        major: r.major,
        rssi: r.smoothedRssi(),
        lastTxPower: r.lastTxPower,
        lastSeen: r.lastSeen,
        stale: r.lastSeen === 0 || now - r.lastSeen > this.config.staleThresholdS * 1000,
      });
    }
    return out;
  }

  getDiscovered(): DiscoveredBeacon[] {
    return [...this.discovered.values()].sort((a, b) => a.lastSeen - b.lastSeen);
  }
}
