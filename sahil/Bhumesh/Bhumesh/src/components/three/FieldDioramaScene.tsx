"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { Crop, FieldSnapshot, Plot } from "@/lib/types";
import { buildPlume, computeDecisions } from "@/lib/engine";
import type { MapMode } from "@/components/FieldMap";

export interface FieldDioramaSceneProps {
  snapshot: FieldSnapshot;
  mode: MapMode;
  selectedPlotId: string | null;
  onSelectPlot?: (id: string) => void;
}

const CROP_COLORS: Record<Crop, string> = {
  wheat: "#2f855a",
  mustard: "#eab308",
  paddy: "#0d9488",
};

function toWorld(x: number, y: number): [number, number] {
  return [(x - 500) / 100, (y - 500) / 100];
}

function makeLabelTexture(text: string, selected: boolean): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = selected ? "#0b6e4f" : "rgba(255,255,255,0.92)";
  ctx.beginPath();
  ctx.roundRect(12, 12, 232, 56, 14);
  ctx.fill();
  ctx.strokeStyle = selected ? "#07281e" : "#b8c7be";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = selected ? "#ffffff" : "#0e1f18";
  ctx.font = "bold 30px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 41);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function ParcelPad({
  plot,
  selected,
  irrigating,
  inPlume,
  onSelect,
}: {
  plot: Plot;
  selected: boolean;
  irrigating: boolean;
  inPlume: boolean;
  onSelect?: (id: string) => void;
}) {
  const geo = useMemo(() => {
    const shape = new THREE.Shape();
    plot.polygon.forEach((pt, idx) => {
      const [wx, wz] = toWorld(pt.x, pt.y);
      if (idx === 0) shape.moveTo(wx, -wz);
      else shape.lineTo(wx, -wz);
    });
    shape.closePath();
    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: selected ? 0.24 : 0.16,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    extrude.rotateX(-Math.PI / 2);
    return extrude;
  }, [plot.polygon, selected]);

  const labelTex = useMemo(
    () => makeLabelTexture(plot.name.split(" · ")[0], selected),
    [plot.name, selected],
  );

  useEffect(() => () => {
    geo.dispose();
  }, [geo]);

  useEffect(() => () => {
    labelTex?.dispose();
  }, [labelTex]);

  const [cx, cz] = toWorld(plot.centroid.x, plot.centroid.y);
  const beaconColor = inPlume ? "#c83e2b" : irrigating ? "#d97706" : "#25b487";

  return (
    <group>
      <mesh
        geometry={geo}
        receiveShadow
        castShadow
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(plot.id);
        }}
      >
        <meshStandardMaterial
          color={selected ? "#1fa672" : CROP_COLORS[plot.crop]}
          roughness={0.72}
          metalness={0.05}
          emissive={selected ? "#0b6e4f" : inPlume ? "#7f1d1d" : "#000000"}
          emissiveIntensity={selected ? 0.22 : inPlume ? 0.22 : 0}
        />
      </mesh>
      <group position={[cx, selected ? 0.27 : 0.19, cz]}>
        <mesh position={[0, 0.35, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.05, 0.72, 10]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.74, 0]}>
          <sphereGeometry args={[0.09, 12, 12]} />
          <meshStandardMaterial
            color={beaconColor}
            emissive={beaconColor}
            emissiveIntensity={selected ? 1.4 : 0.85}
          />
        </mesh>
        {labelTex && (
          <sprite position={[0, 1.12, 0]} scale={[1.15, 0.36, 1]}>
            <spriteMaterial map={labelTex} transparent depthWrite={false} />
          </sprite>
        )}
      </group>
    </group>
  );
}

function JammuCanalRibbon() {
  const { tubeGeo, waterMat } = useMemo(() => {
    const pts = [
      new THREE.Vector3(-5.2, 0.05, 2.42),
      new THREE.Vector3(-1.6, 0.05, 2.6),
      new THREE.Vector3(0.2, 0.05, 2.06),
      new THREE.Vector3(3.6, 0.05, 1.9),
      new THREE.Vector3(5.2, 0.05, 1.46),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 36, 0.1, 8, false);
    geo.scale(1, 0.25, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: "#0ea5e9",
      roughness: 0.16,
      metalness: 0.25,
      emissive: "#0284c7",
      emissiveIntensity: 0.25,
    });
    return { tubeGeo: geo, waterMat: mat };
  }, []);

  useEffect(() => () => {
    tubeGeo.dispose();
    waterMat.dispose();
  }, [tubeGeo, waterMat]);

  useFrame(({ clock }) => {
    waterMat.emissiveIntensity = 0.2 + 0.08 * Math.sin(clock.elapsedTime * 1.6);
  });

  return <mesh geometry={tubeGeo} material={waterMat} />;
}

