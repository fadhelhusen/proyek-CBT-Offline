import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import QRCode from 'qrcode';
import Svg, { Path, Rect } from 'react-native-svg';

interface QrCodeBoxProps {
  value: string;
  size?: number;
  color?: string;
  backgroundColor?: string;
}

/**
 * Pure SVG QR Code generator (compatible with Android, iOS, and Web via react-native-svg).
 */
export function QrCodeBox({
  value,
  size = 200,
  color = '#0F172A',
  backgroundColor = '#FFFFFF',
}: QrCodeBoxProps) {
  const { pathD, moduleCount } = useMemo(() => {
    const safeVal = value.trim() || 'CBT';
    const qr = QRCode.create(safeVal, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;

    let d = '';
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (data[row * count + col]) {
          d += `M${col},${row}h1v1h-1z`;
        }
      }
    }
    return { pathD: d, moduleCount: count };
  }, [value]);

  const quietZone = 2;
  const viewBoxSize = moduleCount + quietZone * 2;

  return (
    <View style={[styles.frame, { width: size, height: size, backgroundColor }]}>
      <Svg
        width={size - 16}
        height={size - 16}
        viewBox={`${-quietZone} ${-quietZone} ${viewBoxSize} ${viewBoxSize}`}
      >
        <Rect
          x={-quietZone}
          y={-quietZone}
          width={viewBoxSize}
          height={viewBoxSize}
          fill={backgroundColor}
        />
        <Path d={pathD} fill={color} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: 20,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
});
