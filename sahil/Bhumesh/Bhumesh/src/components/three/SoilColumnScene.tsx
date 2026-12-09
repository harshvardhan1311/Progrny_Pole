"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { Crop } from "@/lib/types";

export interface SoilColumnSceneProps {
  crop: Crop;
  rootZoneMm: number;
  storedFrac: number;
  madFrac: number;
  shouldIrrigate: boolean;
  valveOpen: boolean;
  soil15Pct: number | null;
  soil45Pct: number | null;
}

const CROP_STALK: Record<Crop, string> = {
  wheat: "#4f8c45",
  mustard: "#eab308",
  paddy: "#14b8a6",
};

function makeDepthBadgeTexture(text: string, accent: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 56;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.beginPath();
  ctx.roundRect(6, 6, 148, 44, 10);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = "#0e1f18";
  ctx.font = "bold 24px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 80, 29);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function DropletStream({ active }: { active: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const offsets = useMemo(() => [0, 0.25, 0.5, 0.75], []);

  useFrame(({ clock }) => {
    if (!groupRef.current || !active) return;
    const t = clock.elapsedTime;
    groupRef.current.children.forEach((child, i) => {
      const p = (t * 0.85 + offsets[i]) % 1;
      child.position.y = 1.18 - p * 1.45;
    });
  });

  if (!active) return null;

  return (
    <group ref={groupRef}>
      {offsets.map((offset, idx) => (
        <mesh key={offset} position={[(idx - 1.5) * 0.24, 0.5, 0.22]}>
          <sphereGeometry args={[0.048, 10, 10]} />
          <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.8} />
        </mesh>
      ))}
    </group>
  );
}

