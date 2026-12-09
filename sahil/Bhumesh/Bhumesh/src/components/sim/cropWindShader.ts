import * as THREE from "three";

export interface CropWindUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
  uWindDir: { value: THREE.Vector2 };
}

export const CROP_WIND_CACHE_KEY = "bhumesh-crop-wind-v2";

/**
 * Attaches GPU vertex wind sway to instanced foliage/crop materials without mutating
 * matrices on the CPU every frame. Roots stay anchored at `y <= 0.08`, and world `uWindDir`
 * is inverted cleanly through each tuft's instanced XZ basis so all rows sway downwind.
 */
export function applyCropWindShader(
  material: THREE.MeshStandardMaterial,
  uniforms: CropWindUniforms,
): void {
  material.customProgramCacheKey = () => CROP_WIND_CACHE_KEY;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uWindDir = uniforms.uWindDir;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime;
uniform float uWindStrength;
uniform vec2 uWindDir;`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed = vec3( position );
float swayH = smoothstep(0.08, 0.92, clamp(position.y, 0.0, 1.5));
#ifdef USE_INSTANCING
  vec2 plantWorld = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
  float gustPhase = plantWorld.x * 0.72 + plantWorld.y * 0.54;
  vec2 col0 = instanceMatrix[0].xz;
  vec2 col2 = instanceMatrix[2].xz;
  float detXZ = col0.x * col2.y - col2.x * col0.y;
  vec2 localWind = abs(detXZ) > 1e-4
    ? vec2(col2.y * uWindDir.x - col2.x * uWindDir.y, -col0.y * uWindDir.x + col0.x * uWindDir.y) / detXZ
    : uWindDir;
#else
  float gustPhase = position.x * 0.5 + position.z * 0.5;
  vec2 localWind = uWindDir;
#endif
float gust = sin(uTime * 1.9 + gustPhase) * 0.55 + sin(uTime * 3.1 + gustPhase * 1.7) * 0.25 + 0.35;
transformed.xz += localWind * (uWindStrength * swayH * swayH * gust);
transformed.y -= abs(uWindStrength * gust) * swayH * 0.035;`,
      );
  };
  material.needsUpdate = true;
}
