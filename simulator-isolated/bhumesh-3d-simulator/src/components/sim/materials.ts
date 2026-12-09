import * as THREE from "three";

export interface PoleTextureSet {
  solarMap: THREE.Texture | null;
  solarBump: THREE.Texture | null;
  soilTopMap: THREE.Texture | null;
  soilTopNormal: THREE.Texture | null;
  soilSubMap: THREE.Texture | null;
  soilSubNormal: THREE.Texture | null;
  soilBump: THREE.Texture | null;
  metalRough: THREE.Texture | null;
  metalNormal: THREE.Texture | null;
  concreteMap: THREE.Texture | null;
  concreteNormal: THREE.Texture | null;
  envReflectionMap: THREE.Texture | null;
  pcbMap: THREE.Texture | null;
  wheatMap: THREE.Texture | null;
  mustardMap: THREE.Texture | null;
  paddyMap: THREE.Texture | null;
  neemLeafMap: THREE.Texture | null;
  barkMap: THREE.Texture | null;
  barkNormal: THREE.Texture | null;
  nilgaiCoatMap: THREE.Texture | null;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  return ctx ? [canvas, ctx] : null;
}

function makeTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function loadLocalTexture(
  loader: THREE.TextureLoader | null,
  url: string,
  repeatX: number,
  repeatY: number,
  srgb: boolean,
  all: THREE.Texture[],
  clampEdge = false,
): THREE.Texture | null {
  if (!loader) return null;
  const tex = loader.load(url);
  tex.wrapS = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  all.push(tex);
  return tex;
}

export function createPoleTextures(): PoleTextureSet {
  const all: THREE.Texture[] = [];
  const loader = typeof document !== "undefined" ? new THREE.TextureLoader() : null;

  // Monocrystalline silicon solar wafer grid + finger metallization
  let solarMap: THREE.Texture | null = null;
  let solarBump: THREE.Texture | null = null;
  const sc = makeCanvas(256, 256);
  if (sc) {
    const [canvas, ctx] = sc;
    ctx.fillStyle = "#102342";
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 64) {
      for (let x = 0; x < 256; x += 64) {
        const g = ctx.createLinearGradient(x, y, x + 64, y + 64);
        g.addColorStop(0, "#142f59");
        g.addColorStop(0.5, "#1d4278");
        g.addColorStop(1, "#0f2240");
        ctx.fillStyle = g;
        ctx.fillRect(x + 2, y + 2, 60, 60);
        ctx.fillStyle = "rgba(210, 228, 248, 0.35)";
        for (let f = 8; f < 60; f += 10) ctx.fillRect(x + f, y + 2, 1, 60);
        ctx.fillStyle = "rgba(225, 236, 248, 0.72)";
        ctx.fillRect(x + 2, y + 21, 60, 2);
        ctx.fillRect(x + 2, y + 43, 60, 2);
      }
    }
    solarMap = makeTex(canvas, 3, 2, true);
    all.push(solarMap);

    const sb = makeCanvas(256, 256);
    if (sb) {
      const [bcan, bctx] = sb;
      bctx.fillStyle = "#b0b0b0";
      bctx.fillRect(0, 0, 256, 256);
      bctx.fillStyle = "#404040";
      for (let i = 0; i < 256; i += 64) {
        bctx.fillRect(i, 0, 3, 256);
        bctx.fillRect(0, i, 256, 3);
      }
      solarBump = makeTex(bcan, 3, 2, false);
      all.push(solarBump);
    }
  }

  const soilTopMap = loadLocalTexture(loader, "/textures/soil-top-albedo.png", 7, 6, true, all);
  const soilTopNormal = loadLocalTexture(loader, "/textures/soil-top-normal.png", 7, 6, false, all);
  const soilSubMap = loadLocalTexture(loader, "/textures/soil-sub-albedo.png", 3, 2, true, all);
  const soilSubNormal = loadLocalTexture(loader, "/textures/soil-sub-normal.png", 3, 2, false, all);
  const concreteMap = loadLocalTexture(loader, "/textures/concrete-albedo.png", 2, 2, true, all);
  const concreteNormal = loadLocalTexture(loader, "/textures/concrete-normal.png", 2, 2, false, all);
  const metalRough = loadLocalTexture(loader, "/textures/galvanized-roughness.png", 2, 4, false, all);
  const metalNormal = loadLocalTexture(loader, "/textures/galvanized-normal.png", 2, 4, false, all);
  const pcbMap = loadLocalTexture(loader, "/textures/pcb-atlas.png", 1, 1, true, all, true);
  const wheatMap = loadLocalTexture(loader, "/textures/wheat-blade-ear.png", 1, 1, true, all, true);
  const mustardMap = loadLocalTexture(loader, "/textures/mustard-canopy.png", 1, 1, true, all, true);
  const paddyMap = loadLocalTexture(loader, "/textures/paddy-tiller.png", 1, 1, true, all, true);
  const neemLeafMap = loadLocalTexture(loader, "/textures/neem-foliage.png", 1, 1, true, all, true);
  const barkMap = loadLocalTexture(loader, "/textures/tree-bark-albedo.png", 2, 3, true, all);
  const barkNormal = loadLocalTexture(loader, "/textures/tree-bark-normal.png", 2, 3, false, all);
  const nilgaiCoatMap = loadLocalTexture(loader, "/textures/nilgai-coat.png", 2, 2, true, all);

  // Baked 256x128 sky/sun/earth equirectangular reflection map applied selectively to metals, glass, solar & water
  let envReflectionMap: THREE.Texture | null = null;
  const ec = makeCanvas(256, 128);
  if (ec) {
    const [canvas, ctx] = ec;
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0.0, "#3578ba");
    g.addColorStop(0.45, "#a6d1eb");
    g.addColorStop(0.51, "#e8dec8");
    g.addColorStop(0.58, "#565e3a");
    g.addColorStop(1.0, "#261f16");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    const sunGrad = ctx.createRadialGradient(178, 34, 2, 178, 34, 24);
    sunGrad.addColorStop(0, "rgba(255, 250, 224, 0.95)");
    sunGrad.addColorStop(1, "rgba(255, 240, 196, 0)");
    ctx.fillStyle = sunGrad;
    ctx.fillRect(150, 8, 56, 56);
    const envTex = new THREE.CanvasTexture(canvas);
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.needsUpdate = true;
    envReflectionMap = envTex;
    all.push(envTex);
  }

  return {
    solarMap,
    solarBump,
    soilTopMap,
    soilTopNormal,
    soilSubMap,
    soilSubNormal,
    soilBump: soilTopNormal,
    metalRough,
    metalNormal,
    concreteMap,
    concreteNormal,
    envReflectionMap,
    pcbMap,
    wheatMap,
    mustardMap,
    paddyMap,
    neemLeafMap,
    barkMap,
    barkNormal,
    nilgaiCoatMap,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}

