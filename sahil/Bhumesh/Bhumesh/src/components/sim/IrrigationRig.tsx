"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

export interface IrrigationRigProps {
  valveOpen: boolean;
  flowLpm: number;
  deliveredLitres: number;
  metalNormal?: THREE.Texture | null;
}

const EMITTER_POSITIONS: [number, number, number][] = [
  [-1.8, 0.045, -1.6],
  [-1.8, 0.045, -0.3],
  [-1.8, 0.045, 1.0],
  [-1.8, 0.045, 2.3],
  [-1.8, 0.045, 3.6],
  [0.95, 0.045, -1.6],
  [0.95, 0.045, -0.3],
  [0.95, 0.045, 1.0],
  [0.95, 0.045, 2.3],
  [0.95, 0.045, 3.6],
  [2.75, 0.045, -1.6],
  [2.75, 0.045, -0.3],
  [2.75, 0.045, 1.0],
  [2.75, 0.045, 2.3],
  [2.75, 0.045, 3.6],
];

const DROPS_PER_EMITTER = 3;

/**
 * Plumbed drip irrigation network directly joined to `valve_pipe` bottom outlet
 * `(0.219, 0.31, 0.219)`, inline YF-S201 Hall flow meter, HDPE header, and laterals.
 */
export function IrrigationRig({
  valveOpen,
  flowLpm,
  deliveredLitres,
  metalNormal = null,
}: IrrigationRigProps) {
  const rotorRef = useRef<THREE.Group>(null);
  const dropsRef = useRef<THREE.Points>(null);

  const dropPositions = useMemo(
    () => new Float32Array(EMITTER_POSITIONS.length * DROPS_PER_EMITTER * 3),
    [],
  );

  // Feathered radial moisture decal so dripper wetting blends softly into soil clumps
  const wetDecalTex = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
      g.addColorStop(0, "rgba(18, 12, 8, 0.85)");
      g.addColorStop(0.55, "rgba(24, 17, 11, 0.5)");
      g.addColorStop(1, "rgba(24, 17, 11, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => () => wetDecalTex?.dispose(), [wetDecalTex]);

  const wetScale = Math.min(1.5, 0.45 + deliveredLitres * 0.008 + (valveOpen ? 0.35 : 0));

  useFrame((_, delta) => {
    const t = performance.now() / 1000;
    if (rotorRef.current && valveOpen) {
      const spinSpeed = Math.max(4, (flowLpm || 20) * 0.45);
      rotorRef.current.rotation.z -= spinSpeed * delta;
    }
    if (dropsRef.current) {
      dropsRef.current.visible = valveOpen;
      if (valveOpen) {
        const arr = dropsRef.current.geometry.attributes.position.array as Float32Array;
        let ptr = 0;
        for (let i = 0; i < EMITTER_POSITIONS.length; i++) {
          const [ex, ey, ez] = EMITTER_POSITIONS[i];
          for (let d = 0; d < DROPS_PER_EMITTER; d++) {
            const phase = (t * 1.6 + i * 0.19 + d * 0.33) % 1;
            arr[ptr++] = ex + Math.sin(i + d) * 0.012;
            arr[ptr++] = ey - phase * 0.042;
            arr[ptr++] = ez + Math.cos(i + d) * 0.012;
          }
        }
        dropsRef.current.geometry.attributes.position.needsUpdate = true;
      }
    }
  });

  return (
    <group name="irrigation-rig">
      {/* Vertical HDPE drop pipe connecting directly to CAD valve_pipe at (0.219, 0.31, 0.219) */}
      <mesh position={[0.219, 0.18, 0.219]} castShadow>
        <cylinderGeometry args={[0.022, 0.022, 0.26, 12]} />
        <meshStandardMaterial color="#1d252a" roughness={0.42} metalness={0.18} />
      </mesh>
      {/* Compression elbow fitting at ground header level */}
      <mesh position={[0.219, 0.045, 0.219]} castShadow>
        <cylinderGeometry args={[0.032, 0.032, 0.055, 10]} />
        <meshStandardMaterial color="#2c4450" roughness={0.38} metalness={0.25} />
      </mesh>

      {/* Feeder segment along +Z to YF-S201 flow meter & distribution header */}
      <mesh position={[0.219, 0.045, 1.38]} rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.021, 0.021, 2.32, 12]} />
        <meshStandardMaterial color="#1d252a" roughness={0.44} metalness={0.15} />
      </mesh>

      {/* Inline YF-S201 Hall Flow Meter housing (brass threaded collars + glossy clear polycarbonate chamber) */}
      <group position={[0.219, 0.055, 0.72]}>
        <mesh rotation-x={Math.PI / 2} castShadow>
          <cylinderGeometry args={[0.041, 0.041, 0.11, 16]} />
          <meshStandardMaterial
            color="#20506b"
            roughness={0.12}
            metalness={0.22}
            envMapIntensity={1.45}
            transparent
            opacity={0.78}
          />
        </mesh>
        {[-0.068, 0.068].map((bz, bi) => (
          <mesh key={bi} position={[0, 0, bz]} rotation-x={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.032, 0.032, 0.026, 6]} />
            <meshStandardMaterial color="#b88d3a" metalness={0.85} roughness={0.26} normalMap={metalNormal} />
          </mesh>
        ))}
        <group ref={rotorRef}>
          {[0, Math.PI / 3, (2 * Math.PI) / 3].map((ang) => (
            <mesh key={ang} rotation-z={ang}>
              <boxGeometry args={[0.054, 0.011, 0.052]} />
              <meshStandardMaterial
                color={valveOpen ? "#5ad2f4" : "#89949b"}
                emissive={valveOpen ? "#2a9d8f" : "#000000"}
                emissiveIntensity={valveOpen ? 0.9 : 0}
              />
            </mesh>
          ))}
        </group>
      </group>

      {/* Cross-field HDPE main header with saddle tees running perpendicular along X at Z = 2.54 */}
      <mesh position={[0.475, 0.045, 2.54]} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.022, 0.022, 4.65, 12]} />
        <meshStandardMaterial color="#1d252a" roughness={0.44} metalness={0.15} />
      </mesh>

      {/* Three inter-row 16 mm drip laterals + compression take-off tees along crop beds */}
      {[-1.8, 0.95, 2.75].map((x) => (
        <group key={x}>
          <mesh position={[x, 0.045, 2.54]} rotation-z={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.03, 0.03, 0.075, 10]} />
            <meshStandardMaterial color="#2b4552" roughness={0.38} metalness={0.22} />
          </mesh>
          <mesh position={[x, 0.042, 1.0]} rotation-x={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.014, 0.014, 5.8, 10]} />
            <meshStandardMaterial color="#1a2428" roughness={0.48} metalness={0.12} />
          </mesh>
        </group>
      ))}

      {/* Barbed pressure-compensating drip emitters, anchor stakes & soft wetting decals */}
      {EMITTER_POSITIONS.map(([x, y, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, y, 0]} castShadow>
            <cylinderGeometry args={[0.02, 0.018, 0.032, 10]} />
            <meshStandardMaterial color={valveOpen ? "#e9a23b" : "#3a454d"} roughness={0.38} metalness={0.18} />
          </mesh>
          <mesh position={[0, y * 0.45, 0]}>
            <cylinderGeometry args={[0.005, 0.003, 0.045, 6]} />
            <meshStandardMaterial color="#161d21" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.029, 0]} rotation-x={-Math.PI / 2} scale={wetScale}>
            <planeGeometry args={[0.58, 0.58]} />
            <meshBasicMaterial
              map={wetDecalTex}
              transparent
              opacity={valveOpen ? 0.85 : deliveredLitres > 0 ? 0.56 : 0.25}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* Gravity-driven emitter drip droplets */}
      <points ref={dropsRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[dropPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#8fd4ff" size={0.042} sizeAttenuation transparent opacity={0.95} depthWrite={false} />
      </points>
    </group>
  );
}
