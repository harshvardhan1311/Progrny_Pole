"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useLoader } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as THREE from "three";
import { buildPoleMaterials, createPoleTextures, type PoleTextureSet } from "@/components/sim/materials";

export interface PoleModelSceneProps {
  valveOpen: boolean;
  guardActive: boolean;
  sirenOn: boolean;
  strobeOn: boolean;
  fault: string | null;
  lowBattery: boolean;
  compact?: boolean;
}

function PoleCadRig({
  textures,
  valveOpen,
  guardActive,
  sirenOn,
  strobeOn,
  fault,
  lowBattery,
}: {
  textures: PoleTextureSet;
  valveOpen: boolean;
  guardActive: boolean;
  sirenOn: boolean;
  strobeOn: boolean;
  fault: string | null;
  lowBattery: boolean;
}) {
  const gltf = useLoader(GLTFLoader, "/cad/bhumesh-pole.glb");
  const pulseRingRef = useRef<THREE.Mesh>(null);
  const valveRingRef = useRef<THREE.Mesh>(null);
  const faultRingRef = useRef<THREE.Mesh>(null);

  const { root, wheelObj, beaconMat, wheelMat, clonedMaterials } = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const poleMats = buildPoleMaterials(textures);
    const handwheelRef: { node: THREE.Object3D | null } = { node: null };

    cloned.traverse((obj) => {
      if (obj.name === "valve_handwheel") handwheelRef.node = obj;
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      switch (obj.name) {
        case "base_plate":
          obj.material = poleMats.baseMat;
          break;
        case "mast":
        case "solar_collar":
        case "beacon_bracket":
          obj.material = poleMats.metalMat;
          break;
        case "solar_frame":
        case "camera_hood":
        case "beacon_collar":
        case "valve_pipe":
          obj.material = poleMats.darkMetalMat;
          break;
        case "solar_cells":
          obj.material = poleMats.solarCellMat;
          break;
        case "lora_antenna":
          obj.material = poleMats.antennaMat;
          break;
        case "camera_body":
        case "pir_module":
          obj.material = poleMats.polyMat;
          break;
        case "camera_lens_glass":
          obj.material = poleMats.glassMat;
          break;
        case "beacon_dome":
          obj.material = poleMats.beaconMat;
          break;
        case "enclosure_shell":
          obj.material = poleMats.shellMat;
          break;
        case "enclosure_door":
          obj.material = poleMats.doorMat;
          break;
        case "enclosure_gasket":
          obj.material = poleMats.gasketMat;
          break;
        case "valve_body":
        case "valve_stem":
          obj.material = poleMats.brassMat;
          break;
        case "valve_handwheel":
          obj.material = poleMats.wheelMat;
          break;
        case "probe_left":
        case "probe_right":
          obj.material = poleMats.probeMat;
          break;
        default:
          obj.material = poleMats.polyMat;
      }
    });

    return {
      root: cloned,
      wheelObj: handwheelRef.node,
      beaconMat: poleMats.beaconMat,
      wheelMat: poleMats.wheelMat,
      clonedMaterials: poleMats.all,
    };
  }, [gltf.scene, textures]);

  // Dispose ONLY the cloned materials we own; never dispose shared GLTF geometry cached for `/sim`.
  useEffect(() => () => {
    for (const mat of clonedMaterials) mat.dispose();
  }, [clonedMaterials]);

  useEffect(() => {
    wheelMat.color.set(valveOpen ? "#0284c7" : "#b83a24");
  }, [wheelMat, valveOpen]);

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    if (wheelObj && valveOpen) {
      wheelObj.rotation.y += Math.min(delta, 0.1) * 3.2;
    }

    const activeBeacon = strobeOn || guardActive || lowBattery || Boolean(fault && fault !== "none");
    if (activeBeacon) {
      const flash = 0.5 + 0.5 * Math.sin(t * (strobeOn ? 11 : 4));
      beaconMat.emissive.set(fault && fault !== "none" ? "#c83e2b" : strobeOn ? "#f59e0b" : "#ef4444");
      beaconMat.emissiveIntensity = 0.35 + flash * 1.4;
    } else {
      beaconMat.emissive.set("#25b487");
      beaconMat.emissiveIntensity = 0.35 + 0.15 * Math.sin(t * 2);
    }

    if (pulseRingRef.current) {
      const phase = (t * 0.9) % 1;
      const scale = 1 + phase * 1.9;
      pulseRingRef.current.scale.set(scale, scale, 1);
      const mat = pulseRingRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = sirenOn || guardActive ? (1 - phase) * 0.55 : 0;
    }

    if (valveRingRef.current) {
      valveRingRef.current.visible = valveOpen;
      const s = 1 + 0.12 * Math.sin(t * 5);
      valveRingRef.current.scale.set(s, s, 1);
    }

    if (faultRingRef.current) {
      faultRingRef.current.visible = Boolean(fault && fault !== "none");
      faultRingRef.current.rotation.z = t * 0.8;
    }
  });

  return (
    <group position={[0, -1.08, 0]}>
      <primitive object={root} />
      <mesh ref={pulseRingRef} position={[0, 1.35, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.28, 0.34, 32]} />
        <meshBasicMaterial color="#d97706" transparent opacity={0} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={valveRingRef} position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.38, 0.48, 36]} />
        <meshBasicMaterial color="#0284c7" transparent opacity={0.62} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={faultRingRef} position={[0, 1.15, 0]} rotation={[Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.35, 0.4, 24]} />
        <meshBasicMaterial color="#c83e2b" transparent opacity={0.75} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function GuardNilgaiVisitor({ textures, active }: { textures: PoleTextureSet; active: boolean }) {
  const gltf = useLoader(GLTFLoader, "/cad/nilgai.glb");
  const groupRef = useRef<THREE.Group>(null);

  const { root, coatMat } = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const mat = new THREE.MeshStandardMaterial({
      map: textures.nilgaiCoatMap ?? null,
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.04,
    });
    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.material = mat;
        obj.castShadow = true;
      }
    });
    return { root: cloned, coatMat: mat };
  }, [gltf.scene, textures.nilgaiCoatMap]);

  useEffect(() => () => coatMat.dispose(), [coatMat]);

  useFrame(({ clock }) => {
    if (!groupRef.current || !active) return;
    const t = clock.elapsedTime;
    groupRef.current.position.z = 1.55 + Math.sin(t * 1.4) * 0.25;
    groupRef.current.rotation.y = Math.PI + Math.sin(t * 0.8) * 0.22;
  });

  if (!active) return null;

  return (
    <group ref={groupRef} position={[0.45, -1.08, 1.55]} rotation={[0, Math.PI, 0]} scale={[0.72, 0.72, 0.72]}>
      <primitive object={root} />
    </group>
  );
}

