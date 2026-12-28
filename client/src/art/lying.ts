import { Mesh, type MeshStandardMaterial, type Object3D } from 'three';
/** Билет на тёмной лавке при красной лампе сливался с обивкой: его искали вслепую. Лежащей бумаге красим свой материал светлее. Сама она не светится: погас фонарь — погасла и бумага. */
const made = new Map<MeshStandardMaterial, MeshStandardMaterial>();
export const lying = (o: Object3D): void => {
  o.traverse((n) => {
    const m = n as Mesh, src = m.material as MeshStandardMaterial | undefined; if (!m.isMesh || !src?.isMeshStandardMaterial) return; let c = made.get(src);
    if (!c) { c = src.clone(); c.defines = { ...src.defines }; c.onBeforeCompile = src.onBeforeCompile; c.customProgramCacheKey = src.customProgramCacheKey; c.color.setRGB(src.color.r * 2, src.color.g * 2.25, src.color.b * 2.9); made.set(src, c); } m.material = c;
  });
};
