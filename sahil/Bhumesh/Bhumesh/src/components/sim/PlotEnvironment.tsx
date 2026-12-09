"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { Html, Sky } from "@react-three/drei";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as THREE from "three";
import type { Alert, Crop, GrowthStage } from "@/lib/types";
import {
  PADDY_WATER_BASINS,
  furrowTerrainHeight,
  isTuftObstructingPitOrSoilCam,
  skyStateForSolarHour,
  solarMetrics,
  type FaultKind,
  type SimView,
} from "./simModel";
import type { PoleTextureSet } from "./materials";
import { applyCropWindShader } from "./cropWindShader";

export interface PlotEnvironmentProps {
  textures: PoleTextureSet;
  crop: Crop;
  growthStage: GrowthStage;
  soil15Pct: number | null;
  soil45Pct: number | null;
  sensor45Failed: boolean;
  fault?: FaultKind;
  solarHour: number;
  windSpeedKmh: number;
  windDirDeg: number;
  raining: boolean;
  activeDiseaseCode: number;
  alert: Alert | null;
  view: SimView;
  cutaway: boolean;
  shadowMapSize?: number;
}

const WIND_STREAMS = 24;
const RAIN_DROPS = 180;
const CROP_ROW_XS = [-3.6, -2.7, -1.8, -0.9, 0.0, 0.95, 1.85, 2.75, 3.65];

