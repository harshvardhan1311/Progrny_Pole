# Photorealistic 3D Field & Hardware Digital-Twin Upgrade Design

**Date:** 2026-11-28  
**Target route:** `/sim` (`src/components/sim/*`, offline generated PBR assets in `public/textures/` and `public/cad/`)  
**Preserve intact:** All backend contracts (`/api/*`), SQLite twin mechanics, CAD `bhumesh-pole.glb` 21 node names & coordinates, `/farmer`, `/demo`, `/expert`, `/capture`, and zero external CDN runtime fetches.

---

## 1. Problem & Root Cause

Visual inspection of `/sim` (`sim-overview.png`, `sim-cutaway.png`, `sim-mustard.png`, `sim-soil.png`) shows why the current scene reads as cartoonish:
1. **No Image-Based Lighting (IBL) or physical atmospheric sky:** A 1D vertical canvas gradient and single hemisphere light leave metals (`mast`, `solar_frame`, `brass`), polycarbonate, glass, and water flat/plastic without realistic outdoor reflections.
2. **Low-detail `arc()` procedural textures without tangent normal maps:** Soil, concrete, metal, and PCBs rely on tiny `128–256 px` canvas blobs rather than multi-octave normal, roughness, and silkscreen maps.
3. **Geometric primitives for organic life:** Wheat stalks are `BoxGeometry` sticks, mustard heads are `SphereGeometry` balls, trees are cylinders with `icosahedronGeometry` blobs, ground surrounds are flat razor-edged planes, and the nilgai is capsules/cylinders.
4. **Simplified cutaway & exterior fittings:** Enclosure walls lack rubber EPDM gaskets and fasteners, wiring inside the cabinet is straight cylinders without real `CatmullRomCurve3` cable harnesses, and component labels/headers are plain blocks.

## 2. Approaches Considered

1. **Selected — Self-Contained Offline PBR Textures + Sculpted Organic GLBs + Local Physical Sky/IBL + GPU Wind Shader:**
   - Bake lightweight tileable `512–1024 px` diffuse/normal/roughness PBR textures and alpha-cutout botanical sprites once offline (`scripts/generate-pbr-assets.py` -> `public/textures/`).
   - Export sculpted contoured `.glb` assets (`neem-tree.glb`, `nilgai.glb` with articulated neck and leg pivot nodes) offline (`scripts/generate-organic-glbs.py` -> `public/cad/`).
   - Render Rayleigh/Mie scattering sky (`three/examples/jsm/objects/Sky.js`), offline `<Environment>` IBL (`Lightformer` dome, `0` CDN fetches), displaced farmland crop ridges & distant terrain horizon, GPU vertex-shader wind sway on dense crossed alpha-cutout crop foliage cards, `MeshPhysicalMaterial` weathering/gaskets, and `CatmullRomCurve3` silicone wiring harnesses inside the enclosure.
   - Include a lightweight `Photoreal / Balanced` render quality state (defaulting to `Photoreal` on GPU and avoiding heavy multi-pass FBO bottlenecks under CPU SwiftShader).
   - *Trade-off:* Purely local build, `<1 MB` total added assets, fast cold load, deterministic regression tests, and works completely offline.
2. **Rejected — External CC0 `.hdr` skyboxes & multi-MB Polyhaven `.glb` downloads:** Risks external CDN failures, CSP/sandbox blocks, bloated bundle weight, and attribution ambiguity.
3. **Rejected — Heavy `@react-three/postprocessing` stack alone:** Risk of React 19 / R3F v9 peer issues and heavy CPU slowdown in headless Chromium without solving primitive crop/tree/animal geometry.

## 3. Architecture & Asset Plan

