export {};

declare global {
  interface Window {
    /** 止めている組み立てを再開する */
    __releaseBuild?: () => void;
  }
}
