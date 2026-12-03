// 3D map (react-three-fiber + expo-gl). Same scene as the PC dashboard's
// three-view.js: floor slab + grid, rooms as translucent tiles, walls as
// glass boxes, anchors as pole + glowing sphere + threshold ring, live
// position as a pulsing sphere. Drag to orbit, buttons to zoom / reset.
// North-up: config x -> three x, config y -> three z.

import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { AppConfig, PositionResult, ReadingSnapshot } from '../types';

interface OrbitState {
  theta: number; // azimuth
  phi: number; // polar, 0 = top-down
  radius: number;
  target: [number, number, number];
}

function OrbitRig({ orbit }: { orbit: React.MutableRefObject<OrbitState> }) {
  const { camera } = useThree();
  useFrame(() => {
    const o = orbit.current;
    const sp = Math.sin(o.phi);
    camera.position.set(
      o.target[0] + o.radius * sp * Math.sin(o.theta),
      o.target[1] + o.radius * Math.cos(o.phi),
      o.target[2] + o.radius * sp * Math.cos(o.theta),
    );
    camera.lookAt(o.target[0], o.target[1], o.target[2]);
  });
  return null;
}

function LiveDot({ position }: { position: PositionResult }) {
  const ringRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const s = 1 + 0.35 * Math.sin(t * 4);
    ringRef.current?.scale.setScalar(s);
  });
  return (
    <group position={[position.x, 0.5, position.y]}>
      <mesh>
        <sphereGeometry args={[0.45, 24, 24]} />
        <meshStandardMaterial color="#22d3ee" emissive="#0e7490" />
      </mesh>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.42, 0]}>
        <ringGeometry args={[0.55, 0.75, 48]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.7} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

interface Props {
  config: AppConfig;
  readings: Map<string, ReadingSnapshot>;
  position: PositionResult | null;
}

export default function Map3D({ config, readings, position }: Props) {
  const boundsW = config.floorPlan?.widthM ?? 20;
  const boundsH = config.floorPlan?.heightM ?? 20;
  const orbit = useRef<OrbitState>({
    theta: 0.6,
    phi: 0.9,
    radius: 22,
    target: [boundsW / 2, 0, boundsH / 2],
  });
  const lastTouch = useRef<{ x: number; y: number } | null>(null);

  const gridSize = Math.max(boundsW, boundsH);

  return (
    <View
      style={styles.wrap}
      onTouchStart={e => {
        const t = e.nativeEvent.touches[0];
        lastTouch.current = { x: t.pageX, y: t.pageY };
      }}
      onTouchMove={e => {
        const t = e.nativeEvent.touches[0];
        const last = lastTouch.current;
        if (!last) return;
        const dx = t.pageX - last.x;
        const dy = t.pageY - last.y;
        lastTouch.current = { x: t.pageX, y: t.pageY };
        orbit.current.theta -= dx * 0.006;
        orbit.current.phi = Math.min(1.35, Math.max(0.15, orbit.current.phi - dy * 0.005));
      }}
      onTouchEnd={() => {
        lastTouch.current = null;
      }}>
      <Canvas>
        <ambientLight intensity={0.7} />
        <directionalLight position={[10, 20, 8]} intensity={1.1} />
        <OrbitRig orbit={orbit} />
        {/* Floor slab */}
        <mesh position={[boundsW / 2, -0.1, boundsH / 2]}>
          <boxGeometry args={[boundsW, 0.2, boundsH]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>
        {/* @ts-ignore gridHelper args typing */}
        <gridHelper args={[gridSize, Math.ceil(gridSize), '#334155', '#1e293b']} position={[boundsW / 2, 0.02, boundsH / 2]} />
        {/* Rooms */}
        {config.floorPlan?.rooms.map(room => (
          <mesh key={room.id} position={[room.x + room.w / 2, 0.15, room.y + room.h / 2]}>
            <boxGeometry args={[room.w, 0.3, room.h]} />
            <meshStandardMaterial color="#155e75" transparent opacity={0.55} />
          </mesh>
        ))}
        {/* Walls */}
        {config.floorPlan?.walls.map(wall => {
          const dx = wall.x2 - wall.x1;
          const dy = wall.y2 - wall.y1;
          const len = Math.hypot(dx, dy);
          return (
            <mesh
              key={wall.id}
              position={[(wall.x1 + wall.x2) / 2, 1.3, (wall.y1 + wall.y2) / 2]}
              rotation={[0, -Math.atan2(dy, dx), 0]}>
              <boxGeometry args={[len, 2.6, 0.25]} />
              <meshStandardMaterial color="#94a3b8" transparent opacity={0.5} />
            </mesh>
          );
        })}
        {/* Anchors */}
        {config.anchors.map(anchor => {
          const state = readings.get(anchor.id);
          const stale = state?.stale ?? true;
          const inRange =
            position !== null &&
            !stale &&
            Math.hypot(position.x - anchor.x, position.y - anchor.y) <= anchor.thresholdM;
          return (
            <group key={anchor.id} position={[anchor.x, 0, anchor.y]}>
              <mesh position={[0, 0.6, 0]}>
                <cylinderGeometry args={[0.06, 0.06, 1.2, 12]} />
                <meshStandardMaterial color="#64748b" />
              </mesh>
              <mesh position={[0, 1.4, 0]}>
                <sphereGeometry args={[0.35, 20, 20]} />
                <meshStandardMaterial
                  color={stale ? '#64748b' : '#22d3ee'}
                  emissive={stale ? '#000000' : '#0e7490'}
                />
              </mesh>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
                <ringGeometry args={[anchor.thresholdM - 0.06, anchor.thresholdM, 48]} />
                <meshBasicMaterial
                  color={inRange ? '#ef4444' : '#22d3ee'}
                  transparent
                  opacity={0.45}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          );
        })}
        {position ? <LiveDot position={position} /> : null}
      </Canvas>
      <View style={styles.controls}>
        <Pressable
          style={styles.ctlBtn}
          onPress={() => {
            orbit.current.radius = Math.min(40, orbit.current.radius + 4);
          }}>
          <Text style={styles.ctlText}>−</Text>
        </Pressable>
        <Pressable
          style={styles.ctlBtn}
          onPress={() => {
            orbit.current.radius = Math.max(8, orbit.current.radius - 4);
          }}>
          <Text style={styles.ctlText}>＋</Text>
        </Pressable>
        <Pressable
          style={styles.ctlBtn}
          onPress={() => {
            orbit.current.theta = 0.6;
            orbit.current.phi = 0.9;
            orbit.current.radius = 22;
          }}>
          <Text style={styles.ctlText}>Reset</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 440, backgroundColor: '#0B1220', borderRadius: 8, overflow: 'hidden' },
  controls: { position: 'absolute', right: 8, bottom: 8, flexDirection: 'row', gap: 6 },
  ctlBtn: {
    backgroundColor: 'rgba(19,30,51,0.9)',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  ctlText: { color: '#22D3EE', fontWeight: 'bold', fontSize: 14 },
});