export default function PoleModelScene({
  valveOpen,
  guardActive,
  sirenOn,
  strobeOn,
  fault,
  lowBattery,
  compact,
}: PoleModelSceneProps) {
  const textures = useMemo(() => createPoleTextures(), []);
  useEffect(() => () => textures.dispose(), [textures]);

  const showIntruder = guardActive || sirenOn || strobeOn;

  return (
    <Canvas
      shadows
      dpr={[1, 1.5]}
      camera={{ position: compact ? [2.25, 0.95, 2.75] : [2.45, 1.05, 3.05], fov: 42 }}
    >
      <color attach="background" args={["#edf4ef"]} />
      <ambientLight intensity={0.85} />
      <directionalLight position={[3.5, 5, 3]} intensity={1.35} castShadow />
      <directionalLight position={[-3, 2.5, -2]} intensity={0.45} color="#dbeafe" />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.09, 0]} receiveShadow>
        <circleGeometry args={[2.6, 40]} />
        <meshStandardMaterial color="#d2ded7" roughness={0.94} />
      </mesh>
      <gridHelper args={[4.4, 12, "#8ca396", "#c6d5cc"]} position={[0, -1.08, 0]} />

      <Suspense fallback={null}>
        <PoleCadRig
          textures={textures}
          valveOpen={valveOpen}
          guardActive={guardActive}
          sirenOn={sirenOn}
          strobeOn={strobeOn}
          fault={fault}
          lowBattery={lowBattery}
        />
      </Suspense>

      <Suspense fallback={null}>
        <GuardNilgaiVisitor textures={textures} active={showIntruder} />
      </Suspense>

      <OrbitControls
        enablePan={false}
        target={[0, 0.22, 0]}
        autoRotate={!showIntruder}
        autoRotateSpeed={0.9}
        minDistance={1.4}
        maxDistance={6.0}
      />
    </Canvas>
  );
}
