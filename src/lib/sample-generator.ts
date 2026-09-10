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
  ctx.strokeRect(48, 48, width - 96, height - 96);

  // Diagonal light shafts
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.moveTo(width * 0.12, 48);
  ctx.lineTo(width * 0.44, 48);
  ctx.lineTo(width * 0.72, height - 48);
  ctx.lineTo(width * 0.36, height - 48);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Focal lens circles
  ctx.save();
  ctx.strokeStyle = palette.accent;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(width * 0.62, height * 0.44, Math.min(width, height) * 0.24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(width * 0.62, height * 0.44, Math.min(width, height) * 0.14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Horizon silhouette
  ctx.fillStyle = palette.line;
  ctx.globalAlpha = 0.25;
  ctx.fillRect(48, height * 0.72, width - 96, 1.5);
  ctx.globalAlpha = 1;

  // Clean technical specimen caption inside sample image
  ctx.fillStyle = palette.line;
  ctx.font = '600 28px sans-serif';
  ctx.fillText(palette.title, 76, height - 114);
  ctx.font = '400 17px monospace';
  ctx.fillText(palette.detail, 76, height - 80);

  return canvas;
}

async function canvasToUint8(canvas: HTMLCanvasElement, mime: string, quality = 0.92): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b!), mime, quality)
  );
  return new Uint8Array(await blob.arrayBuffer());
}

function injectPngChunksBeforeIend(pngBytes: Uint8Array, chunks: Uint8Array[]): Uint8Array {
  const dec = new TextDecoder('latin1');
  let iendOffset = pngBytes.length - 12;
  let offset = 8;
  while (offset + 12 <= pngBytes.length) {
    const view = new DataView(pngBytes.buffer, pngBytes.byteOffset + offset, 8);
    const len = view.getUint32(0, false);
    const type = dec.decode(pngBytes.subarray(offset + 4, offset + 8));
    if (type === 'IEND') {
      iendOffset = offset;
      break;
    }
    offset += 12 + len;
  }

  const extraLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(pngBytes.length + extraLen);
  out.set(pngBytes.subarray(0, iendOffset), 0);
  let pos = iendOffset;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  out.set(pngBytes.subarray(iendOffset), pos);
  return out;
}

function uint8ToBinary(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x8000) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 0x8000)));
  }
  return parts.join('');
}

function binaryToUint8(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
