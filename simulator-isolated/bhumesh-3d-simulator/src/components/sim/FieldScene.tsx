"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { Alert, GrowthStage } from "@/lib/types";
import { createPoleTextures } from "./materials";
import { SirenAudio } from "./AudioEngine";
import { PoleAssembly } from "./PoleAssembly";
import { IrrigationRig } from "./IrrigationRig";
import { PlotEnvironment } from "./PlotEnvironment";
import { WildlifeActor } from "./WildlifeActor";
import { SOIL_VIEW_CAMERA } from "./simModel";
import type {
  AnimalPhase,
  EnvPreview,
  FaultKind,
  HotspotId,
  SimDerivedTelemetry,
  SimView,
} from "./simModel";

export interface FieldSceneProps {
  view: SimView;
  cutaway: boolean;
  xray: boolean;
  valveOpen: boolean;
  active: boolean;
  armed: boolean;
  pattern: string | null;
  animal: AnimalPhase;
  growthStage: GrowthStage;
  telemetry: SimDerivedTelemetry;
  fault: FaultKind;
  env: EnvPreview;
  gatewayWindKmh?: number;
  gatewayWindDirDeg?: number;
  gatewayRaining?: boolean;
  alert: Alert | null;
  readingSeq: number;
  scanPulseAt: number;
  audioEnabled: boolean;
  inspectHotspots: boolean;
  selectedHotspot: HotspotId | null;
  onSelectHotspot: (id: HotspotId) => void;
  onAnimalEnteredPir: () => boolean;
  onAnimalArrived: () => void;
  onAnimalGone: () => void;
}

const VIEWS: Record<SimView, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [4.1, 2.75, 5.6], target: [0, 1.15, 0.7] },
  cutaway: { pos: [0.58, 1.38, 1.16], target: [0, 1.31, 0.16] },
  pole: { pos: [2.15, 1.85, 2.65], target: [0, 1.35, 0.1] },
  optics: { pos: [1.85, 1.78, 2.85], target: [0, 1.48, 1.05] },
  soil: SOIL_VIEW_CAMERA,
  valve: { pos: [1.05, 0.72, 1.25], target: [0.16, 0.36, 0.28] },
  solar: { pos: [1.88, 2.95, 2.05], target: [0, 2.38, 0] },
};

export default function FieldScene(props: FieldSceneProps) {
  const [shadowRes, setShadowRes] = useState<512 | 2048>(2048);

  return (
    <Canvas
      shadows
      dpr={[1, 1.25]}
      camera={{ position: VIEWS.overview.pos, fov: 40, near: 0.05, far: 200 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 0.82;
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
        // Downshift shadow texels cleanly on CPU software rasterizers to maintain fluid frame pacing
        const ctx = gl.getContext();
        const dbg = ctx.getExtension("WEBGL_debug_renderer_info");
        const unmasked = dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "";
        const stdRenderer = String(ctx.getParameter(ctx.RENDERER) ?? "");
        if (/swiftshader|llvmpipe|software|basic render/i.test(`${unmasked} ${stdRenderer}`)) {
          gl.setPixelRatio(1);
          setShadowRes(512);
        }
      }}
    >
      <Scene {...props} shadowMapSize={shadowRes} />
    </Canvas>
  );
}

