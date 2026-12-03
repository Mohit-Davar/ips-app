// IPS Indoor Positioning — React Native app.
// The phone's own Bluetooth scans the ESP32 iBeacon anchors, the phone
// computes the position, and the map shows it live. No PC needed on site.

import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useIps } from './src/store';
import { rssiToDistance } from './src/positioning';
import Map2D from './src/components/Map2D';
import Map3D from './src/components/Map3D';
import AnchorDialog from './src/components/AnchorDialog';

const CYAN = '#22D3EE';
const BG = '#0B1220';
const PANEL = '#131E33';
const MUTED = '#94A3B8';
const DANGER = '#EF4444';

export default function App() {
  const ips = useIps();
  const { config, scanning, position, readings, discovered, pending, editing, message } = ips;
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [tab, setTab] = useState<'map' | 'anchors' | 'scan'>('map');

  const liveAnchors = config.anchors.filter(a => {
    const s = readings.get(a.id);
    return s && !s.stale && s.rssi !== null;
  }).length;

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>IPS · Indoor Positioning</Text>
        <View style={styles.headerActions}>
          <Pressable onPress={ips.importConfig}>
            <Text style={styles.linkBtn}>Import</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              Alert.alert('Clear everything?', 'Deletes all anchors and the floor plan from this phone. Discovered beacons reappear on the next scan.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Clear', style: 'destructive', onPress: ips.resetConfig },
              ])
            }>
            <Text style={[styles.linkBtn, { color: DANGER }]}>Reset</Text>
          </Pressable>
        </View>
      </View>

        {/* Scan control — always visible */}
      <View style={styles.scanBar}>
        <View style={styles.row}>
          <Pressable
            style={[styles.btn, scanning ? styles.btnDanger : styles.btnPrimary]}
            onPress={() => (scanning ? ips.stopScan() : ips.startScan())}>
            <Text style={[styles.btnText, !scanning && styles.btnTextDark]}>
              {scanning ? 'Stop scan' : 'Start scan'}
            </Text>
          </Pressable>
          <Text style={styles.statusText}>
            {scanning
              ? `Scanning… ${discovered.length} beacon(s) seen`
              : discovered.length === 0
                ? 'Not scanning'
                : `Stopped — ${discovered.length} beacon(s) seen`}
          </Text>
        </View>
      </View>

      <ScrollView style={styles.body} contentContainerStyle={styles.bodyInner}>
        {message ? (
          <Pressable style={styles.msg} onPress={() => ips.setMessage(null)}>
            <Text style={styles.msgText}>{message}</Text>
            <Text style={styles.msgClose}>✕</Text>
          </Pressable>
        ) : null}

        {(scanning || ips.scanStats.raw > 0 || ips.scanStats.lastError) ? (
          <View style={styles.hintBox}>
            <Text style={styles.hintText}>
              BLE debug: {ips.scanStats.raw} devices seen · {ips.scanStats.withMfg} with manufacturer data · {ips.scanStats.ibeacon} iBeacon packets
              {ips.scanStats.lastError ? `\nSCAN ERROR: ${ips.scanStats.lastError}` : ''}
              {ips.scanStats.raw === 0 && scanning ? '\n0 devices: Location is OFF or permission denied.' : ''}
              {ips.scanStats.sampleNonBeacon ? `\nNon-iBeacon sample: ${ips.scanStats.sampleNonBeacon}` : ''}
            </Text>
          </View>
        ) : null}
        {!ips.bluetoothOn ? (
          <View style={styles.warn}>
            <Text style={styles.warnText}>Bluetooth is OFF — the phone cannot see any beacon. Turn it on, then tap Start scan.</Text>
          </View>
        ) : null}
        {!scanning ? (
        <View style={styles.hintBox}>
          <Text style={styles.hintText}>
            Location must be ON for Android to return BLE scan results. The app only scans while it is open.
          </Text>
        </View>
        ) : null}

        {tab === 'map' ? (
        <>
        {/* Live position */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Live position</Text>
          {position ? (
            <>
              <Text style={styles.positionText}>
                x = {position.x.toFixed(2)} m   y = {position.y.toFixed(2)} m
              </Text>
              <Text style={styles.muted}>
                Confidence {(position.confidence * 100).toFixed(0)}% · residual {position.residualM.toFixed(2)} m ·{' '}
                {liveAnchors} live anchor(s)
              </Text>
            </>
          ) : (
            <Text style={styles.muted}>
              {config.anchors.length < 3
                ? 'Need at least 3 anchors. Turn on a beacon, start the scan, and add it when it appears below.'
                : !scanning
                  ? 'Start the scan to get a live position.'
                  : 'Waiting for 3 live anchors…'}
            </Text>
          )}
        </View>

        {/* Placing banner */}
        {pending ? (
          <View style={[styles.card, styles.placingCard]}>
            <Text style={[styles.cardTitle, { color: CYAN }]}>Placing anchor — major {pending.beacon.major}</Text>
            <Text style={styles.muted}>Tap the map where this beacon is mounted, then confirm the position.</Text>
            <View style={[styles.row, { marginTop: 10 }]}>
              <Pressable style={[styles.btn, styles.btnGhost]} onPress={() => setShowAddDialog(true)}>
                <Text style={styles.btnText}>Enter position…</Text>
              </Pressable>
              <Pressable onPress={ips.cancelPending}>
                <Text style={[styles.linkBtn, { color: DANGER }]}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Map */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Map</Text>
            <View style={styles.toggle}>
              <Pressable
                style={[styles.toggleBtn, view === '2d' && styles.toggleBtnActive]}
                onPress={() => setView('2d')}>
                <Text style={[styles.toggleText, view === '2d' && styles.toggleTextActive]}>2D</Text>
              </Pressable>
              <Pressable
                style={[styles.toggleBtn, view === '3d' && styles.toggleBtnActive]}
                onPress={() => setView('3d')}>
                <Text style={[styles.toggleText, view === '3d' && styles.toggleTextActive]}>3D</Text>
              </Pressable>
            </View>
          </View>
          {view === '2d' ? (
            <Map2D
              config={config}
              readings={readings}
              position={position}
              onTap={(x, y) => {
                if (pending) {
                  ips.setPendingPosition(x, y);
                  setShowAddDialog(true);
                }
              }}
            />
          ) : (
            <Map3D config={config} readings={readings} position={position} />
          )}
          <Text style={[styles.muted, { marginTop: 8, fontSize: 12 }]}>
            {config.floorPlan
              ? `Floor plan ${config.floorPlan.widthM} × ${config.floorPlan.heightM} m · ${view === '2d' ? 'tap to place while adding an anchor' : 'drag to orbit'}`
              : 'No floor plan imported — grid is 20 × 20 m. Import the PC config.json to load rooms and walls.'}
          </Text>
        </View>

        </>
        ) : null}
        {tab === 'anchors' ? (
        <>
        {/* Anchors */}
        <Text style={styles.sectionTitle}>Anchors ({config.anchors.length})</Text>
        {config.anchors.length === 0 ? (
          <Text style={styles.muted}>
            No anchors yet. Start the scan — every beacon that is ON will appear under “Discovered” below. Tap “Add” on
            one to place it on the map.
          </Text>
        ) : null}
        {config.anchors.map(anchor => {
          const state = readings.get(anchor.id);
          const stale = state?.stale ?? true;
          const dist =
            state?.rssi != null ? rssiToDistance(state.rssi, anchor.txPower, anchor.pathLossN) : null;
          return (
            <View key={anchor.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>
                    {anchor.id} · major {anchor.major}
                  </Text>
                  <Text style={styles.muted}>
                    {anchor.x.toFixed(1)}, {anchor.y.toFixed(1)} m · tx {anchor.txPower} dBm · n={anchor.pathLossN}
                  </Text>
                  <Text style={{ color: stale ? DANGER : CYAN, fontSize: 12 }}>
                    {state?.rssi == null
                      ? 'not seen yet'
                      : stale
                        ? `STALE — last seen ${Math.round((Date.now() - state.lastSeen) / 1000)}s ago`
                        : `RSSI ${state.rssi.toFixed(0)} dBm · ~${(dist ?? 0).toFixed(1)} m`}
                  </Text>
                </View>
                <Pressable onPress={() => ips.beginEditAnchor(anchor)}>
                  <Text style={styles.linkBtn}>Edit</Text>
                </Pressable>
              </View>
            </View>
          );
        })}

        </>
        ) : null}
        {tab === 'scan' ? (
        <>
        {/* Discovered */}
        <Text style={styles.sectionTitle}>Discovered ({discovered.length})</Text>
        {discovered.length === 0 ? (
          <Text style={styles.muted}>
            Nothing seen yet. Make sure a beacon is powered ON, Bluetooth and Location are on, then start the scan.
          </Text>
        ) : null}
        {[...discovered]
          .sort((a, b) => b.lastSeen - a.lastSeen)
          .map(beacon => {
            const alreadyAdded = config.anchors.some(
              a => a.major === beacon.major && (a.uuid ?? config.beaconUuid).toUpperCase() === beacon.uuid.toUpperCase(),
            );
            return (
              <View key={`${beacon.uuid}|${beacon.major}|${beacon.address}`} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemTitle, { fontSize: 13 }]}>
                      {beacon.uuid.slice(0, 8)}… · major {beacon.major} · minor {beacon.minor}
                    </Text>
                    <Text style={styles.muted}>
                      RSSI {beacon.rssi} dBm · tx {beacon.txPower} dBm · {beacon.samples} samples
                      {beacon.address ? ` · ${beacon.address}` : ''}
                      {beacon.name ? ` · ${beacon.name}` : ''}
                    </Text>
                  </View>
                  {alreadyAdded ? (
                    <Text style={{ color: CYAN, fontSize: 13 }}>added ✓</Text>
                  ) : (
                    <Pressable style={[styles.btn, styles.btnPrimary]} onPress={() => {
                        ips.beginAddAnchor(beacon);
                        setTab('map');
                      }}>
                      <Text style={[styles.btnText, styles.btnTextDark]}>Add</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        <View style={{ height: 24 }} />
        </>
        ) : null}
      </ScrollView>

      {/* Bottom tabs */}
      <View style={styles.tabBar}>
        {([
          ['map', 'Map'],
          ['anchors', `Anchors (${config.anchors.length})`],
          ['scan', `Discover (${discovered.length})`],
        ] as const).map(([key, label]) => (
          <Pressable key={key} style={styles.tabBtn} onPress={() => setTab(key)}>
            <View style={[styles.tabDot, tab === key && styles.tabDotActive]} />
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {/* Dialogs */}
      {pending ? (
        <AnchorDialog
          visible={showAddDialog}
          title={`Add anchor — major ${pending.beacon.major}`}
          initialX={pending.x ?? 0}
          initialY={pending.y ?? 0}
          initialTx={pending.beacon.txPower}
          initialN={2.5}
          initialThreshold={3}
          initialMessage=""
          onDismiss={() => {
            setShowAddDialog(false);
            ips.cancelPending();
          }}
          onSave={(x, y, tx, n, thr, msg) => {
            setShowAddDialog(false);
            ips.confirmAddAnchor(x, y, tx, n, thr, msg);
          }}
        />
      ) : null}
      {editing ? (
        <AnchorDialog
          visible
          title={`Edit anchor ${editing.id}`}
          initialX={editing.x}
          initialY={editing.y}
          initialTx={editing.txPower}
          initialN={editing.pathLossN}
          initialThreshold={editing.thresholdM}
          initialMessage={editing.customMessage ?? ''}
          liveRssi={readings.get(editing.id)?.stale ? null : readings.get(editing.id)?.rssi}
          showDelete
          onDismiss={ips.cancelEditAnchor}
          onDelete={() => ips.deleteAnchor(editing.id)}
          onSave={(x, y, tx, n, thr, msg) =>
            ips.confirmEditAnchor({ ...editing, x, y, txPower: tx, pathLossN: n, thresholdM: thr, customMessage: msg })
          }
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scanBar: { backgroundColor: PANEL, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#1E293B' },
  tabBar: { flexDirection: 'row', backgroundColor: PANEL, borderTopWidth: 1, borderTopColor: '#1E293B' },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 10, gap: 4 },
  tabDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'transparent' },
  tabDotActive: { backgroundColor: CYAN },
  tabText: { color: MUTED, fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: CYAN },
  root: { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: PANEL,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  headerTitle: { color: '#fff', fontSize: 17, fontWeight: 'bold' },
  headerActions: { flexDirection: 'row', gap: 16 },
  linkBtn: { color: CYAN, fontWeight: 'bold', fontSize: 14 },
  body: { flex: 1 },
  bodyInner: { padding: 12, gap: 12 },
  msg: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#1E3A4C',
    borderRadius: 8,
    padding: 10,
  },
  msgText: { color: '#fff', flex: 1, fontSize: 13 },
  msgClose: { color: MUTED, marginLeft: 8 },
  warn: { backgroundColor: '#3A2A10', borderRadius: 8, padding: 10 },
  warnText: { color: '#FBBF24', fontSize: 13 },
  hintBox: { backgroundColor: PANEL, borderRadius: 8, padding: 10 },
  hintText: { color: MUTED, fontSize: 12 },
  card: { backgroundColor: PANEL, borderRadius: 10, padding: 12 },
  placingCard: { backgroundColor: '#1E3A4C' },
  cardTitle: { color: '#fff', fontSize: 16, fontWeight: 'bold', marginBottom: 6 },
  sectionTitle: { color: '#fff', fontSize: 16, fontWeight: 'bold', marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  btn: { borderRadius: 8, paddingHorizontal: 16, paddingVertical: 10 },
  btnPrimary: { backgroundColor: CYAN },
  btnDanger: { backgroundColor: DANGER },
  btnGhost: { backgroundColor: '#1E293B' },
  btnText: { color: '#fff', fontWeight: 'bold' },
  btnTextDark: { color: '#000' },
  statusText: { color: MUTED, fontSize: 13, flex: 1 },
  positionText: { color: CYAN, fontSize: 20, fontWeight: 'bold' },
  muted: { color: MUTED, fontSize: 13 },
  itemTitle: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  toggle: { flexDirection: 'row', backgroundColor: '#0B1220', borderRadius: 8, padding: 2 },
  toggleBtn: { borderRadius: 6, paddingHorizontal: 12, paddingVertical: 6 },
  toggleBtnActive: { backgroundColor: CYAN },
  toggleText: { color: MUTED, fontWeight: 'bold' },
  toggleTextActive: { color: '#000' },
});