export default function SoilColumnScene({
  crop,
  rootZoneMm,
  storedFrac,
  madFrac,
  shouldIrrigate,
  valveOpen,
  soil15Pct,
  soil45Pct,
}: SoilColumnSceneProps) {
  const colHeight = Math.max(1.25, Math.min(1.85, (rootZoneMm / 600) * 1.65));
  const halfH = colHeight / 2;
  const clampedStored = Math.max(0.06, Math.min(1, storedFrac));
  const clampedMad = Math.max(0.08, Math.min(0.95, madFrac));
  const waterH = Math.max(0.08, clampedStored * colHeight);
  const waterY = -halfH + waterH / 2;
  const madY = -halfH + clampedMad * colHeight;

  const probe15Y = halfH - Math.min(0.88, 150 / Math.max(250, rootZoneMm)) * colHeight;
  const probe45Y = halfH - Math.min(0.92, 450 / Math.max(250, rootZoneMm)) * colHeight;

  const { topTex, subTex, label15Tex, label45Tex } = useMemo(() => {
    const loader = typeof document !== "undefined" ? new THREE.TextureLoader() : null;
    const top = loader?.load("/textures/soil-top-albedo.png") ?? null;
    const sub = loader?.load("/textures/soil-sub-albedo.png") ?? null;
    if (top) top.colorSpace = THREE.SRGBColorSpace;
    if (sub) sub.colorSpace = THREE.SRGBColorSpace;
    return {
      topTex: top,
      subTex: sub,
      label15Tex: makeDepthBadgeTexture("15 cm", "#0284c7"),
      label45Tex: makeDepthBadgeTexture("45 cm", "#0b6e4f"),
    };
  }, []);

  useEffect(() => () => {
    topTex?.dispose();
    subTex?.dispose();
    label15Tex?.dispose();
    label45Tex?.dispose();
  }, [topTex, subTex, label15Tex, label45Tex]);

  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [2.2, 0.9, 2.4], fov: 38 }}>
      <color attach="background" args={["#edf4ef"]} />
      <hemisphereLight args={["#ffffff", "#d8e6dd", 1.25]} />
      <directionalLight position={[4, 6, 3]} intensity={1.55} />
      <directionalLight position={[-3, 2, -2]} intensity={0.65} color="#f0f9ff" />

      {/* Vibrant canopy turf deck + topsoil cap */}
      <mesh position={[0, halfH + 0.09, 0]}>
        <boxGeometry args={[1.44, 0.05, 1.14]} />
        <meshStandardMaterial color="#4e8f48" roughness={0.78} />
      </mesh>
      <mesh position={[0, halfH + 0.02, 0]}>
        <boxGeometry args={[1.42, 0.1, 1.12]} />
        <meshStandardMaterial color="#8f6b47" map={topTex} roughness={0.88} />
      </mesh>

      {/* Stylized crop tufts on topsoil */}
      {[-0.4, 0, 0.4].map((x) => (
        <mesh key={x} position={[x, halfH + 0.3, 0]}>
          <coneGeometry args={[0.095, 0.38, 7]} />
          <meshStandardMaterial color={CROP_STALK[crop]} roughness={0.72} />
        </mesh>
      ))}

      {/* Translucent cutaway soil profile prism */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[1.4, colHeight, 1.1]} />
        <meshStandardMaterial
          color="#a6805b"
          map={subTex}
          transparent
          opacity={0.44}
          roughness={0.85}
          depthWrite={false}
        />
      </mesh>

      {/* Luminous root-zone moisture saturation column */}
      <mesh position={[0, waterY, 0]}>
        <boxGeometry args={[1.32, waterH, 1.02]} />
        <meshStandardMaterial
          color={shouldIrrigate ? "#f59e0b" : "#0ea5e9"}
          emissive={shouldIrrigate ? "#d97706" : "#0284c7"}
          emissiveIntensity={0.42}
          transparent
          opacity={0.62}
        />
      </mesh>

      {/* MAD Threshold cutoff rim */}
      <mesh position={[0, madY, 0]}>
        <boxGeometry args={[1.48, 0.032, 1.18]} />
        <meshStandardMaterial
          color={shouldIrrigate ? "#ef4444" : "#22c55e"}
          emissive={shouldIrrigate ? "#c83e2b" : "#16a34a"}
          emissiveIntensity={0.65}
        />
      </mesh>

      {/* 15 cm and 45 cm capacitance sensor rods + WebGL sprites */}
      <group position={[-0.78, probe15Y, 0.15]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.028, 0.028, 0.5, 12]} />
          <meshStandardMaterial color="#f1f5f9" metalness={0.85} roughness={0.18} />
        </mesh>
        <mesh position={[0.25, 0, 0]}>
          <sphereGeometry args={[0.05, 10, 10]} />
          <meshStandardMaterial
            color={soil15Pct !== null ? "#38bdf8" : "#94a3b8"}
            emissive={soil15Pct !== null ? "#0284c7" : "#475569"}
            emissiveIntensity={0.95}
          />
        </mesh>
        {label15Tex && (
          <sprite position={[-0.25, 0.1, 0.1]} scale={[0.52, 0.19, 1]}>
            <spriteMaterial map={label15Tex} transparent depthWrite={false} />
          </sprite>
        )}
      </group>

      <group position={[-0.78, probe45Y, -0.15]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.028, 0.028, 0.5, 12]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.18} />
        </mesh>
        <mesh position={[0.25, 0, 0]}>
          <sphereGeometry args={[0.05, 10, 10]} />
          <meshStandardMaterial
            color={soil45Pct !== null ? "#34d399" : "#94a3b8"}
            emissive={soil45Pct !== null ? "#0b6e4f" : "#475569"}
            emissiveIntensity={0.95}
          />
        </mesh>
        {label45Tex && (
          <sprite position={[-0.25, -0.1, -0.1]} scale={[0.52, 0.19, 1]}>
            <spriteMaterial map={label45Tex} transparent depthWrite={false} />
          </sprite>
        )}
      </group>

      <DropletStream active={valveOpen} />

      <OrbitControls enablePan={false} minDistance={1.9} maxDistance={4.2} />
    </Canvas>
  );
}
