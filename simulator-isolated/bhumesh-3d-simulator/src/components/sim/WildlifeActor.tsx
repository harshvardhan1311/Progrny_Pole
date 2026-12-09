"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as THREE from "three";
import {
  ANIMAL_FAR as ANIMAL_FAR_TUPLE,
  ANIMAL_NEAR as ANIMAL_NEAR_TUPLE,
  ANIMAL_START as ANIMAL_START_TUPLE,
  furrowTerrainHeight,
  nextWildlifePhase,
  shouldResetAnimalOnPhase,
  wildlifeApproachYaw,
  type AnimalPhase,
} from "./simModel";

export interface WildlifeActorProps {
  phase: AnimalPhase;
  armed: boolean;
  active: boolean;
  coatMap?: THREE.Texture | null;
  onEnteredPir: () => boolean;
  onArrived: () => void;
  onGone: () => void;
}

/* Forward +Z approach directly inside the camera & PIR beam sector */
const ANIMAL_START = new THREE.Vector3(...ANIMAL_START_TUPLE);
const ANIMAL_NEAR = new THREE.Vector3(...ANIMAL_NEAR_TUPLE);
const ANIMAL_FAR = new THREE.Vector3(...ANIMAL_FAR_TUPLE);

/**
 * Grounded sculpted anatomical nilgai (Boselaphus tragocamelus) loaded from
 * `/cad/nilgai.glb` with articulated 4-leg diagonal gait and grazing neck rig.
 */
