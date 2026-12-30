/** 庭のイントロの E2E が読み取る要素の色 */
export type Colors = {
  bg: string;
  border: string;
  text: string;
};

declare global {
  interface Window {
    __classes: string[];
    __classTimes?: Record<string, number>;
    __jumped?: {
      headingTop: number;
      scrollY: number;
      opacity: string;
      canvasPngBase64: string;
    };
    __skip?: {
      beforeTint?: Colors;
      paper?: string;
      gaps?: number[];
      duration?: string;
      colorTransition?: boolean;
      enter?: Colors;
    };
    __pine?: number;
    __inkLeft?: number;
  }
}