function makeDisplacedTerrainGeo(
  width: number,
  depth: number,
  segX: number,
  segZ: number,
  cx: number,
  cz: number,
  heightFn: (wx: number, wz: number) => number,
  vertexTint = false,
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = vertexTint ? new Float32Array(pos.count * 3) : null;
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const wx = cx + pos.getX(i);
    const wz = cz + pos.getZ(i);
    pos.setY(i, heightFn(wx, wz));
    if (colors) {
      const patch = 0.5 + 0.5 * Math.sin(wx * 0.14 + wz * 0.11) * Math.cos(wx * 0.07 - wz * 0.16);
      tmpColor.setRGB(
        0.34 + patch * 0.18,
        0.41 + patch * 0.14,
        0.23 + patch * 0.08,
      );
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
  }
  pos.needsUpdate = true;
  if (colors) geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function distantTerrainHeight(wx: number, wz: number): number {
  const r = Math.hypot(wx, wz);
  const blend = Math.max(0, Math.min(1, (r - 9.0) / 14.0));
  const ridgeLift = Math.max(0, (r - 36) * 0.045);
  return (Math.sin(wx * 0.07) * Math.cos(wz * 0.06) * 0.6 + Math.cos(wx * 0.035 + wz * 0.04) * 0.4 + ridgeLift) * blend;
}

function buildCurvedCropTuftGeo(): THREE.BufferGeometry {
  // Two intersecting gently cambered botanical cards per tuft (2 vertical segments for crisp GPU sway)
  const cards = [0, (Math.PI * 5) / 12];
  const segH = 2;
  const halfW = 0.28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const yaw of cards) {
    const base = positions.length / 3;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    for (let row = 0; row <= segH; row++) {
      const v = row / segH;
      const y = v;
      const bow = v * v * 0.06;
      for (const side of [-1, 1]) {
        const lx = side * halfW;
        const lz = bow;
        positions.push(lx * cy - lz * sy, y, lx * sy + lz * cy);
        uvs.push(side < 0 ? 0 : 1, v);
      }
    }
    for (let row = 0; row < segH; row++) {
      const r0 = base + row * 2;
      const r1 = r0 + 2;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function PlotEnvironment({
  textures,
  crop,
  growthStage,
  soil15Pct,
  soil45Pct,
  sensor45Failed,
  fault = "none",
  solarHour,
  windSpeedKmh,
  windDirDeg,
  raining,
  activeDiseaseCode,
  alert,
  view,
  shadowMapSize = 1024,
}: PlotEnvironmentProps) {
  const gl = useThree((s) => s.gl);
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const solar = useMemo(() => solarMetrics(solarHour, raining), [solarHour, raining]);
  const skyCfg = useMemo(() => skyStateForSolarHour(solarHour, raining), [solarHour, raining]);

  useEffect(() => {
    gl.toneMappingExposure = skyCfg.exposure;
  }, [gl, skyCfg.exposure]);

  useEffect(() => {
    const sun = sunRef.current;
    if (!sun) return;
    sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
  }, [shadowMapSize]);

  const skyPalette = useMemo(() => {
    const h = ((solarHour % 24) + 24) % 24;
    if (!solar.daylight) {
      return {
        fog: "#12212b",
        hemiSky: "#7ba7c7",
        hemiGround: "#1c261d",
        hemiInt: 0.78,
        sunColor: "#9cc4e4",
        sunInt: 0.65,
      };
    }
    if (raining) {
      return {
        fog: "#7a8c94",
        hemiSky: "#ccdbe3",
        hemiGround: "#3b4735",
        hemiInt: 1.24,
        sunColor: "#e8eff4",
        sunInt: 1.05,
      };
    }
    if (h < 8.2 || h > 16.2) {
      return {
        fog: "#cbb094",
        hemiSky: "#ffe6c7",
        hemiGround: "#473f2c",
        hemiInt: 1.28,
        sunColor: "#ffd199",
        sunInt: 2.6,
      };
    }
    return {
      fog: "#aacbe0",
      hemiSky: "#d9eeff",
      hemiGround: "#595e3a",
      hemiInt: 1.42,
      sunColor: "#fff5df",
      sunInt: 3.35,
    };
  }, [solarHour, solar.daylight, raining]);

  const paddyWaterMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#204239",
        roughness: 0.08,
        metalness: 0.55,
        envMap: textures.envReflectionMap,
        envMapIntensity: 1.25,
        transparent: true,
        opacity: 0.54,
      }),
    [textures.envReflectionMap],
  );

  useEffect(() => () => paddyWaterMat.dispose(), [paddyWaterMat]);

  const { plotBack, plotFront, plotLeft, plotRight, outerGeos } = useMemo(() => {
    return {
      plotBack: makeDisplacedTerrainGeo(14, 5.5, 48, 22, 0, -3.21, furrowTerrainHeight),
      plotFront: makeDisplacedTerrainGeo(14, 6.0, 48, 24, 0, 3.62, furrowTerrainHeight),
      plotLeft: makeDisplacedTerrainGeo(6.44, 1.08, 24, 6, -3.78, 0.08, furrowTerrainHeight),
      plotRight: makeDisplacedTerrainGeo(6.44, 1.08, 24, 6, 3.78, 0.08, furrowTerrainHeight),
      outerGeos: [
        makeDisplacedTerrainGeo(160, 74.5, 22, 12, 0, -37.71, distantTerrainHeight, true),
        makeDisplacedTerrainGeo(160, 74.4, 22, 12, 0, 37.82, distantTerrainHeight, true),
        makeDisplacedTerrainGeo(74.4, 1.08, 10, 2, -37.76, 0.08, distantTerrainHeight, true),
        makeDisplacedTerrainGeo(74.4, 1.08, 10, 2, 37.76, 0.08, distantTerrainHeight, true),
      ],
    };
  }, []);

  useEffect(() => {
    return () => {
      plotBack.dispose();
      plotFront.dispose();
      plotLeft.dispose();
      plotRight.dispose();
      for (const g of outerGeos) g.dispose();
    };
  }, [plotBack, plotFront, plotLeft, plotRight, outerGeos]);

  // Moisture darkening & glossy wetness response for soil horizons
  const m15 = Math.max(0.1, Math.min(1, (soil15Pct ?? 45) / 100));
  const m45 = Math.max(0.1, Math.min(1, (soil45Pct ?? 50) / 100));
  const topSoilColor = useMemo(
    () => new THREE.Color("#b8a38c").lerp(new THREE.Color("#523f2c"), m15 * 0.72 + (raining ? 0.22 : 0)),
    [m15, raining],
  );
  const subSoilColor = useMemo(
    () => new THREE.Color("#c5a98b").lerp(new THREE.Color("#634931"), m45 * 0.7),
    [m45],
  );

  const cloudTex = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext("2d");
    if (ctx) {
      for (const [cx, cy, rx, ry, a] of [
        [92, 68, 72, 34, 0.42],
        [142, 58, 78, 40, 0.52],
        [182, 72, 62, 28, 0.36],
      ] as const) {
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
        g.addColorStop(0, `rgba(255,255,255,${a})`);
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, ry / rx);
        ctx.translate(-cx, -cy);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 256, 128);
        ctx.restore();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => () => cloudTex?.dispose(), [cloudTex]);

  const showSoilLabels = view === "soil";
  const topSoilRoughness = crop === "paddy" ? 0.28 : raining ? 0.44 : Math.max(0.55, 0.92 - m15 * 0.32);

  return (
    <group name="plot-environment">
      <color attach="background" args={[skyPalette.fog]} />
      <fog attach="fog" args={[skyPalette.fog, 28, 78]} />

      {/* Physical Preetham Rayleigh/Mie sky scattering during daylight, deep twilight dome at night */}
      <group visible={solar.daylight}>
        <Sky
          distance={120}
          sunPosition={skyCfg.sunPosition}
          turbidity={skyCfg.turbidity}
          rayleigh={skyCfg.rayleigh}
          mieCoefficient={skyCfg.mieCoefficient}
          mieDirectionalG={skyCfg.mieDirectionalG}
        />
      </group>
      <mesh visible={!solar.daylight} scale={[95, 95, 95]}>
        <sphereGeometry args={[1, 24, 16]} />
        <meshBasicMaterial color="#0b151e" side={THREE.BackSide} depthWrite={false} fog={false} />
      </mesh>

      {/* Subtle distant fair-weather cloud wisps */}
      {solar.daylight && cloudTex && (
        <group position={[0, 19, -24]}>
          {[
            [-22, 1, 0, 18, 8],
            [-3, 3.2, -5, 22, 9],
            [19, 1.5, -2, 19, 8.5],
          ].map(([x, y, z, w, h], ci) => (
            <mesh key={ci} position={[x, y, z]}>
              <planeGeometry args={[w, h]} />
              <meshBasicMaterial
                map={cloudTex}
                transparent
                opacity={raining ? 0.65 : 0.42}
                depthWrite={false}
                fog={false}
              />
            </mesh>
          ))}
        </group>
      )}

      <hemisphereLight args={[skyPalette.hemiSky, skyPalette.hemiGround, skyPalette.hemiInt]} />
      <directionalLight
        ref={sunRef}
        position={solar.sunPosition}
        intensity={skyPalette.sunInt}
        color={skyPalette.sunColor}
        castShadow
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={10}
        shadow-camera-bottom={-10}
        shadow-camera-near={1}
        shadow-camera-far={55}
        shadow-bias={-0.0003}
        shadow-normalBias={0.02}
      />

      {/* Undulating surrounding rural patchy pasture/earth ridges fading softly into haze */}
      {outerGeos.map((geo, idx) => (
        <mesh
          key={idx}
          geometry={geo}
          position={[
            idx === 2 ? -37.76 : idx === 3 ? 37.76 : 0,
            -0.03,
            idx === 0 ? -37.71 : idx === 1 ? 37.82 : 0.08,
          ]}
        >
          <meshStandardMaterial vertexColors roughness={0.96} metalness={0.0} envMapIntensity={0} />
        </mesh>
      ))}

      {/* Displaced cultivated crop ridges leaving central pit [-0.56..0.56, -0.46..0.62] completely open */}
      {[
        { geo: plotBack, pos: [0, 0, -3.21] as [number, number, number] },
        { geo: plotFront, pos: [0, 0, 3.62] as [number, number, number] },
        { geo: plotLeft, pos: [-3.78, 0, 0.08] as [number, number, number] },
        { geo: plotRight, pos: [3.78, 0, 0.08] as [number, number, number] },
      ].map(({ geo, pos }, i) => (
        <mesh key={i} geometry={geo} position={pos} receiveShadow>
          <meshStandardMaterial
            map={textures.soilTopMap}
            normalMap={textures.soilTopNormal}
            normalScale={new THREE.Vector2(1.25, 1.25)}
            color={crop === "paddy" ? "#6d785e" : topSoilColor}
            roughness={topSoilRoughness}
            envMapIntensity={crop === "paddy" ? 0.45 : 0}
          />
        </mesh>
      ))}

      {/* Raised compacted earth perimeter bunds + wooden boundary stakes */}
      {[
        [0, 0.04, -5.95, 14.0, 0.12, 0.42],
        [0, 0.04, 6.55, 14.0, 0.12, 0.42],
        [-7.0, 0.04, 0.3, 0.42, 0.12, 12.6],
        [7.0, 0.04, 0.3, 0.42, 0.12, 12.6],
      ].map(([x, y, z, w, h, d], idx) => (
        <mesh key={idx} position={[x, y, z]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial
            map={textures.soilTopMap}
            normalMap={textures.soilTopNormal}
            color="#8f785c"
            roughness={0.94}
            envMapIntensity={0}
          />
        </mesh>
      ))}
      {[
        [-6.95, -5.85],
        [0, -5.95],
        [6.95, -5.85],
        [-6.95, 6.45],
        [6.95, 6.45],
      ].map(([px, pz], idx) => (
        <mesh key={idx} position={[px, 0.44, pz]} castShadow>
          <cylinderGeometry args={[0.045, 0.058, 0.92, 8]} />
          <meshStandardMaterial
            map={textures.barkMap}
            normalMap={textures.barkNormal}
            color="#cbb79e"
            roughness={0.94}
            envMapIntensity={0}
          />
        </mesh>
      ))}

      {/* Reflective flooded paddy water segmented cleanly around soil cutaway pit */}
      {crop === "paddy" &&
        PADDY_WATER_BASINS.map((basin, bi) => (
          <mesh
            key={bi}
            rotation-x={-Math.PI / 2}
            position={[basin.x, basin.y, basin.z]}
            material={paddyWaterMat}
            receiveShadow
          >
            <planeGeometry args={[basin.w, basin.d]} />
          </mesh>
        ))}

      {/* Architectural Subsurface Soil Cross-Section Cutaway Pit under dual probes */}
      <group name="soil-pit">
        {showSoilLabels && (
          <pointLight position={[0, -0.1, 0.48]} intensity={1.4} distance={2.0} decay={2} color="#fff7ea" />
        )}
        {/* Concrete retaining pit liner walls */}
        {[
          [0, -0.24, -0.46, 1.12, 0.48, 0.02],
          [-0.55, -0.24, 0.08, 0.02, 0.48, 1.08],
          [0.55, -0.24, 0.08, 0.02, 0.48, 1.08],
        ].map(([x, y, z, w, h, d], idx) => (
          <mesh key={idx} position={[x, y, z]} receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial
              map={textures.concreteMap}
              normalMap={textures.concreteNormal}
              color="#7a7e7a"
              roughness={0.86}
            />
          </mesh>
        ))}
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.47, 0.08]} receiveShadow>
          <planeGeometry args={[1.1, 1.06]} />
          <meshStandardMaterial map={textures.soilSubMap} normalMap={textures.soilSubNormal} color="#4d3b2b" roughness={0.95} />
        </mesh>

        {/* Cross-section exposed soil strata behind probes (Ap topsoil 0-15cm, Bt subsoil 15-45cm) */}
        <mesh position={[0, -0.075, -0.23]} receiveShadow>
          <boxGeometry args={[1.06, 0.15, 0.42]} />
          <meshStandardMaterial map={textures.soilTopMap} normalMap={textures.soilTopNormal} color={topSoilColor} roughness={0.9} />
        </mesh>
        <mesh position={[0, -0.305, -0.23]} receiveShadow>
          <boxGeometry args={[1.06, 0.31, 0.42]} />
          <meshStandardMaterial map={textures.soilSubMap} normalMap={textures.soilSubNormal} color={subSoilColor} roughness={0.94} />
        </mesh>
        {/* Horizon interface hairline (MAD 50% boundary indicator) */}
        <mesh position={[0, -0.15, -0.018]}>
          <boxGeometry args={[1.04, 0.006, 0.008]} />
          <meshBasicMaterial color="#e0b254" transparent opacity={0.6} />
        </mesh>

        {/* Probe hydration rings around probe_left (-0.08, 0, 0) and probe_right (+0.08, 0, 0) */}
        <mesh position={[-0.08, -0.15, 0.01]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.048, 0.009, 8, 20]} />
          <meshStandardMaterial color="#46b5d1" emissive="#46b5d1" emissiveIntensity={0.6 + m15} />
        </mesh>
        {!sensor45Failed && (
          <mesh position={[0.08, -0.32, 0.01]} rotation-x={Math.PI / 2}>
            <torusGeometry args={[0.048, 0.009, 8, 20]} />
            <meshStandardMaterial color="#38b000" emissive="#52b788" emissiveIntensity={0.6 + m45} />
          </mesh>
        )}

        {showSoilLabels && (
          <>
            <Html position={[-0.36, -0.14, 0.2]} center distanceFactor={3.8} zIndexRange={[1, 9]}>
              <div className="pointer-events-none rounded border border-[#46b5d1]/60 bg-[#0b1f19]/92 px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-[#d7f3ff]">
                15 cm · {soil15Pct !== null ? `${soil15Pct.toFixed(1)}%` : "—"}
              </div>
            </Html>
            <Html position={[0.32, -0.34, 0.2]} center distanceFactor={3.8} zIndexRange={[1, 9]}>
              <div
                className={`pointer-events-none rounded border bg-[#0b1f19]/92 px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap ${
                  sensor45Failed
                    ? "text-[#ffd2c8] border-[#e04836]"
                    : "text-[#d5f5e3] border-[#52b788]/60"
                }`}
              >
                45 cm · {sensor45Failed ? "FAULT (N/A)" : soil45Pct !== null ? `${soil45Pct.toFixed(1)}%` : "—"}
              </div>
            </Html>
          </>
        )}
      </group>

      {/* Wind-swaying alpha-cutout botanical crops */}
      <CropField
        textures={textures}
        crop={crop}
        growthStage={growthStage}
        activeDiseaseCode={activeDiseaseCode}
        windSpeedKmh={windSpeedKmh}
        windDirDeg={windDirDeg}
      />

      {/* Sculpted GLB neem trees along rural treeline */}
      <Suspense fallback={null}>
        <Windbreak textures={textures} />
      </Suspense>

      {/* Distant Raspberry Pi 5 LoRa Gateway Mast at farm edge */}
      <GatewayTower offline={fault === "gateway-offline"} />

      {/* Active wind vector streaks & rain */}
      <WeatherParticles windSpeedKmh={windSpeedKmh} windDirDeg={windDirDeg} raining={raining} />

      {/* Wind-elongated downwind disease aerosol dispersion plume */}
      {(alert || (activeDiseaseCode !== 255 && activeDiseaseCode !== 0 && activeDiseaseCode !== 6)) && (
        <mesh
          position={[Math.sin(((windDirDeg + 180) * Math.PI) / 180) * 3.8, 0.022, Math.cos(((windDirDeg + 180) * Math.PI) / 180) * 3.8]}
          rotation-x={-Math.PI / 2}
          rotation-z={-((windDirDeg + 180) * Math.PI) / 180}
          scale={[0.68, 1.42, 1]}
        >
          <circleGeometry args={[3.2, 32]} />
          <meshBasicMaterial color="#e9a23b" transparent opacity={0.14} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

function CropField({
  textures,
  crop,
  growthStage,
  activeDiseaseCode,
  windSpeedKmh,
  windDirDeg,
}: {
  textures: PoleTextureSet;
  crop: Crop;
  growthStage: GrowthStage;
  activeDiseaseCode: number;
  windSpeedKmh: number;
  windDirDeg: number;
}) {
  const tuftRef = useRef<THREE.InstancedMesh>(null);
  const MAX_CROP_TUFTS = CROP_ROW_XS.length * 13 * 4;

  const stageScale =
    growthStage === "initial" ? 0.56 : growthStage === "development" ? 0.86 : growthStage === "late" ? 1.06 : 1.0;

  const tufts = useMemo(() => {
    const out: { x: number; y: number; z: number; h: number; w: number; rotY: number; lean: number; diseased: boolean; shade: number }[] = [];
    for (let r = 0; r < CROP_ROW_XS.length; r++) {
      for (let c = 0; c < 13; c++) {
        const bx = CROP_ROW_XS[r];
        const bz = -4.0 + c * 0.7;
        // Keep central soil pit, concrete plinth, manifold & Soil-preset camera line of sight completely unobstructed
        if (isTuftObstructingPitOrSoilCam(bx, bz)) continue;

        const inCameraQuadrat = Math.hypot(bx, bz - 2.1) < 0.78;
        const count = crop === "paddy" ? 4 : crop === "wheat" ? 4 : 3;
        for (let b = 0; b < count; b++) {
          const seed = ((r * 37 + c * 19 + b * 11) % 23) / 23;
          const seed2 = ((r * 17 + c * 29 + b * 7) % 19) / 19;
          const x = bx + (seed - 0.5) * 0.46;
          const z = bz + (seed2 - 0.5) * 0.54;
          const baseH = crop === "mustard" ? 0.9 : crop === "paddy" ? 0.74 : 0.7;
          const h = baseH * stageScale * (0.82 + seed * 0.34);
          const w = (crop === "mustard" ? 1.18 : 1.04) * (0.86 + seed2 * 0.3);
          const diseased =
            activeDiseaseCode !== 255 &&
            activeDiseaseCode !== 0 &&
            activeDiseaseCode !== 6 &&
            inCameraQuadrat;
          out.push({
            x,
            y: furrowTerrainHeight(x, z),
            z,
            h,
            w,
            rotY: seed * Math.PI * 2,
            lean: (seed - 0.5) * 0.14,
            diseased,
            shade: seed,
          });
        }
      }
    }
    return out;
  }, [crop, stageScale, activeDiseaseCode]);

  const windUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWindStrength: { value: 0.05 },
      uWindDir: { value: new THREE.Vector2(0.8, 0.4) },
    }),
    [],
  );

  const tuftGeo = useMemo(() => buildCurvedCropTuftGeo(), []);
  const cropSprite =
    crop === "mustard"
      ? textures.mustardMap
      : crop === "paddy"
        ? textures.paddyMap
        : textures.wheatMap;
  const initialSpriteRef = useRef(cropSprite);

  const tuftMat = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      map: initialSpriteRef.current,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0,
    });
    applyCropWindShader(mat, windUniforms);
    return mat;
  }, [windUniforms]);

  useLayoutEffect(() => {
    if (tuftMat.map !== cropSprite) {
      tuftMat.map = cropSprite;
    }
  }, [tuftMat, cropSprite]);

  useEffect(() => {
    return () => {
      tuftGeo.dispose();
      tuftMat.dispose();
    };
  }, [tuftGeo, tuftMat]);

  useLayoutEffect(() => {
    const mesh = tuftRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    mesh.count = tufts.length;
    tufts.forEach((st, i) => {
      dummy.position.set(st.x, st.y, st.z);
      dummy.rotation.set(st.lean, st.rotY, st.lean * 0.5);
      dummy.scale.set(st.w, st.h, st.w);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (st.diseased) {
        color.set(crop === "mustard" ? "#d9c28a" : "#c7974a");
      } else {
        const lum = 0.86 + st.shade * 0.14;
        color.setRGB(lum * 0.98, lum, lum * 0.96);
      }
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [tufts, crop]);

  useFrame(({ clock }) => {
    const rad = ((windDirDeg + 180) * Math.PI) / 180;
    windUniforms.uTime.value = clock.getElapsedTime();
    windUniforms.uWindStrength.value = Math.min(0.18, Math.max(0.015, windSpeedKmh * 0.0085));
    windUniforms.uWindDir.value.set(Math.sin(rad), Math.cos(rad));
  });

  return (
    <group name="crop-field">
      <instancedMesh ref={tuftRef} args={[tuftGeo, tuftMat, MAX_CROP_TUFTS]} receiveShadow />
    </group>
  );
}

function Windbreak({ textures }: { textures: PoleTextureSet }) {
  const gltf = useLoader(GLTFLoader, "/cad/neem-tree.glb");
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyRef = useRef<THREE.InstancedMesh>(null);

  const trees = useMemo(
    () =>
      Array.from({ length: 20 }, (_, i) => {
        const angle = (i / 20) * Math.PI * 2 + 0.14;
        const radius = 17.5 + (i % 4) * 3.8;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        return {
          x,
          y: distantTerrainHeight(x, z),
          z,
          s: 1.15 + (i % 5) * 0.28,
          rotY: (i * 1.37) % (Math.PI * 2),
          tilt: ((i % 3) - 1) * 0.03,
        };
      }),
    [],
  );

  const { trunkGeo, canopyGeo } = useMemo(() => {
    let tGeo: THREE.BufferGeometry | null = null;
    let cGeo: THREE.BufferGeometry | null = null;
    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name === "tree_trunk") tGeo = obj.geometry;
      if (obj.name === "tree_canopy") cGeo = obj.geometry;
    });
    return {
      trunkGeo: tGeo ?? new THREE.CylinderGeometry(0.1, 0.2, 2.2, 8),
      canopyGeo: cGeo ?? new THREE.SphereGeometry(0.9, 8, 6),
    };
  }, [gltf.scene]);

  const barkMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: textures.barkMap,
        normalMap: textures.barkNormal,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0,
      }),
    [textures.barkMap, textures.barkNormal],
  );

  const leafMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: textures.neemLeafMap,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
        roughness: 0.84,
        metalness: 0.0,
        envMapIntensity: 0,
      }),
    [textures.neemLeafMap],
  );

  useEffect(() => {
    return () => {
      barkMat.dispose();
      leafMat.dispose();
    };
  }, [barkMat, leafMat]);

  useLayoutEffect(() => {
    if (!trunkRef.current || !canopyRef.current) return;
    const dummy = new THREE.Object3D();
    trees.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, t.tilt);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      trunkRef.current!.setMatrixAt(i, dummy.matrix);
      canopyRef.current!.setMatrixAt(i, dummy.matrix);
    });
    trunkRef.current.instanceMatrix.needsUpdate = true;
    canopyRef.current.instanceMatrix.needsUpdate = true;
  }, [trees]);

  return (
    <group name="windbreak-trees">
      <instancedMesh ref={trunkRef} args={[trunkGeo, barkMat, trees.length]} />
      <instancedMesh ref={canopyRef} args={[canopyGeo, leafMat, trees.length]} />
    </group>
  );
}

