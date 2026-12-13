declare module 'jpeg-js' {
  export interface DecodedJpeg {
    width: number;
    height: number;
    data: Uint8Array;
  }

  export function decode(
    jpegData: Uint8Array | ArrayBuffer,
    options?: {
      useTArray?: boolean;
      colorTransform?: boolean;
      formatAsRGBA?: boolean;
      tolerantDecoding?: boolean;
      maxResolutionInMP?: number;
      maxMemoryUsageInMB?: number;
    },
  ): DecodedJpeg;
}
