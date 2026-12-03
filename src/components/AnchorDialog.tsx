// Add / edit anchor dialog: x, y (metres), tx_power (1 m RSSI) and
// path-loss n. Values are typed, never invented — x/y come from a map tap
// or from the user, tx_power defaults to the beacon's advertised value.

import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

interface Props {
  visible: boolean;
  title: string;
  initialX: number;
  initialY: number;
  initialTx: number;
  initialN: number;
  initialThreshold: number;
  initialMessage: string;
  liveRssi?: number | null; // current smoothed RSSI, for 1 m calibration
  showDelete?: boolean;
  onDismiss: () => void;
  onDelete?: () => void;
  onSave: (x: number, y: number, tx: number, n: number, threshold: number, message: string) => void;
}

export default function AnchorDialog({
  visible,
  title,
  initialX,
  initialY,
  initialTx,
  initialN,
  initialThreshold,
  initialMessage,
  liveRssi,
  showDelete = false,
  onDismiss,
  onDelete,
  onSave,
}: Props) {
  const [xText, setXText] = useState(initialX.toFixed(2));
  const [yText, setYText] = useState(initialY.toFixed(2));
  const [txText, setTxText] = useState(String(initialTx));
  const [nText, setNText] = useState(String(initialN));
  const [thrText, setThrText] = useState(String(initialThreshold));
  const [msgText, setMsgText] = useState(initialMessage);
  const [error, setError] = useState('');

  // Reset fields whenever the dialog opens for a different anchor.
  React.useEffect(() => {
    if (visible) {
      setXText(initialX.toFixed(2));
      setYText(initialY.toFixed(2));
      setTxText(String(initialTx));
      setNText(String(initialN));
      setThrText(String(initialThreshold));
      setMsgText(initialMessage);
      setError('');
    }
  }, [visible, initialX, initialY, initialTx, initialN, initialThreshold, initialMessage]);

  const save = () => {
    const x = parseFloat(xText);
    const y = parseFloat(yText);
    const tx = parseInt(txText, 10);
    const n = parseFloat(nText);
    const thr = parseFloat(thrText);
    if (![x, y, tx, n, thr].every(Number.isFinite) || n <= 0 || thr <= 0) {
      setError('Check the numbers — x, y, tx_power, n and threshold must be valid (n, threshold > 0).');
      return;
    }
    onSave(x, y, tx, n, thr, msgText.trim());
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.label}>x (metres)</Text>
          <TextInput style={styles.input} value={xText} onChangeText={setXText} keyboardType="decimal-pad" />
          <Text style={styles.label}>y (metres)</Text>
          <TextInput style={styles.input} value={yText} onChangeText={setYText} keyboardType="decimal-pad" />
          <Text style={styles.label}>tx_power (1 m RSSI, dBm)</Text>
          <TextInput style={styles.input} value={txText} onChangeText={setTxText} keyboardType="numbers-and-punctuation" />
          {liveRssi != null ? (
            <Pressable onPress={() => setTxText(String(Math.round(liveRssi)))}>
              <Text style={styles.calib}>Calibrate: hold phone 1 m from beacon, tap → tx_power = {Math.round(liveRssi)} dBm</Text>
            </Pressable>
          ) : null}
          <Text style={styles.label}>path-loss n (2.0–4.0)</Text>
          <TextInput style={styles.input} value={nText} onChangeText={setNText} keyboardType="decimal-pad" />
          <Text style={styles.label}>alert radius (metres)</Text>
          <TextInput style={styles.input} value={thrText} onChangeText={setThrText} keyboardType="decimal-pad" />
          <Text style={styles.label}>alert message (shown when you enter the radius)</Text>
          <TextInput style={styles.input} value={msgText} onChangeText={setMsgText} placeholder="e.g. Welcome to the lab" placeholderTextColor="#475569" />
          <Text style={styles.hint}>
            Tip: distances read short if tx_power is uncalibrated. Measure it at 1 m, or leave the advertised value.
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.row}>
            {showDelete && onDelete ? (
              <Pressable style={[styles.btn, styles.btnDanger]} onPress={onDelete}>
                <Text style={styles.btnText}>Delete</Text>
              </Pressable>
            ) : null}
            <Pressable style={[styles.btn, styles.btnGhost]} onPress={onDismiss}>
              <Text style={styles.btnText}>Cancel</Text>
            </Pressable>
            <Pressable style={[styles.btn, styles.btnPrimary]} onPress={save}>
              <Text style={[styles.btnText, styles.btnTextDark]}>Save</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: '#131E33', borderRadius: 12, padding: 16 },
  title: { color: '#fff', fontSize: 17, fontWeight: 'bold', marginBottom: 12 },
  label: { color: '#94A3B8', fontSize: 12, marginTop: 8, marginBottom: 4 },
  input: {
    backgroundColor: '#0B1220',
    color: '#fff',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  hint: { color: '#94A3B8', fontSize: 12, marginTop: 10 },
  calib: { color: '#22D3EE', fontSize: 12, marginTop: 6 },
  error: { color: '#EF4444', fontSize: 13, marginTop: 8 },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  btn: { borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10 },
  btnPrimary: { backgroundColor: '#22D3EE' },
  btnGhost: { backgroundColor: '#1E293B' },
  btnDanger: { backgroundColor: '#7F1D1D' },
  btnText: { color: '#fff', fontWeight: 'bold' },
  btnTextDark: { color: '#000' },
});