export interface PoleMaterialSet {
  metalMat: THREE.MeshStandardMaterial;
  darkMetalMat: THREE.MeshStandardMaterial;
  baseMat: THREE.MeshStandardMaterial;
  solarCellMat: THREE.MeshPhysicalMaterial;
  antennaMat: THREE.MeshStandardMaterial;
  polyMat: THREE.MeshStandardMaterial;
  shellMat: THREE.MeshStandardMaterial;
  doorMat: THREE.MeshStandardMaterial;
  gasketMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  brassMat: THREE.MeshStandardMaterial;
  wheelMat: THREE.MeshStandardMaterial;
  probeMat: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshStandardMaterial;
  all: THREE.Material[];
}

export function buildPoleMaterials(textures: PoleTextureSet): PoleMaterialSet {
  const all: THREE.Material[] = [];
  const makePhys = (params: THREE.MeshPhysicalMaterialParameters) => {
    const m = new THREE.MeshPhysicalMaterial(params);
    all.push(m);
    return m;
  };
  const makeStd = (params: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial(params);
    all.push(m);
    return m;
  };

  return {
    metalMat: makeStd({
      color: "#ced4dc",
      metalness: 0.78,
      roughness: 0.36,
      roughnessMap: textures.metalRough,
      normalMap: textures.metalNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      envMap: textures.envReflectionMap,
      envMapIntensity: 1.05,
    }),
    darkMetalMat: makeStd({
      color: "#232a31",
      metalness: 0.72,
      roughness: 0.34,
      normalMap: textures.metalNormal,
      normalScale: new THREE.Vector2(0.22, 0.22),
      envMap: textures.envReflectionMap,
      envMapIntensity: 0.9,
    }),
    baseMat: makeStd({
      color: "#aaa498",
      map: textures.concreteMap,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      metalness: 0.08,
      roughness: 0.88,
    }),
    solarCellMat: makePhys({
      color: "#224d84",
      map: textures.solarMap,
      bumpMap: textures.solarBump,
      bumpScale: 0.008,
      metalness: 0.65,
      roughness: 0.14,
      clearcoat: 0.94,
      clearcoatRoughness: 0.06,
      reflectivity: 0.95,
      envMap: textures.envReflectionMap,
      envMapIntensity: 1.35,
    }),
    antennaMat: makeStd({
      color: "#181d22",
      metalness: 0.28,
      roughness: 0.48,
    }),
    polyMat: makeStd({
      color: "#e6e0d2",
      metalness: 0.06,
      roughness: 0.44,
    }),
    // Double-sided enclosure walls & hinged door remain solid without blowing out sun highlights.
    shellMat: makeStd({
      color: "#d4cdbe",
      metalness: 0.05,
      roughness: 0.56,
      transparent: false,
      opacity: 1,
      side: THREE.DoubleSide,
    }),
    doorMat: makeStd({
      color: "#d9d2c3",
      metalness: 0.05,
      roughness: 0.55,
      side: THREE.DoubleSide,
    }),
    gasketMat: makeStd({
      color: "#181d20",
      metalness: 0.04,
      roughness: 0.92,
    }),
    glassMat: makePhys({
      color: "#144b66",
      emissive: "#1f5f80",
      emissiveIntensity: 0.45,
      metalness: 0.15,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      reflectivity: 1.0,
      envMap: textures.envReflectionMap,
      envMapIntensity: 1.5,
    }),
    brassMat: makeStd({
      color: "#c0933b",
      metalness: 0.86,
      roughness: 0.26,
      normalMap: textures.metalNormal,
      normalScale: new THREE.Vector2(0.18, 0.18),
      envMap: textures.envReflectionMap,
      envMapIntensity: 1.1,
    }),
    wheelMat: makeStd({
      color: "#b83a24",
      metalness: 0.18,
      roughness: 0.38,
    }),
    probeMat: makeStd({
      color: "#cdd4da",
      metalness: 0.9,
      roughness: 0.18,
      envMap: textures.envReflectionMap,
      envMapIntensity: 1.2,
    }),
    beaconMat: makeStd({
      color: "#f5aa36",
      emissive: "#f59f29",
      emissiveIntensity: 0.12,
      roughness: 0.12,
      metalness: 0.08,
      transparent: true,
      opacity: 0.92,
    }),
    all,
  };
}
