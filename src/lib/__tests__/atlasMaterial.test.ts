// @vitest-environment node
import * as T from "three";
import { describe, expect, it, vi } from "vitest";
import { tissueMaterial } from "../atlasMaterial";

function prepare(material: T.MeshStandardMaterial) {
  // Exercise Three's actual shader templates. If a chunk is renamed, a
  // string replacement can silently drop one of the surface effects.
  const shader = {
    ...T.ShaderLib.standard,
    uniforms: T.UniformsUtils.clone(T.ShaderLib.standard.uniforms)
  } as Parameters<typeof material.onBeforeCompile>[0];
  material.onBeforeCompile(shader, {} as T.WebGLRenderer);
  return shader;
}

describe("atlas tissue materials", () => {
  it.each([true, false])("retains both live pin uniforms and surface shading for bone=%s", (bone) => {
    const region = { value: 0 };
    const primary = { value: 42 };
    const secondary = { value: 17 };
    const material = tissueMaterial(bone, region, primary, secondary);
    const { uniforms, vertexShader, fragmentShader } = prepare(material);
    expect(uniforms.region).toBe(region);
    expect(uniforms.selected).toBe(primary);
    expect(uniforms.secondary).toBe(secondary);
    expect(vertexShader).toContain("surface = vec4(");
    expect(fragmentShader).toContain("surface.w-selected");
    expect(fragmentShader).toContain("surface.w-secondary");
    expect(fragmentShader).toContain("roughnessFactor = clamp(");
    expect(fragmentShader).toContain("dFdx(transverse)");
    material.dispose();
  });

  it("filters detail at a distance and releases the tile when the atlas is disposed", () => {
    const material = tissueMaterial(false, { value: 0 }, { value: 0 });
    const shader = prepare(material);
    expect(shader.uniforms.secondary.value).toBe(0);
    const tile = shader.uniforms.tissueMap.value as T.DataTexture;
    expect(tile.generateMipmaps).toBe(true);
    expect(tile.minFilter).toBe(T.LinearMipmapLinearFilter);
    const disposed = vi.fn();
    tile.addEventListener("dispose", disposed);
    material.dispose();
    expect(disposed).toHaveBeenCalledOnce();
  });
});
