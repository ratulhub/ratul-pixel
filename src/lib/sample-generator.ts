import piexif from 'piexifjs';
import { makePngChunk, makePngTextChunk } from './metadata-writer';

export interface SamplePreset {
  id: string;
  label: string;
  subtitle: string;
  fileName: string;
  mimeType: string;
  build: () => Promise<Uint8Array>;
}

function drawScenicCanvas(
  width: number,
  height: number,
