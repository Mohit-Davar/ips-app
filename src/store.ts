// App state: config persistence, BLE scan control, 500 ms position ticker,
// anchor CRUD, config import. All state lives here; App.tsx only renders it.

import { useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DocumentPicker from 'react-native-document-picker';
import RNFS from 'react-native-fs';
import { State } from 'react-native-ble-plx';
import { BleService } from './ble';
import { PositionEngine, rssiToDistance } from './positioning';
import {
  configToJson,
  emptyConfig,
  parseConfig,
  type Anchor,
  type AppConfig,
  type DiscoveredBeacon,
  type PositionResult,
  type ReadingSnapshot,
} from './types';

const STORAGE_KEY = 'ips_config';

export interface PendingAnchor {
  beacon: DiscoveredBeacon;
  x?: number;
  y?: number;
}

export function useIps() {
  const [config, setConfig] = useState<AppConfig>(emptyConfig());
  const [scanning, setScanning] = useState(false);
  const [position, setPosition] = useState<PositionResult | null>(null);
  const [readings, setReadings] = useState<Map<string, ReadingSnapshot>>(new Map());
  const [discovered, setDiscovered] = useState<DiscoveredBeacon[]>([]);
  const [pending, setPending] = useState<PendingAnchor | null>(null);
  const [editing, setEditing] = useState<Anchor | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [bluetoothOn, setBluetoothOn] = useState(true);
  const [scanStats, setScanStats] = useState({ raw: 0, withMfg: 0, ibeacon: 0, lastError: '', sampleNonBeacon: '' });

  const configRef = useRef(config);
  configRef.current = config;
  const scanningRef = useRef(scanning);
  scanningRef.current = scanning;
  const bleRef = useRef<BleService | null>(null);
  const engineRef = useRef(new PositionEngine(5, 20, 20));
  const insideRef = useRef(new Set<string>()); // anchors whose alert radius we're in

  // Load persisted config once; destroy BLE on unmount.
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) setConfig(parseConfig(raw));
      } catch {}
    })();
    return () => {
      bleRef.current?.destroy();
      bleRef.current = null;
    };
  }, []);

  // Keep BLE service + engine in sync with the config.
  useEffect(() => {
    if (!bleRef.current) bleRef.current = new BleService(config);
    else bleRef.current.updateConfig(config);
    engineRef.current.updateSettings(
      config.positionSmoothingWindow,
      config.floorPlan?.widthM ?? 20,
      config.floorPlan?.heightM ?? 20,
    );
    engineRef.current.reset();
    setPosition(null);
  }, [config]);

  // 500 ms ticker: flush scan snapshots + recompute position while scanning.
  useEffect(() => {
    const t = setInterval(() => {
      const ble = bleRef.current;
      if (!ble) return;
      setReadings(new Map(ble.snapshot()));
      setDiscovered(ble.getDiscovered());
      setScanStats({ ...ble.stats });
      if (ble.stats.lastError && scanningRef.current && !ble.isScanning()) setScanning(false);
      if (!scanningRef.current) return;
      const cfg = configRef.current;
      if (cfg.anchors.length < 3) {
        setPosition(null);
        return;
      }
      const snap = ble.snapshot();
      const fresh: Array<[number, number, number]> = [];
      for (const anchor of cfg.anchors) {
        const r = snap.get(anchor.id);
        if (!r || r.stale || r.rssi === null) continue;
        fresh.push([anchor.x, anchor.y, rssiToDistance(r.rssi, anchor.txPower, anchor.pathLossN)]);
      }
      const pos = engineRef.current.compute(fresh, cfg.anchors.length);
      setPosition(pos);
      if (!pos) return;
      // Proximity alerts: fire once on entering an anchor's radius.
      for (const a of cfg.anchors) {
        const inside = Math.hypot(pos.x - a.x, pos.y - a.y) <= a.thresholdM;
        if (inside && !insideRef.current.has(a.id)) {
          insideRef.current.add(a.id);
          Vibration.vibrate(300);
          setMessage(a.customMessage || `You are near ${a.id}.`);
        } else if (!inside && Math.hypot(pos.x - a.x, pos.y - a.y) > a.thresholdM + 0.5) {
          insideRef.current.delete(a.id); // 0.5 m hysteresis against flicker
        }
      }
    }, 500);
    return () => clearInterval(t);
  }, []);

  const persist = async (cfg: AppConfig) => {
    setConfig(cfg);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, configToJson(cfg));
    } catch {}
  };

  const ensurePermissions = async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return true;
    const perms =
      Platform.Version >= 31
        ? [
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          ]
        : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
    const result = await PermissionsAndroid.requestMultiple(perms);
    return perms.every(p => result[p] === PermissionsAndroid.RESULTS.GRANTED);
  };

  const startScan = async (): Promise<void> => {
    const ok = await ensurePermissions();
    if (!ok) {
      setMessage('Bluetooth + Location permissions are needed to scan.');
      return;
    }
    const ble = bleRef.current ?? new BleService(configRef.current);
    bleRef.current = ble;
    const state = await ble.bluetoothState();
    setBluetoothOn(state === State.PoweredOn);
    if (state !== State.PoweredOn) {
      setMessage('Bluetooth is OFF — turn it on, then tap Start scan again.');
      return;
    }
    ble.stats = { raw: 0, withMfg: 0, ibeacon: 0, lastError: '', sampleNonBeacon: '' };
    ble.startScan();
    setScanning(true);
  };

  const stopScan = (): void => {
    bleRef.current?.stopScan();
    setScanning(false);
  };

  const beginAddAnchor = (beacon: DiscoveredBeacon): void => {
    setPending({ beacon });
  };

  const setPendingPosition = (x: number, y: number): void => {
    setPending(p => (p ? { ...p, x, y } : p));
  };

  const cancelPending = (): void => setPending(null);

  const confirmAddAnchor = (
    x: number,
    y: number,
    txPower: number,
    pathLossN: number,
    thresholdM: number,
    customMessage: string,
  ): void => {
    const p = pending;
    if (!p) return;
    const cfg = configRef.current;
    const nextNum =
      (cfg.anchors.map(a => parseInt(a.id.replace(/^a/, ''), 10)).filter(n => Number.isFinite(n)).reduce((m, n) => Math.max(m, n), 0) || 0) + 1;
    const anchor: Anchor = {
      id: `a${nextNum}`,
      uuid: p.beacon.uuid,
      major: p.beacon.major,
      mac: null, // match by UUID + major, same as the ESP32 firmware / PC config
      x,
      y,
      txPower,
      pathLossN,
      thresholdM,
      customMessage,
    };
    persist({ ...cfg, anchors: [...cfg.anchors, anchor] });
    setPending(null);
    setMessage(`Anchor ${anchor.id} added — ${cfg.anchors.length + 1} anchors total.`);
  };

  const beginEditAnchor = (anchor: Anchor): void => setEditing(anchor);
  const cancelEditAnchor = (): void => setEditing(null);

  const confirmEditAnchor = (updated: Anchor): void => {
    const cfg = configRef.current;
    persist({ ...cfg, anchors: cfg.anchors.map(a => (a.id === updated.id ? updated : a)) });
    setEditing(null);
  };

  const deleteAnchor = (id: string): void => {
    const cfg = configRef.current;
    persist({ ...cfg, anchors: cfg.anchors.filter(a => a.id !== id) });
    setEditing(null);
    setMessage(`Anchor ${id} deleted.`);
  };

  const importConfig = async (): Promise<void> => {
    try {
      const res = await DocumentPicker.pickSingle({ type: [DocumentPicker.types.json] });
      const text = await RNFS.readFile(res.uri, 'utf8');
      const imported = parseConfig(text);
      await persist(imported);
      setMessage(
        `Config imported: ${imported.anchors.length} anchors` +
          (imported.floorPlan
            ? `, floor plan ${imported.floorPlan.widthM} x ${imported.floorPlan.heightM} m`
            : ', no floor plan'),
      );
    } catch (e: any) {
      if (DocumentPicker.isCancel(e)) return;
      setMessage(`Import failed: ${e?.message ?? 'bad file'}`);
    }
  };

  const resetConfig = async (): Promise<void> => {
    await persist(emptyConfig());
    setMessage('Config cleared — scan to discover beacons and add them again.');
  };

  return {
    config,
    scanning,
    position,
    readings,
    discovered,
    pending,
    editing,
    message,
    bluetoothOn,
    scanStats,
    setMessage,
    startScan,
    stopScan,
    beginAddAnchor,
    setPendingPosition,
    cancelPending,
    confirmAddAnchor,
    beginEditAnchor,
    cancelEditAnchor,
    confirmEditAnchor,
    deleteAnchor,
    importConfig,
    resetConfig,
  };
}

export type IpsApi = ReturnType<typeof useIps>;
