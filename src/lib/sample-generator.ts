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
  palette: { bg1: string; bg2: string; accent: string; line: string; title: string; detail: string }
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, palette.bg1);
  grad.addColorStop(1, palette.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural / photographic framing geometry
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 2;