### A. Offline PBR Texture Suite (`scripts/generate-pbr-assets.py` -> `public/textures/`)
Deterministic `PIL + NumPy + scipy` generator producing compact RGBA/RGB PNGs:
- Terrain & soil: `soil-top-albedo.png`, `soil-top-normal.png`, `soil-sub-albedo.png`, `soil-sub-normal.png`, `concrete-albedo.png`, `concrete-normal.png`
- Hardware surfaces: `galvanized-roughness.png`, `galvanized-normal.png`, `pcb-atlas.png` (high-contrast labeled solder-mask silkscreen + gold pads for `ESP32-S3-CAM`, `SX1262`, `CN3791`, `INA219`, `ADS1115`, `12V 6Ah LiFePO4 58Wh`)
- Botanical alpha cutouts (`alphaTest = 0.42`, DoubleSide): `wheat-blade-ear.png`, `mustard-canopy.png`, `paddy-tiller.png`, `neem-foliage.png`, `tree-bark-albedo.png`, `tree-bark-normal.png`, `nilgai-coat.png`

### B. Sculpted Organic GLBs (`scripts/generate-organic-glbs.py` -> `public/cad/`)
Using the existing NumPy GLB 2.0 binary exporter pattern:
- `public/cad/neem-tree.glb`: Tapering forked bark trunk + limbs + crossing alpha-foliage crown planes (replacing icosahedron blobs).
- `public/cad/nilgai.glb`: Sculpted anatomical quadruped body (`body_torso`, `neck_head`, `leg_fl`, `leg_fr`, `leg_bl`, `leg_br`, `tail`) with sloped hindquarters, shoulder wither, white throat bib, swept horns, and articulated walking/grazing animation in [WildlifeActor.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/sim/WildlifeActor.tsx).
- `tests/cad_glb_test.py` extended to validate manifest/binary headers/required node names for `bhumesh-pole.glb`, `neem-tree.glb`, and `nilgai.glb`.

### C. Scene & Material Upgrades
- **Lighting & Sky ([FieldScene.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/sim/FieldScene.tsx), [PlotEnvironment.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/sim/PlotEnvironment.tsx)):** Dynamic Preetham `THREE.Sky` shader (`solarHour` + overcast attenuation during rain), soft procedural cloud cards, offline `<Environment resolution={128} frames={1}>` Lightformer dome for physically accurate PBR reflections, `2048×2048` soft directional shadows (`[-11, 11]`), and ground contact shadow decals.
- **Displaced Farmland & Botanical Crops ([PlotEnvironment.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/sim/PlotEnvironment.tsx), `cropWindShader.ts`):** Vertex-displaced plowed crop furrows outside the `[-0.56..0.56, -0.46..0.62]` cutaway pit collar; undulating distant rural terrain horizon + bund berms + textured perimeter fence stakes; crossed curved alpha-cutout crop foliage + tapered stalks driven by a GPU `onBeforeCompile` wind sway shader (`uTime`, `uWindSpeed`, `uWindDir`); resolved `GatewayTower` offline LED state & label clearance in `soil` view.
- **Photoreal Hardware & Interior Cutaway ([materials.ts](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/sim/materials.ts), [PoleAssembly.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/sim/PoleAssembly.tsx), [PoleInternals.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/sim/PoleInternals.tsx)):** `MeshPhysicalMaterial` (`clearcoat` solar glass, galvanized zinc spangle, rubber EPDM gasket strips, stainless fasteners) + `CatmullRomCurve3` insulated silicone wire harness inside the cabinet + UV-mapped silkscreen PCB plates (`pcb-atlas.png`).

## 4. Constraints & Verification Rules

- **Zero external URLs:** Never reference remote `.hdr`, `.glb`, or texture URLs (`<Environment>` uses local `<Lightformer>` children only).
- **Deterministic headless safety:** WebGL shader patches (`onBeforeCompile`) handle uniform updates safely without console/WebGL shader compile warnings in headless SwiftShader Chromium (`sim_browser_test.py`).
- **Node Vitest safety:** Asset loaders cleanly fall back when `document` or browser WebGL context is absent in Node unit tests.
- **Strict TDD:** Every new module/helper (`cropWindShader`, `terrainHeight`, PBR material options, GLB schema assertions) gets a RED test before production edits.
