/** 鯉、波紋、砂の輪の描画の呼び出しと、呼び出しの前後で変わった画素 */
type DrawTally = {
  calls: number;
  pixels: number;
  /** 変わった画素の x と y の和。`pixels` で割ると重心になる */
  sumX: number;
  sumY: number;
};

interface Window {
  __draws: {
    on: boolean;
    all: number;
    koi: DrawTally;
    pond: DrawTally;
    sand: DrawTally;
  };
}