function Scene(props: FieldSceneProps & { shadowMapSize: number }) {
  const textures = useMemo(() => createPoleTextures(), []);
  const sirenAudio = useMemo(() => new SirenAudio(), []);

  useEffect(() => () => textures.dispose(), [textures]);
  useEffect(() => () => sirenAudio.dispose(), [sirenAudio]);
  useEffect(() => {
    sirenAudio.update(props.active, props.pattern, props.audioEnabled);
  }, [sirenAudio, props.active, props.pattern, props.audioEnabled]);

  return (
    <>
      <CameraRig view={props.view} />
      <OrbitControls
        makeDefault
        enablePan
        minDistance={0.35}
        maxDistance={28}
        minPolarAngle={0.1}
        maxPolarAngle={Math.PI / 2 - 0.03}
        enableDamping
        dampingFactor={0.08}
      />

      <PlotEnvironment
        textures={textures}
        crop={props.telemetry.crop}
        growthStage={props.growthStage}
        soil15Pct={props.telemetry.soil15Pct}
        soil45Pct={props.telemetry.soil45Pct}
        sensor45Failed={props.telemetry.sensor45Failed}
        fault={props.fault}
        solarHour={props.env.solarHour}
        windSpeedKmh={props.env.overrideEnv ? props.env.windSpeedKmh : (props.gatewayWindKmh ?? props.env.windSpeedKmh)}
        windDirDeg={props.env.overrideEnv ? props.env.windDirDeg : (props.gatewayWindDirDeg ?? props.env.windDirDeg)}
        raining={props.env.overrideEnv ? props.env.raining : (props.gatewayRaining ?? props.env.raining)}
        activeDiseaseCode={props.telemetry.activeDiseaseCode}
        alert={props.alert}
        view={props.view}
        cutaway={props.cutaway}
        shadowMapSize={props.shadowMapSize}
      />

      <Suspense
        fallback={
          <mesh position={[0, 1.25, 0]}>
            <cylinderGeometry args={[0.06, 0.08, 2.5, 8]} />
            <meshStandardMaterial color="#8fa399" wireframe />
          </mesh>
        }
      >
        <PoleAssembly
          textures={textures}
          cutaway={props.cutaway}
          xray={props.xray}
          valveOpen={props.valveOpen}
          active={props.active}
          armed={props.armed}
          pattern={props.pattern}
          solarWatts={props.telemetry.solarWatts}
          batterySocPct={props.telemetry.batterySocPct}
          lowBattery={props.telemetry.lowBattery}
          sensor45Failed={props.telemetry.sensor45Failed}
          fault={props.fault}
          readingSeq={props.readingSeq}
          scanPulseAt={props.scanPulseAt}
          inspectHotspots={props.inspectHotspots}
          selectedHotspot={props.selectedHotspot}
          onSelectHotspot={props.onSelectHotspot}
        />
      </Suspense>

      <IrrigationRig
        valveOpen={props.valveOpen}
        flowLpm={props.telemetry.flowLpm}
        deliveredLitres={props.telemetry.deliveredLitres}
        metalNormal={textures.metalNormal}
      />

      <Suspense fallback={null}>
        <WildlifeActor
          phase={props.animal}
          armed={props.armed}
          active={props.active}
          coatMap={textures.nilgaiCoatMap}
          onEnteredPir={props.onAnimalEnteredPir}
          onArrived={props.onAnimalArrived}
          onGone={props.onAnimalGone}
        />
      </Suspense>
    </>
  );
}

function CameraRig({ view }: { view: SimView }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as
    | (THREE.EventDispatcher & {
        target: THREE.Vector3;
        update: () => void;
        addEventListener: (name: string, fn: () => void) => void;
        removeEventListener: (name: string, fn: () => void) => void;
      })
    | null;
  const goalPos = useRef(new THREE.Vector3(...VIEWS.overview.pos));
  const goalTarget = useRef(new THREE.Vector3(...VIEWS.overview.target));
  const transitioning = useRef(false);

  useEffect(() => {
    const next = VIEWS[view];
    goalPos.current.set(...next.pos);
    goalTarget.current.set(...next.target);
    transitioning.current = true;
  }, [view]);

  useEffect(() => {
    if (!controls) return;
    const cancel = () => {
      transitioning.current = false;
    };
    controls.addEventListener("start", cancel);
    return () => controls.removeEventListener("start", cancel);
  }, [controls]);

  useFrame((_, delta) => {
    if (!controls || !transitioning.current) return;
    const step = Math.min(1, delta * 5.5);
    camera.position.lerp(goalPos.current, step);
    controls.target.lerp(goalTarget.current, step);
    controls.update();
    if (
      camera.position.distanceTo(goalPos.current) < 0.015 &&
      controls.target.distanceTo(goalTarget.current) < 0.015
    ) {
      transitioning.current = false;
    }
  });

  return null;
}
