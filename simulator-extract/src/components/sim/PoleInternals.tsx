"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { computeTxLedIntensity, ENCLOSURE_WIRE_ROUTES, type FaultKind } from "./simModel";

export interface PoleInternalsProps {
  pcbMap: THREE.Texture | null;
  metalNormal?: THREE.Texture | null;
  metalRough?: THREE.Texture | null;
  inspecting?: boolean;
  solarWatts: number;
  batterySocPct: number | null;
  lowBattery: boolean;
  valveOpen: boolean;
  readingSeq: number;
  fault: FaultKind;
}

const ATLAS_CELLS = {
  cn3791: [0.023, 0.688, 0.468, 0.976],
  ina219: [0.508, 0.688, 0.968, 0.976],
  esp32: [0.023, 0.348, 0.468, 0.652],
  sx1262: [0.508, 0.348, 0.968, 0.652],
  battery: [0.023, 0.027, 0.468, 0.316],
  ads1115: [0.508, 0.027, 0.968, 0.316],
} as const;

function makeAtlasRect(
  width: number,
  height: number,
  bounds: readonly [number, number, number, number],
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height);
  const uv = geo.attributes.uv;
  const [u0, v0, u1, v1] = bounds;
  // Standard PlaneGeometry vertex order: (top-left, top-right, bottom-left, bottom-right)
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
  return geo;
}

/**
 * Interior DIN-rail hardware kit fitted inside the CAD control enclosure cavity
 * (`X: -0.26..0.26 m`, `Y: 1.13..1.49 m`, `Z: 0.06..0.25 m`) with UV-mapped
 * silkscreen modules and curved `CatmullRomCurve3` wiring harnesses.
 */