function PlumeCone({
  plume,
  mode,
}: {
  plume: ReturnType<typeof buildPlume>;
  mode: MapMode;
}) {
  const pulseRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (pulseRef.current) {
      const mat = pulseRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.22 + 0.08 * Math.sin(clock.elapsedTime * 2.1);
    }
  });

  if (!plume) return null;
  const e = plume.alert.ellipse;
  const [ecx, ecz] = toWorld(e.cx, e.cy);
  const [scx, scz] = toWorld(e.sourceX, e.sourceY);

  return (
    <group>
      {(mode === "circle" || mode === "both") && (
        <mesh position={[scx, 0.04, scz]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.4, 2.5, 48]} />
          <meshBasicMaterial color="#0284c7" transparent opacity={0.45} side={THREE.DoubleSide} />
        </mesh>
      )}
      {(mode === "plume" || mode === "both") && (
        <mesh
          ref={pulseRef}
          position={[ecx, 0.07, ecz]}
          rotation={[-Math.PI / 2, 0, -(e.rotationDeg * Math.PI) / 180]}
          scale={[e.rx / 100, e.ry / 100, 1]}
        >
          <circleGeometry args={[1, 48]} />
          <meshBasicMaterial color="#c83e2b" transparent opacity={0.28} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

export default function FieldDioramaScene({
  snapshot,
  mode,
  selectedPlotId,
  onSelectPlot,
}: FieldDioramaSceneProps) {
  const plume = useMemo(
    () =>
      buildPlume({
        plots: snapshot.plots,
        farms: snapshot.farms,
        weather: snapshot.weather,
        diagnoses: snapshot.diagnoses,
      }),
    [snapshot.plots, snapshot.farms, snapshot.weather, snapshot.diagnoses],
  );
  const decisions = useMemo(
    () => computeDecisions(snapshot.plots, snapshot.poles, snapshot.latest, snapshot.weather),
    [snapshot.plots, snapshot.poles, snapshot.latest, snapshot.weather],
  );
  const plumeSet = new Set(plume?.plumeAffectedIds ?? []);

  return (
    <Canvas shadows dpr={[1, 1.5]} camera={{ position: [5.4, 5.2, 5.8], fov: 42 }}>
      <color attach="background" args={["#e6f0ea"]} />
      <hemisphereLight args={["#ffffff", "#c4d9cc", 1.15]} />
      <directionalLight position={[6, 11, 5]} intensity={1.3} castShadow />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[11, 11]} />
        <meshStandardMaterial color="#cfe0d5" roughness={0.92} />
      </mesh>
      <gridHelper args={[10, 10, "#85a191", "#bfd2c7"]} position={[0, 0.005, 0]} />

      <JammuCanalRibbon />
      <PlumeCone plume={plume} mode={mode} />

      <mesh position={[0, 0.02, -3.32]} rotation={[-Math.PI / 2, 0, 0.05]}>
        <planeGeometry args={[10.6, 0.18]} />
        <meshStandardMaterial color="#7d8f85" roughness={0.88} />
      </mesh>

      {snapshot.farms.map((farm) => {
        const [fx, fz] = toWorld(farm.point.x, farm.point.y);
        const side = Math.max(0.45, Math.min(0.85, Math.sqrt(farm.areaHa) * 1.4));
        return (
          <mesh key={farm.id} position={[fx, 0.05, fz]} receiveShadow>
            <boxGeometry args={[side, 0.08, side]} />
            <meshStandardMaterial color="#b0c4b7" roughness={0.85} />
          </mesh>
        );
      })}

      {snapshot.plots.map((plot) => {
        const d = decisions.find((row) => row.plotId === plot.id);
        return (
          <ParcelPad
            key={plot.id}
            plot={plot}
            selected={plot.id === selectedPlotId}
            irrigating={Boolean(d?.shouldIrrigate)}
            inPlume={plumeSet.has(plot.id)}
            onSelect={onSelectPlot}
          />
        );
      })}

      <OrbitControls
        enablePan
        enableZoom
        maxPolarAngle={Math.PI / 2 - 0.1}
        minDistance={3.8}
        maxDistance={14}
      />
    </Canvas>
  );
}
