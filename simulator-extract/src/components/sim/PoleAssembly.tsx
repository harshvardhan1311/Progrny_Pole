"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as THREE from "three";
import {
  CAD_HOTSPOTS,
  CAMERA_FOV_HEIGHT,
  CAMERA_FOV_ROTATION_X,
  CAMERA_LENS_ORIGIN,
  CAMERA_QUADRAT_CENTER,
  PIR_ARC_RAD,
  PIR_FAN_ROTATION_Z,
  PIR_ORIGIN,
  PIR_RADIUS,
  type FaultKind,
  type HotspotId,
} from "./simModel";
import { buildPoleMaterials, type PoleTextureSet } from "./materials";
import { PoleInternals } from "./PoleInternals";

export interface PoleAssemblyProps {
  textures: PoleTextureSet;
  cutaway: boolean;
  xray: boolean;
  valveOpen: boolean;
  active: boolean;
  armed: boolean;
  pattern: string | null;
  solarWatts: number;
  batterySocPct: number | null;
  lowBattery: boolean;
  sensor45Failed: boolean;
  fault: FaultKind;
  readingSeq: number;
  scanPulseAt: number;
  inspectHotspots: boolean;
  selectedHotspot: HotspotId | null;
  onSelectHotspot: (id: HotspotId) => void;
}