export function PoleInternals({
  pcbMap,
  metalNormal = null,
  metalRough = null,
  inspecting = false,
  solarWatts,
  batterySocPct,
  lowBattery,
  valveOpen,
  readingSeq,
  fault,
}: PoleInternalsProps) {
  const txLed = useRef<THREE.MeshStandardMaterial>(null);
  const chgLed = useRef<THREE.MeshStandardMaterial>(null);
  const relayLed = useRef<THREE.MeshStandardMaterial>(null);
  const txPulseRef = useRef<number>(Date.now());
  const lastSeqRef = useRef<number>(readingSeq);

  useEffect(() => {
    if (readingSeq !== lastSeqRef.current) {
      lastSeqRef.current = readingSeq;
      txPulseRef.current = Date.now();
    }
  }, [readingSeq]);

  const { harnessTubes, silkQuads } = useMemo(() => {
    const tubes = ENCLOSURE_WIRE_ROUTES.map((route) => {
      const curve = new THREE.CatmullRomCurve3(route.points.map((p) => new THREE.Vector3(...p)));
      return {
        id: route.id,
        color: route.color,
        geo: new THREE.TubeGeometry(curve, 18, route.radius, 7, false),
      };
    });
    const quads = {
      cn3791: makeAtlasRect(0.09, 0.068, ATLAS_CELLS.cn3791),
      ina219: makeAtlasRect(0.05, 0.044, ATLAS_CELLS.ina219),
      esp32: makeAtlasRect(0.1, 0.074, ATLAS_CELLS.esp32),
      sx1262: makeAtlasRect(0.078, 0.064, ATLAS_CELLS.sx1262),
      battery: makeAtlasRect(0.165, 0.11, ATLAS_CELLS.battery),
      ads1115: makeAtlasRect(0.064, 0.048, ATLAS_CELLS.ads1115),
    };
    return { harnessTubes: tubes, silkQuads: quads };
  }, []);

  useEffect(() => {
    return () => {
      for (const t of harnessTubes) t.geo.dispose();
      for (const q of Object.values(silkQuads)) q.dispose();
    };
  }, [harnessTubes, silkQuads]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (txLed.current) {
      txLed.current.emissiveIntensity = computeTxLedIntensity(Date.now() - txPulseRef.current, fault, t);
    }
    if (chgLed.current) {
      const charging = solarWatts > 0.35;
      chgLed.current.emissiveIntensity = charging ? 1.5 + 0.7 * Math.sin(t * 3.4) : 0.1;
    }
    if (relayLed.current) {
      relayLed.current.emissiveIntensity = valveOpen ? 2.8 : 0.15;
    }
  });

  const socRatio = Math.max(0.06, Math.min(1, (batterySocPct ?? 60) / 100));

  return (
    <group name="pole-internals">
      {/* Warm enclosure inspection fill mounted only when door is open/transparent */}
      {inspecting && (
        <pointLight position={[0, 1.32, 0.36]} intensity={0.95} distance={1.1} decay={2} color="#fff7e6" />
      )}

      {/* Brushed galvanized aluminum DIN sub-backplate + standoff washers */}
      <mesh position={[0, 1.31, 0.078]} castShadow receiveShadow>
        <boxGeometry args={[0.48, 0.34, 0.012]} />
        <meshStandardMaterial
          color="#a8b0b8"
          metalness={0.76}
          roughness={0.32}
          roughnessMap={metalRough}
          normalMap={metalNormal}
        />
      </mesh>
      {[
        [-0.21, 1.45],
        [0.21, 1.45],
        [-0.21, 1.17],
        [0.21, 1.17],
      ].map(([bx, by], i) => (
        <mesh key={i} position={[bx, by, 0.086]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.008, 0.008, 0.006, 6]} />
          <meshStandardMaterial color="#cfd5da" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}

      {/* Top/bottom slotted DIN rails */}
      {[1.385, 1.22].map((y) => (
        <mesh key={y} position={[0, y, 0.09]}>
          <boxGeometry args={[0.44, 0.022, 0.012]} />
          <meshStandardMaterial
            color="#b4bcc2"
            metalness={0.82}
            roughness={0.28}
            normalMap={metalNormal}
          />
        </mesh>
      ))}

      {/* Bottom & top sealed PG cable glands with hex locknuts */}
      {[-0.14, 0, 0.14].map((x) => (
        <group key={x} position={[x, 1.1, 0.15]}>
          <mesh>
            <cylinderGeometry args={[0.016, 0.018, 0.036, 10]} />
            <meshStandardMaterial color="#252b30" roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.014, 0]}>
            <cylinderGeometry args={[0.021, 0.021, 0.01, 6]} />
            <meshStandardMaterial color="#343b42" roughness={0.48} metalness={0.2} />
          </mesh>
        </group>
      ))}
      <group position={[0.078, 1.525, 0.12]}>
        <mesh>
          <cylinderGeometry args={[0.014, 0.016, 0.032, 10]} />
          <meshStandardMaterial color="#252b30" roughness={0.55} />
        </mesh>
        <mesh position={[0, -0.014, 0]}>
          <cylinderGeometry args={[0.019, 0.019, 0.01, 6]} />
          <meshStandardMaterial color="#cba348" metalness={0.85} roughness={0.25} />
        </mesh>
      </group>

      {/* 12 V 6 Ah LiFePO4 battery pack (PDF 58 Wh spec) */}
      <group position={[-0.13, 1.21, 0.15]}>
        <mesh castShadow>
          <boxGeometry args={[0.175, 0.12, 0.095]} />
          <meshStandardMaterial color="#185a8c" roughness={0.35} metalness={0.18} />
        </mesh>
        <mesh geometry={silkQuads.battery} position={[0, 0.008, 0.0485]}>
          <meshStandardMaterial map={pcbMap} roughness={0.42} metalness={0.12} />
        </mesh>
        <mesh position={[0, 0.064, 0]}>
          <boxGeometry args={[0.16, 0.01, 0.085]} />
          <meshStandardMaterial color="#161b1f" roughness={0.65} />
        </mesh>
        {/* Brass terminal posts */}
        {[-0.058, 0.058].map((px, pi) => (
          <mesh key={pi} position={[px, 0.072, 0]}>
            <cylinderGeometry args={[0.009, 0.009, 0.012, 10]} />
            <meshStandardMaterial color={pi === 0 ? "#c84032" : "#b8bcbd"} metalness={0.78} roughness={0.28} />
          </mesh>
        ))}
        <mesh position={[0, -0.04, 0.05]}>
          <boxGeometry args={[0.124, 0.018, 0.004]} />
          <meshStandardMaterial color="#111619" roughness={0.8} />
        </mesh>
        <mesh position={[-0.06 + socRatio * 0.06, -0.04, 0.053]}>
          <boxGeometry args={[0.118 * socRatio, 0.012, 0.004]} />
          <meshStandardMaterial
            color={lowBattery ? "#e04836" : "#52b788"}
            emissive={lowBattery ? "#e04836" : "#52b788"}
            emissiveIntensity={1.6}
          />
        </mesh>
      </group>

      {/* CN3791 MPPT Solar Charger */}
      <group position={[-0.145, 1.385, 0.135]}>
        <mesh castShadow>
          <boxGeometry args={[0.095, 0.072, 0.024]} />
          <meshStandardMaterial color="#165a3d" roughness={0.45} />
        </mesh>
        <mesh geometry={silkQuads.cn3791} position={[0, 0, 0.0125]}>
          <meshStandardMaterial map={pcbMap} roughness={0.42} metalness={0.2} />
        </mesh>
        <mesh position={[-0.02, -0.008, 0.018]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.013, 0.005, 8, 16]} />
          <meshStandardMaterial color="#c47a3e" metalness={0.85} roughness={0.3} />
        </mesh>
        <mesh position={[0.032, 0.022, 0.016]}>
          <sphereGeometry args={[0.005, 8, 8]} />
          <meshStandardMaterial
            ref={chgLed}
            color="#f5c04e"
            emissive="#f5c04e"
            emissiveIntensity={1}
          />
        </mesh>
      </group>

      {/* INA219 I2C Current & Bus Voltage Monitor */}
      <group position={[-0.032, 1.385, 0.13]}>
        <mesh castShadow>
          <boxGeometry args={[0.052, 0.048, 0.02]} />
          <meshStandardMaterial color="#1b4d74" roughness={0.45} />
        </mesh>
        <mesh geometry={silkQuads.ina219} position={[0, 0, 0.0105]}>
          <meshStandardMaterial map={pcbMap} roughness={0.4} metalness={0.22} />
        </mesh>
        <mesh position={[0, -0.006, 0.014]}>
          <boxGeometry args={[0.018, 0.009, 0.006]} />
          <meshStandardMaterial color="#cfd5da" metalness={0.8} roughness={0.25} />
        </mesh>
      </group>

      {/* ESP32-S3-CAM Dual-Core Edge Controller */}
      <group position={[0.075, 1.385, 0.138]}>
        <mesh castShadow>
          <boxGeometry args={[0.105, 0.078, 0.022]} />
          <meshStandardMaterial color="#153730" roughness={0.42} />
        </mesh>
        <mesh geometry={silkQuads.esp32} position={[0, 0, 0.0115]}>
          <meshStandardMaterial map={pcbMap} roughness={0.38} metalness={0.25} />
        </mesh>
        <mesh position={[0, -0.004, 0.017]}>
          <boxGeometry args={[0.044, 0.034, 0.01]} />
          <meshStandardMaterial color="#cfd6da" metalness={0.9} roughness={0.18} normalMap={metalNormal} />
        </mesh>
        <mesh position={[0, 0.055, -0.008]} rotation-x={-0.18}>
          <boxGeometry args={[0.024, 0.08, 0.003]} />
          <meshStandardMaterial color="#d4892a" roughness={0.38} metalness={0.22} />
        </mesh>
      </group>

      {/* SX1262 IN865 LoRa Transceiver */}
      <group position={[0.175, 1.29, 0.138]}>
        <mesh castShadow>
          <boxGeometry args={[0.082, 0.068, 0.022]} />
          <meshStandardMaterial color="#144f46" roughness={0.45} />
        </mesh>
        <mesh geometry={silkQuads.sx1262} position={[0, 0, 0.0115]}>
          <meshStandardMaterial map={pcbMap} roughness={0.4} metalness={0.22} />
        </mesh>
        <mesh position={[-0.008, -0.004, 0.016]}>
          <boxGeometry args={[0.032, 0.028, 0.008]} />
          <meshStandardMaterial color="#d0b164" metalness={0.85} roughness={0.24} />
        </mesh>
        <mesh position={[0.026, 0.022, 0.015]}>
          <sphereGeometry args={[0.005, 8, 8]} />
          <meshStandardMaterial
            ref={txLed}
            color="#38d9a9"
            emissive="#38d9a9"
            emissiveIntensity={1}
          />
        </mesh>
      </group>

      {/* ADS1115 16-bit ADC & Soil Probe Screw Terminal Block */}
      <group position={[0.035, 1.21, 0.135]}>
        <mesh castShadow>
          <boxGeometry args={[0.068, 0.052, 0.022]} />
          <meshStandardMaterial color="#1f4970" roughness={0.45} />
        </mesh>
        <mesh geometry={silkQuads.ads1115} position={[0, 0, 0.0115]}>
          <meshStandardMaterial map={pcbMap} roughness={0.4} metalness={0.2} />
        </mesh>
        <mesh position={[0, -0.022, 0.016]}>
          <boxGeometry args={[0.056, 0.014, 0.014]} />
          <meshStandardMaterial color="#279259" roughness={0.55} />
        </mesh>
      </group>

      {/* Latching Solenoid Relay Driver */}
      <group position={[0.155, 1.19, 0.145]}>
        <mesh castShadow>
          <boxGeometry args={[0.082, 0.068, 0.038]} />
          <meshStandardMaterial color="#1f4d7a" roughness={0.34} metalness={0.14} />
        </mesh>
        <mesh position={[0, -0.008, 0.021]}>
          <boxGeometry args={[0.056, 0.034, 0.006]} />
          <meshStandardMaterial color="#22272c" roughness={0.6} />
        </mesh>
        <mesh position={[0.026, 0.02, 0.022]}>
          <sphereGeometry args={[0.0055, 8, 8]} />
          <meshStandardMaterial
            ref={relayLed}
            color="#f09c2b"
            emissive="#f09c2b"
            emissiveIntensity={0.2}
          />
        </mesh>
      </group>

      {/* Curved Catmull-Rom Insulated Silicone Wiring Looms */}
      {harnessTubes.map((wire) => (
        <mesh key={wire.id} geometry={wire.geo} castShadow>
          <meshStandardMaterial color={wire.color} roughness={0.48} metalness={0.15} />
        </mesh>
      ))}
    </group>
  );
}