function GatewayTower({ offline }: { offline: boolean }) {
  const ledColor = offline ? "#e04836" : "#38d9a9";
  return (
    <group position={[13.5, distantTerrainHeight(13.5, -12.5), -12.5]} name="rpi5-gateway-hub">
      <mesh position={[0, 1.9, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.09, 3.8, 10]} />
        <meshStandardMaterial color="#9ea6ad" metalness={0.72} roughness={0.32} />
      </mesh>
      <mesh position={[0, 2.7, 0.12]} castShadow>
        <boxGeometry args={[0.36, 0.44, 0.2]} />
        <meshStandardMaterial color="#e5e0d3" roughness={0.48} />
      </mesh>
      <mesh position={[0, 4.15, 0]}>
        <cylinderGeometry args={[0.015, 0.02, 0.7, 8]} />
        <meshStandardMaterial color="#181d22" roughness={0.4} />
      </mesh>
      <mesh position={[0, 2.8, 0.23]}>
        <sphereGeometry args={[0.035, 10, 10]} />
        <meshStandardMaterial color={ledColor} emissive={ledColor} emissiveIntensity={2.0} />
      </mesh>
    </group>
  );
}

function WeatherParticles({
  windSpeedKmh,
  windDirDeg,
  raining,
}: {
  windSpeedKmh: number;
  windDirDeg: number;
  raining: boolean;
}) {
  const windRef = useRef<THREE.Points>(null);
  const rainRef = useRef<THREE.Points>(null);

  const windPositions = useMemo(() => new Float32Array(WIND_STREAMS * 3), []);
  const windSeeds = useMemo(
    () =>
      Array.from({ length: WIND_STREAMS }, (_, i) => ({
        x: ((i * 37) % 100) / 10 - 5,
        y: 0.4 + ((i * 19) % 18) * 0.14,
        z: ((i * 53) % 100) / 10 - 5,
        phase: (i * 0.17) % 1,
      })),
    [],
  );

  const rainPositions = useMemo(() => new Float32Array(RAIN_DROPS * 3), []);
  const rainSeeds = useMemo(
    () =>
      Array.from({ length: RAIN_DROPS }, (_, i) => ({
        x: ((i * 73) % 140) / 10 - 7,
        z: ((i * 41) % 140) / 10 - 7,
        offset: (i * 0.113) % 1,
      })),
    [],
  );

  useFrame(() => {
    const t = performance.now() / 1000;
    const rad = ((windDirDeg + 180) * Math.PI) / 180;
    const dx = Math.sin(rad);
    const dz = Math.cos(rad);
    const speed = Math.max(0.2, windSpeedKmh * 0.08);

    if (windRef.current) {
      const arr = windRef.current.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < WIND_STREAMS; i++) {
        const s = windSeeds[i];
        const travel = ((t * speed + s.phase * 10) % 10) - 5;
        arr[i * 3] = s.x * 0.4 + dx * travel;
        arr[i * 3 + 1] = s.y + Math.sin(t * 2 + i) * 0.08;
        arr[i * 3 + 2] = s.z * 0.4 + dz * travel;
      }
      windRef.current.geometry.attributes.position.needsUpdate = true;
    }

    if (rainRef.current) {
      rainRef.current.visible = raining;
      if (raining) {
        const arr = rainRef.current.geometry.attributes.position.array as Float32Array;
        for (let i = 0; i < RAIN_DROPS; i++) {
          const s = rainSeeds[i];
          const cy = (s.offset + t * 2.2) % 1;
          arr[i * 3] = s.x + dx * cy * 0.9;
          arr[i * 3 + 1] = 6.2 * (1 - cy);
          arr[i * 3 + 2] = s.z + dz * cy * 0.9;
        }
        rainRef.current.geometry.attributes.position.needsUpdate = true;
      }
    }
  });

  return (
    <>
      <points ref={windRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[windPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#eef6f0" size={0.04} transparent opacity={0.38} depthWrite={false} />
      </points>
      <points ref={rainRef} frustumCulled={false} visible={raining}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[rainPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#b4dcf5" size={0.07} transparent opacity={0.75} depthWrite={false} />
      </points>
    </>
  );
}