export function WildlifeActor({
  phase,
  armed,
  active,
  coatMap = null,
  onEnteredPir,
  onArrived,
  onGone,
}: WildlifeActorProps) {
  const gltf = useLoader(GLTFLoader, "/cad/nilgai.glb");

  const groupRef = useRef<THREE.Group>(null);
  const distVecRef = useRef(new THREE.Vector3());
  const pirFiredRef = useRef(false);
  const arrivedRef = useRef(false);
  const goneRef = useRef(false);

  const { root, parts, coatMat } = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const mat = new THREE.MeshStandardMaterial({
      map: coatMap ?? null,
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.15,
    });
    const rigs: {
      neckHead: THREE.Object3D | null;
      legFl: THREE.Object3D | null;
      legFr: THREE.Object3D | null;
      legBl: THREE.Object3D | null;
      legBr: THREE.Object3D | null;
      tail: THREE.Object3D | null;
    } = {
      neckHead: null,
      legFl: null,
      legFr: null,
      legBl: null,
      legBr: null,
      tail: null,
    };

    cloned.traverse((obj) => {
      if (obj.name === "neck_head") rigs.neckHead = obj;
      if (obj.name === "leg_fl") rigs.legFl = obj;
      if (obj.name === "leg_fr") rigs.legFr = obj;
      if (obj.name === "leg_bl") rigs.legBl = obj;
      if (obj.name === "leg_br") rigs.legBr = obj;
      if (obj.name === "tail") rigs.tail = obj;
      if (obj instanceof THREE.Mesh) {
        obj.material = mat;
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    return { root: cloned, parts: rigs, coatMat: mat };
  }, [gltf.scene, coatMap]);

  useEffect(() => () => coatMat.dispose(), [coatMat]);

  useEffect(() => {
    arrivedRef.current = false;
    goneRef.current = false;
    if (shouldResetAnimalOnPhase(phase)) {
      pirFiredRef.current = false;
      if (groupRef.current) {
        groupRef.current.position.copy(ANIMAL_START);
        groupRef.current.rotation.y = wildlifeApproachYaw(ANIMAL_START_TUPLE, ANIMAL_NEAR_TUPLE);
      }
      parts.tail?.rotation.set(0, 0, 0);
      parts.neckHead?.rotation.set(0, 0, 0);
    }
  }, [phase]);

  const contact = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, "rgba(0,0,0,0.62)");
      g.addColorStop(0.55, "rgba(0,0,0,0.24)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    return new THREE.CanvasTexture(canvas);
  }, []);

  useEffect(() => () => contact?.dispose(), [contact]);

  useFrame((_, delta) => {
    const body = groupRef.current;
    if (!body) return;
    // Clamp step below 0.6s so even slow software renderers never skip the 1.3m PIR detection radius.
    const dt = Math.min(delta, 0.6);
    const t = performance.now() / 1000;

    const resetLegs = () => {
      if (parts.legFl) parts.legFl.rotation.z = 0;
      if (parts.legFr) parts.legFr.rotation.z = 0;
      if (parts.legBl) parts.legBl.rotation.z = 0;
      if (parts.legBr) parts.legBr.rotation.z = 0;
    };

    const animateStride = (freq: number, amp: number) => {
      const s = Math.sin(t * freq) * amp;
      if (parts.legFl) parts.legFl.rotation.z = s;
      if (parts.legBr) parts.legBr.rotation.z = s;
      if (parts.legFr) parts.legFr.rotation.z = -s;
      if (parts.legBl) parts.legBl.rotation.z = -s;
    };

    const distVec = distVecRef.current;

    if (phase === "approach") {
      distVec.subVectors(ANIMAL_NEAR, body.position);
      distVec.y = 0;
      const dist = distVec.length();
      const transition = nextWildlifePhase(phase, dist, armed, active);

      if (transition.triggerPir && !pirFiredRef.current) {
        if (onEnteredPir()) {
          pirFiredRef.current = true;
          return;
        }
      }
      if (transition.phase === "linger") {
        resetLegs();
        if (!arrivedRef.current) {
          arrivedRef.current = true;
          onArrived();
        }
        return;
      }
      if (dist > 0.05) {
        distVec.normalize();
        body.position.addScaledVector(distVec, Math.min(dist, 1.45 * dt));
        body.position.y = furrowTerrainHeight(body.position.x, body.position.z);
        body.rotation.y = Math.atan2(distVec.x, distVec.z) - Math.PI / 2;
        animateStride(7.2, 0.34);
        if (parts.neckHead) parts.neckHead.rotation.z = Math.sin(t * 7.2) * 0.05;
        if (parts.tail) {
          parts.tail.rotation.x = Math.sin(t * 5.0) * 0.08;
          parts.tail.rotation.z = 0;
        }
      }
    } else if (phase === "linger") {
      resetLegs();
      const transition = nextWildlifePhase(phase, 0.05, armed, active);
      if (transition.triggerPir && !pirFiredRef.current) {
        if (onEnteredPir()) {
          pirFiredRef.current = true;
          return;
        }
      }
      if (parts.neckHead) {
        parts.neckHead.rotation.z = -0.46 + Math.sin(t * 2.1) * 0.14;
      }
      if (parts.tail) {
        parts.tail.rotation.x = Math.sin(t * 2.6) * 0.12;
        parts.tail.rotation.z = 0;
      }
    } else if (phase === "flee") {
      distVec.subVectors(ANIMAL_FAR, body.position);
      distVec.y = 0;
      if (distVec.length() < 0.7) {
        resetLegs();
        if (parts.tail) parts.tail.rotation.set(0, 0, 0);
        if (!goneRef.current) {
          goneRef.current = true;
          onGone();
        }
        return;
      }
      distVec.normalize();
      body.position.addScaledVector(distVec, 5.6 * dt);
      body.position.y = furrowTerrainHeight(body.position.x, body.position.z);
      body.rotation.y = Math.atan2(distVec.x, distVec.z) - Math.PI / 2;
      animateStride(14.5, 0.52);
      if (parts.neckHead) parts.neckHead.rotation.z = 0.08;
      if (parts.tail) {
        parts.tail.rotation.x = 0;
        parts.tail.rotation.z = -0.35 + Math.sin(t * 14) * 0.12;
      }
    } else {
      resetLegs();
      if (parts.neckHead) parts.neckHead.rotation.z = 0;
      if (parts.tail) parts.tail.rotation.set(0, 0, 0);
    }
  });

  return (
    <group
      ref={groupRef}
      scale={0.96}
      visible={phase !== "away"}
    >
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.014, 0]}>
        <planeGeometry args={[1.9, 2.1]} />
        <meshBasicMaterial map={contact} transparent depthWrite={false} opacity={0.85} />
      </mesh>
      <primitive object={root} />
    </group>
  );
}
