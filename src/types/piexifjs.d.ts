declare module 'piexifjs' {
  export interface ExifDict {
    '0th'?: Record<number, unknown>;
    Exif?: Record<number, unknown>;
    GPS?: Record<number, unknown>;
    Interop?: Record<number, unknown>;
    '1st'?: Record<number, unknown>;
    thumbnail?: string | null;
  }

  export const ImageIFD: Record<string, number>;
  export const ExifIFD: Record<string, number>;
  export const GPSIFD: Record<string, number>;
  export const InteropIFD: Record<string, number>;

  export function load(jpegDataUrlOrBinary: string): ExifDict;
  export function dump(exifObj: ExifDict): string;
  export function insert(exifBytes: string, jpegDataUrlOrBinary: string): string;
  export function remove(jpegDataUrlOrBinary: string): string;
}
