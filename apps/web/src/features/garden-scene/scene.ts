// 門の内側の立体の庭を組み立てる。光と霞を置き、地形（scene-terrain.ts）、構造物（scene-structures.ts）、自然物（scene-nature.ts）の順に置く。
// 墨の絵と共有する配置は domain/layout.ts から、色は scene-colors.ts から読む。
import { Color, DirectionalLight, Fog, HemisphereLight, Scene, type Vector3 } from "three";
import { rng } from "../../shared/lib/rng";
import type { ScenePalette } from "./scene-colors";
import { addPond, addStones, plantTrees } from "./scene-nature";
import { addGateAndWalls, addLantern } from "./scene-structures";
import { farRange, ground, plain, sky } from "./scene-terrain";

/**
 * 庭の場面を組み立てる。同じ色からは同じ場面ができる。
 * @param anisotropy 地面のテクスチャの異方性フィルタの値。renderer の上限を渡す
 * @returns 場面と、和紙を掛ける 3 本の木の、枝を伸ばし始める点。STATIONS の順に並ぶ
 */
export function buildGarden(
  C: ScenePalette,
  anisotropy: number,
): { scene: Scene; boughFrom: Vector3[] } {
  const scene = new Scene();
  scene.background = new Color(C.sky); // design-system-allow: three の Color のコンストラクタで、色の値ではない
  scene.fog = new Fog(C.mist, 9, 46);
  scene.add(new HemisphereLight(C.hemiSky, C.hemiGround, C.hemiI));
  const sun = new DirectionalLight(C.sun, C.sunI);
  sun.position.set(...C.sunPos);
  sun.target.position.set(0, 0, -3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, {
    left: -13,
    right: 13,
    top: 13,
    bottom: -13,
    near: 1,
    far: 50,
  });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  scene.add(sky(C), farRange(C), ground(C, anisotropy), plain(C));

  addGateAndWalls(scene, C);
  // 石、池、木は、この 1 本の乱数の列をこの順に使う
  const R = rng(13);
  addStones(scene, C, R);
  addPond(scene, C, R);
  addLantern(scene, C);
  return { scene, boughFrom: plantTrees(scene, C, R) };
}