export function PoleAssembly({
  textures,
  cutaway,
  xray,
  valveOpen,
  active,
  armed,
  pattern,
  solarWatts,
  batterySocPct,
  lowBattery,
  sensor45Failed,
  fault,
  readingSeq,
  scanPulseAt,
  inspectHotspots,
  selectedHotspot,
  onSelectHotspot,
}: PoleAssemblyProps) {
  const gltf = useLoader(GLTFLoader, "/cad/bhumesh-pole.glb");

  const doorHingeRef = useRef<THREE.Group>(null);
  const beaconMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const strobeLightRef = useRef<THREE.PointLight>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const acousticRingRef = useRef<THREE.Mesh>(null);
  const rfWaveRef = useRef<THREE.Mesh>(null);
  const pirMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const cameraScanMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const reticleMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const wheelNodeRef = useRef<THREE.Object3D | null>(null);
  const wheelMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const shellMeshesRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const txPulseRef = useRef<number>(Date.now());
  const lastSeqRef = useRef<number>(readingSeq);

  useEffect(() => {
    if (readingSeq !== lastSeqRef.current) {
      lastSeqRef.current = readingSeq;
      txPulseRef.current = Date.now();
    }
  }, [readingSeq]);

  const { root, wheelObj, doorObj, clonedMaterials, gasketMat, metalMat, darkMat, brassMat, beaconMat, wheelMat, shells } =
    useMemo(() => {
      const cloned = gltf.scene.clone(true);
      const poleMats = buildPoleMaterials(textures);
      const nextShells: THREE.MeshStandardMaterial[] = [poleMats.shellMat, poleMats.doorMat];
      let handwheel: THREE.Object3D | null = null;
      let door: THREE.Object3D | null = null;

      cloned.traverse((obj) => {
        if (obj.name === "valve_handwheel") handwheel = obj;
        if (obj.name === "enclosure_door") door = obj;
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
        wheelObj: handwheel,
        doorObj: door,
        clonedMaterials: poleMats.all,
        gasketMat: poleMats.gasketMat,
        metalMat: poleMats.metalMat,
        darkMat: poleMats.darkMetalMat,
        brassMat: poleMats.brassMat,
        beaconMat: poleMats.beaconMat,
        wheelMat: poleMats.wheelMat,
        shells: nextShells,
      };
    }, [gltf.scene, textures]);

  useEffect(() => {
    beaconMatRef.current = beaconMat;
    wheelMatRef.current = wheelMat;
    shellMeshesRef.current = shells;
    wheelNodeRef.current = wheelObj;
  }, [beaconMat, wheelMat, shells, wheelObj]);

  useEffect(() => {
    if (wheelMatRef.current) {
      wheelMatRef.current.color.set(valveOpen ? "#e9a23b" : "#b83a24");
    }
  }, [valveOpen]);

  useEffect(() => {
    for (const mat of shellMeshesRef.current) {
      mat.transparent = xray;
      mat.opacity = xray ? 0.25 : 1;
      mat.depthWrite = !xray;
      mat.needsUpdate = true;
    }
  }, [xray]);

  useEffect(() => {
    return () => {
      for (const m of clonedMaterials) m.dispose();
    };
  }, [clonedMaterials]);

  useFrame((_, delta) => {
    const t = performance.now() / 1000;
    const freqHz = pattern?.startsWith("P3") ? 2.1 : pattern?.startsWith("P2") ? 1.6 : 1.2;
    const pulse = active ? (Math.sin(t * Math.PI * 2 * freqHz) > 0 ? 1 : 0) : 0;

    if (beaconMatRef.current) {
      beaconMatRef.current.emissiveIntensity = active ? 0.8 + pulse * 6.5 : 0.12;
    }
    if (strobeLightRef.current) {
      strobeLightRef.current.intensity = active ? pulse * 24 : 0;
    }
    if (beamRef.current) {
      beamRef.current.visible = active;
      beamRef.current.rotation.y += delta * 6.2;
    }
    if (acousticRingRef.current) {
      const cycle = active ? ((t * freqHz) % 1) : 1;
      acousticRingRef.current.scale.setScalar(active ? 1 + cycle * 4.2 : 0.001);
      (acousticRingRef.current.material as THREE.MeshBasicMaterial).opacity = active ? 0.58 * (1 - cycle) : 0;
    }

    // Handwheel axial rotation (color updated in useEffect([valveOpen]) to avoid per-frame traverse)
    const hw = wheelObj ?? wheelNodeRef.current;
    if (hw) {
      const targetRot = valveOpen ? Math.PI / 2 : 0;
      hw.rotation.y += (targetRot - hw.rotation.y) * Math.min(1, delta * 9);
    }

    // Hinged enclosure front door swing
    if (doorHingeRef.current && doorObj) {
      const goal = cutaway ? -1.9 : 0;
      doorHingeRef.current.rotation.y += (goal - doorHingeRef.current.rotation.y) * Math.min(1, delta * 7);
    }

    // Forward +Z PIR cone opacity
    if (pirMatRef.current) {
      pirMatRef.current.opacity = active ? 0.2 : armed ? 0.085 : 0.025;
    }

    // Leaf scan optical flash (< 1.6 s) & quadrat tint without render-time Date.now()
    const scanAge = Date.now() - scanPulseAt;
    if (cameraScanMatRef.current) {
      const flashing = scanPulseAt > 0 && scanAge < 1600;
      cameraScanMatRef.current.opacity = flashing ? 0.24 * (1 - scanAge / 1600) : 0.045;
      cameraScanMatRef.current.color.set(flashing ? "#38d9a9" : "#5fb2d9");
    }
    if (reticleMatRef.current) {
      reticleMatRef.current.color.set(scanPulseAt > 0 && scanAge < 2500 ? "#38d9a9" : "#67b7dc");
    }

    // LoRa RF wave pulse from antenna tip
    if (rfWaveRef.current) {
      const ageSec = (Date.now() - txPulseRef.current) / 1000;
      const showWave = ageSec < 1.35 && fault !== "gateway-offline";
      rfWaveRef.current.visible = showWave;
      if (showWave) {
        const p = ageSec / 1.35;
        rfWaveRef.current.scale.setScalar(1 + p * 8.5);
        (rfWaveRef.current.material as THREE.MeshBasicMaterial).opacity = 0.65 * (1 - p);
      }
    }
  });

  // Extract enclosure_door cleanly onto a real cabinet left-edge hinge at (-0.29, 0, 0.276)
  useEffect(() => {
    const door = root.getObjectByName("enclosure_door");
    const hinge = doorHingeRef.current;
    if (!door || !hinge || door.parent === hinge) return;
    door.position.set(0.29, 0, -0.276);
    hinge.add(door);
    return () => {
      if (door.parent === hinge) hinge.remove(door);
    };
  }, [root]);

  return (
    <group name="pole-assembly">
      <primitive object={root} />

      {/* Left-hinged IP65 enclosure door pivot */}
      <group ref={doorHingeRef} position={[-0.29, 0, 0.276]} />

      {/* Detailed PCB electronics inside the CAD box */}
      <PoleInternals
        pcbMap={textures.pcbMap}
        metalNormal={textures.metalNormal}
        metalRough={textures.metalRough}
        inspecting={cutaway || xray}
        solarWatts={solarWatts}
        batterySocPct={batterySocPct}
        lowBattery={lowBattery}
        valveOpen={valveOpen}
        readingSeq={readingSeq}
        fault={fault}
      />

      {/* EPDM IP65 enclosure door gasket rim, hinge knuckles & cam latch */}
      <group name="enclosure-hardware">
        {[
          [0, 1.515, 0.27, 0.58, 0.012, 0.01],
          [0, 1.105, 0.27, 0.58, 0.012, 0.01],
          [-0.285, 1.31, 0.27, 0.012, 0.42, 0.01],
          [0.285, 1.31, 0.27, 0.012, 0.42, 0.01],
        ].map(([x, y, z, w, h, d], idx) => (
          <mesh key={idx} position={[x, y, z]} material={gasketMat}>
            <boxGeometry args={[w, h, d]} />
          </mesh>
        ))}
        {/* Stainless hinge pins & right cam strike latch */}
        {[1.18, 1.44].map((hy, hi) => (
          <mesh key={hi} position={[-0.292, hy, 0.276]} material={metalMat}>
            <cylinderGeometry args={[0.008, 0.008, 0.036, 8]} />
          </mesh>
        ))}
        <mesh position={[0.275, 1.31, 0.272]} material={metalMat}>
          <boxGeometry args={[0.014, 0.044, 0.014]} />
        </mesh>

        {/* Concrete base plinth stainless anchor bolts */}
        {[
          [-0.23, 0.038, -0.23],
          [0.23, 0.038, -0.23],
          [-0.23, 0.038, 0.23],
          [0.23, 0.038, 0.23],
        ].map(([bx, by, bz], bi) => (
          <mesh key={bi} position={[bx, by, bz]} material={metalMat} castShadow>
            <cylinderGeometry args={[0.013, 0.013, 0.024, 6]} />
          </mesh>
        ))}

        {/* Under-panel PV junction box & MC4 flex conduit down into mast clamp */}
        <mesh position={[0, 2.34, -0.05]} material={darkMat} castShadow>
          <boxGeometry args={[0.14, 0.045, 0.11]} />
        </mesh>

        {/* Brass solenoid union nuts & strainer collar on outlet riser */}
        <mesh position={[0.219, 0.312, 0.219]} material={brassMat} castShadow>
          <cylinderGeometry args={[0.032, 0.032, 0.026, 6]} />
        </mesh>
      </group>

      {/* Active sensor-fail fault beacon on deep 45 cm probe */}
      {sensor45Failed && (
        <mesh position={[0.08, -0.22, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.055, 0.012, 8, 20]} />
          <meshStandardMaterial color="#e04836" emissive="#e04836" emissiveIntensity={2.2} />
        </mesh>
      )}

      {/* Strobe PointLight, dual sweeping volumetric beam & acoustic ring */}
      <group position={[0.23, 2.06, 0.09]}>
        <pointLight
          ref={strobeLightRef}
          visible={active}
          position={[0, 0.08, 0]}
          color="#ffbe55"
          intensity={0}
          distance={11}
          decay={2}
        />
        <mesh ref={beamRef} visible={false} position={[0, 0.02, 0]}>
          <cylinderGeometry args={[0.04, 1.4, 2.2, 16, 1, true]} />
          <meshBasicMaterial
            color="#ffd17a"
            transparent
            opacity={0.14}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh ref={acousticRingRef} position={[0, 0.04, 0]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.14, 0.19, 32]} />
          <meshBasicMaterial color="#f6d9a8" transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      </group>

      {/* LoRa RF transmission wave expanding from whip antenna tip */}
      <mesh ref={rfWaveRef} position={[0.078, 2.52, -0.078]} rotation-x={-Math.PI / 2} visible={false}>
        <ringGeometry args={[0.07, 0.11, 28]} />
        <meshBasicMaterial color="#4fd1c5" transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>

      {/* Forward +Z Camera optical FOV cone onto the canopy inspection quadrat */}
      <group position={CAMERA_LENS_ORIGIN} rotation-x={CAMERA_FOV_ROTATION_X}>
        <mesh position={[0, -CAMERA_FOV_HEIGHT / 2, 0]}>
          <coneGeometry args={[0.72, CAMERA_FOV_HEIGHT, 4, 1, true]} />
          <meshBasicMaterial
            ref={cameraScanMatRef}
            color="#5fb2d9"
            transparent
            opacity={0.045}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>
      {/* Ground leaf-inspection quadrat reticle */}
      <mesh position={CAMERA_QUADRAT_CENTER} rotation-x={-Math.PI / 2} rotation-z={Math.PI / 4}>
        <ringGeometry args={[0.56, 0.6, 4]} />
        <meshBasicMaterial ref={reticleMatRef} color="#67b7dc" transparent opacity={0.45} depthWrite={false} />
      </mesh>

      {/* Forward +Z PIR Motion Detection Fan (aligned strictly with CAD camera + PIR head) */}
      <group position={PIR_ORIGIN}>
        <mesh rotation-x={-Math.PI / 2} rotation-z={PIR_FAN_ROTATION_Z}>
          <circleGeometry args={[PIR_RADIUS, 36, 0, PIR_ARC_RAD]} />
          <meshBasicMaterial
            ref={pirMatRef}
            color={active ? "#f09c2b" : armed ? "#52b788" : "#9aa396"}
            transparent
            opacity={0.04}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Clickable 3D hardware callout pins */}
      {inspectHotspots &&
        CAD_HOTSPOTS.map((hs, idx) => {
          const isSelected = selectedHotspot === hs.id;
          return (
            <Html key={hs.id} position={hs.pin} center distanceFactor={6.5} zIndexRange={[1, 9]}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectHotspot(hs.id);
                }}
                aria-label={`Inspect ${hs.title}`}
                className={`flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 text-[10px] font-bold shadow-lg transition-transform hover:scale-110 ${
                  isSelected
                    ? "border-[#fff5df] bg-[#e9a23b] text-[#142a21] scale-110"
                    : "border-white/50 bg-[#0b1f19]/90 text-[#f6f1e7]"
                }`}
              >
                {idx + 1}
              </button>
            </Html>
          );
        })}
    </group>
  );
}
