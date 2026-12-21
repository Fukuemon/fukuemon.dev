import { Color, DirectionalLight, Fog, HemisphereLight, Scene, type Vector3 } from "three";
import { rng } from "../../shared/lib/rng";
import type { ScenePalette } from "./scene-colors.logic";
import { addPond, addStones, plantTrees } from "./scene-nature.adapter";
import { addGateAndWalls, addLantern } from "./scene-structures.adapter";
import { farRange, ground, plain, sky } from "./scene-terrain.adapter";

/**
 * 庭の場面を組み立てる。同じ色からは同じ場面ができる。
 * 光と霞を置き、地形、構造物、自然物の順に置く。
 * 石、池、木は、1 本の乱数の列をこの順に使う。呼ぶ順を変えると、それより後の石と木の形が変わる。
 * @param anisotropy 地面のテクスチャの異方性フィルタの値。renderer の上限を渡す
 * @returns 場面と、和紙を掛ける 3 本の木の、枝を伸ばし始める点。STATIONS の順に並ぶ
 */
export function buildGarden(
  C: ScenePalette,
  anisotropy: number,
): { scene: Scene; boughFrom: Vector3[] } {
  const scene = new Scene();
  scene.background = new Color(C.sky); // limit: scripts/check-raw-values.mts は three の Color の呼び出しを色の値と判定するので、design-system-allow で外す。直す条件: check-raw-values が Color の呼び出しを見分けるようになったとき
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
  const R = rng(13);
  addStones(scene, C, R);
  addPond(scene, C, R);
  addLantern(scene, C);
  return { scene, boughFrom: plantTrees(scene, C, R) };
}
