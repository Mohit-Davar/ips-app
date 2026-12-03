// 2D floor-plan map (react-native-svg). North-up: config y grows upward.
// Grid, rooms, walls, anchors (cyan = live, grey = stale, red ring = live
// position inside the anchor's threshold) and the pulsing live dot.
// Tapping reports the position in meters — used to place a new anchor.

import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line, Rect, Text as SvgText } from 'react-native-svg';
import type { AppConfig, PositionResult, ReadingSnapshot } from '../types';

const HEIGHT = 440; // map is the main view of the Map tab
const PAD = 16;

interface Props {
  config: AppConfig;
  readings: Map<string, ReadingSnapshot>;
  position: PositionResult | null;
  onTap: (x: number, y: number) => void;
}

export default function Map2D({ config, readings, position, onTap }: Props) {
  const [width, setWidth] = useState(360);
  const [pulse, setPulse] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setPulse(p => (p + 0.05) % 1), 70);
    return () => clearInterval(t);
  }, []);

  const boundsW = config.floorPlan?.widthM ?? 20;
  const boundsH = config.floorPlan?.heightM ?? 20;
  const scale = Math.min((width - PAD * 2) / boundsW, (HEIGHT - PAD * 2) / boundsH);
  const ox = (width - boundsW * scale) / 2;
  const oy = (HEIGHT - boundsH * scale) / 2;
  const toPx = (x: number, y: number): [number, number] => [
    ox + x * scale,
    oy + (boundsH - y) * scale,
  ];

  const grid: React.ReactNode[] = [];
  for (let gx = 0; gx <= boundsW; gx++) {
    const [x0, y0] = toPx(gx, 0);
    const [x1, y1] = toPx(gx, boundsH);
    grid.push(<Line key={`gx${gx}`} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#ffffff" strokeOpacity={0.05} />);
  }
  for (let gy = 0; gy <= boundsH; gy++) {
    const [x0, y0] = toPx(0, gy);
    const [x1, y1] = toPx(boundsW, gy);
    grid.push(<Line key={`gy${gy}`} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#ffffff" strokeOpacity={0.05} />);
  }

  return (
    <View onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <Svg
        width="100%"
        height={HEIGHT}
        onPress={e => {
          const { locationX, locationY } = e.nativeEvent;
          const mx = Math.min(Math.max((locationX - ox) / scale, 0), boundsW);
          const my = Math.min(Math.max(boundsH - (locationY - oy) / scale, 0), boundsH);
          onTap(mx, my);
        }}>
        <Rect x={0} y={0} width={width} height={HEIGHT} fill="#0B1220" />
        {grid}
        {config.floorPlan?.rooms.map(room => {
          const [x, y] = toPx(room.x, room.y + room.h);
          return (
            <G key={room.id}>
              <Rect x={x} y={y} width={room.w * scale} height={room.h * scale} fill="#ffffff" fillOpacity={0.06} stroke="#ffffff" strokeOpacity={0.25} />
              {room.name ? (
                <SvgText x={x + (room.w * scale) / 2} y={y + (room.h * scale) / 2} fill="#ffffff" fillOpacity={0.8} fontSize={11} textAnchor="middle">
                  {room.name}
                </SvgText>
              ) : null}
            </G>
          );
        })}
        {config.floorPlan?.walls.map(wall => {
          const [x1, y1] = toPx(wall.x1, wall.y1);
          const [x2, y2] = toPx(wall.x2, wall.y2);
          return <Line key={wall.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ffffff" strokeOpacity={0.6} strokeWidth={3} />;
        })}
        {config.anchors.map(anchor => {
          const state = readings.get(anchor.id);
          const stale = state?.stale ?? true;
          const [cx, cy] = toPx(anchor.x, anchor.y);
          const inRange =
            position !== null &&
            !stale &&
            Math.hypot(position.x - anchor.x, position.y - anchor.y) <= anchor.thresholdM;
          return (
            <G key={anchor.id}>
              <Circle cx={cx} cy={cy} r={anchor.thresholdM * scale} fill="none" stroke="#22D3EE" strokeOpacity={0.4} strokeDasharray="6,5" />
              {inRange ? <Circle cx={cx} cy={cy} r={17} fill="none" stroke="#EF4444" strokeWidth={2} /> : null}
              <Circle cx={cx} cy={cy} r={9} fill={stale ? '#64748B' : '#22D3EE'} />
              <Circle cx={cx} cy={cy} r={3.5} fill="#0B1220" />
              <SvgText x={cx} y={cy - 14} fill="#fff" fontSize={11} fontWeight="bold" textAnchor="middle">
                {anchor.id}
              </SvgText>
            </G>
          );
        })}
        {position ? (
          <G>
            <Circle cx={toPx(position.x, position.y)[0]} cy={toPx(position.x, position.y)[1]} r={10 + pulse * 18} fill="none" stroke="#22D3EE" strokeOpacity={(1 - pulse) * 0.7} strokeWidth={2} />
            <Circle cx={toPx(position.x, position.y)[0]} cy={toPx(position.x, position.y)[1]} r={8} fill="#22D3EE" />
            <Circle cx={toPx(position.x, position.y)[0]} cy={toPx(position.x, position.y)[1]} r={3.5} fill="#fff" />
            <SvgText x={toPx(position.x, position.y)[0]} y={toPx(position.x, position.y)[1] - 16} fill="#fff" fontSize={11} fontWeight="bold" textAnchor="middle">
              {`YOU · ${position.x.toFixed(1)}, ${position.y.toFixed(1)}`}
            </SvgText>
          </G>
        ) : null}
      </Svg>
    </View>
  );
}
