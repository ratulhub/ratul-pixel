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
  {
    id: 'kyoto-exif',
    label: 'Camera EXIF + GPS',
    subtitle: 'Fujifilm X-T5 JPEG',
    fileName: 'kyoto_morning_35mm.jpg',
    mimeType: 'image/jpeg',
    build: async () => {
      const canvas = drawScenicCanvas(1200, 800, {
        bg1: '#eef2eb',
        bg2: '#d9e5db',
        accent: '#2c7a5b',
        line: '#1f332c',
        title: 'KYOTO MORNING SPECIMEN',
        detail: 'FUJIFILM X-T5  |  XF 35mm f/1.4 R  |  1/500 s  f/2.0  ISO 400',
      });
      const rawJpeg = await canvasToUint8(canvas, 'image/jpeg', 0.92);
      const exifObj = {
        '0th': {
          [piexif.ImageIFD.Make]: 'FUJIFILM',
          [piexif.ImageIFD.Model]: 'X-T5',
          [piexif.ImageIFD.Software]: 'Digital Camera X-T5 Ver 3.01',
          [piexif.ImageIFD.DateTime]: '2026:11:18 07:42:19',
          [piexif.ImageIFD.Artist]: 'Ratul Studio',
          [piexif.ImageIFD.Copyright]: 'Sample photo for Ratul-Pixel inspection',
          [piexif.ImageIFD.ImageDescription]: 'Morning light along Shirakawa Canal in Higashiyama',
          [piexif.ImageIFD.Orientation]: 1,
        },
        Exif: {
          [piexif.ExifIFD.DateTimeOriginal]: '2026:11:18 07:42:19',
          [piexif.ExifIFD.DateTimeDigitized]: '2026:11:18 07:42:19',
          [piexif.ExifIFD.ExposureTime]: [1, 500],
          [piexif.ExifIFD.FNumber]: [20, 10],
          [piexif.ExifIFD.ISOSpeedRatings]: 400,
          [piexif.ExifIFD.FocalLength]: [350, 10],
          [piexif.ExifIFD.FocalLengthIn35mmFilm]: 53,
          [piexif.ExifIFD.ExposureBiasValue]: [-33, 100],
          [piexif.ExifIFD.MeteringMode]: 5,
          [piexif.ExifIFD.Flash]: 16,
          [piexif.ExifIFD.WhiteBalance]: 0,
          [piexif.ExifIFD.ColorSpace]: 1,
          [piexif.ExifIFD.LensMake]: 'FUJIFILM',
          [piexif.ExifIFD.LensModel]: 'XF35mmF1.4 R',
          [piexif.ExifIFD.UserComment]: 'ASCII\0\0\0Classic Chrome film simulation, handheld',
        },
        GPS: {
          [piexif.GPSIFD.GPSLatitudeRef]: 'N',
          [piexif.GPSIFD.GPSLatitude]: [
            [35, 1],
            [0, 1],
            [4176, 100],
          ],
          [piexif.GPSIFD.GPSLongitudeRef]: 'E',
          [piexif.GPSIFD.GPSLongitude]: [
            [135, 1],
            [46, 1],
            [516, 100],
          ],
          [piexif.GPSIFD.GPSAltitudeRef]: 0,
          [piexif.GPSIFD.GPSAltitude]: [524, 10],
          [piexif.GPSIFD.GPSDateStamp]: '2026:11:18',
        },
      };
      const exifBytes = piexif.dump(exifObj);
      const outStr = piexif.insert(exifBytes, uint8ToBinary(rawJpeg));
      return binaryToUint8(outStr);
    },
  },
  {
    id: 'forge-a1111',
    label: 'AUTOMATIC1111 / Forge',
    subtitle: 'AI Prompt + LoRAs PNG',
    fileName: 'botanical_greenhouse_forge.png',
    mimeType: 'image/png',
    build: async () => {
      const canvas = drawScenicCanvas(1024, 1024, {
        bg1: '#f4f0e6',
        bg2: '#d5e4d8',
        accent: '#1f6e52',
        line: '#1a2f28',
        title: 'BOTANICAL STUDIO STUDY',
        detail: 'Forge SDXL  |  DPM++ 2M Karras  |  28 Steps  |  CFG 6.5',
      });
      const basePng = await canvasToUint8(canvas, 'image/png');
      const infotext = [
        'sunlit Victorian glasshouse interior with monstera and ceramic vessels on warm travertine bench, morning window shafts, medium format film grain, crisp botanical detail <lora:botanical_film_v2:0.75> <lora:daylight_architect:0.45>',
        'Negative prompt: oversaturated, neon glow, plastic skin, watermark, blurry foreground, chromatic aberration',
        'Steps: 28, Sampler: DPM++ 2M, Schedule type: Karras, CFG scale: 6.5, Seed: 3918472610, Size: 1024x1024, Model hash: 8c9d4e21af, Model: juggernautXL_ragnarok, VAE: sdxl_vae.safetensors, Clip skip: 2, Denoising strength: 0.42, Hires upscale: 1.5, Hires steps: 14, Hires upscaler: 4x-UltraSharp, Lora hashes: "botanical_film_v2: 7c6bad76eb54, daylight_architect: 3f90c21a4b88", Version: f2.0.1v1.10.1-previous-669',
      ].join('\n');

      return injectPngChunksBeforeIend(basePng, [
        makePngTextChunk('parameters', infotext),
        makePngTextChunk('Software', 'Stable Diffusion WebUI Forge'),
      ]);
    },
  },
  {
    id: 'comfyui-workflow',
    label: 'ComfyUI Workflow',
    subtitle: 'Multi-pass Graph PNG',
    fileName: 'timber_pavilion_comfyui.png',
    mimeType: 'image/png',
    build: async () => {
      const canvas = drawScenicCanvas(1152, 896, {
        bg1: '#eff3ee',
        bg2: '#cfdcd4',
        accent: '#286c58',
        line: '#1b2b26',
        title: 'TIMBER PAVILION GRAPH',
        detail: 'ComfyUI  |  9 Nodes  |  2 Sampler Passes  |  Exportable .json',
      });
      const basePng = await canvasToUint8(canvas, 'image/png');

      const comfyPrompt = {
        '1': {
          class_type: 'CheckpointLoaderSimple',
          inputs: { ckpt_name: 'flux1-dev-fp8.safetensors' },
          _meta: { title: 'Load Checkpoint' },
        },
        '2': {
          class_type: 'LoraLoader',
          inputs: {
            lora_name: 'nordic_timber_arch_v3.safetensors',
            strength_model: 0.8,
            strength_clip: 0.8,
            model: ['1', 0],
            clip: ['1', 1],
          },
          _meta: { title: 'Load LoRA' },
        },
        '3': {
          class_type: 'CLIPTextEncode',
          inputs: {
            text: 'minimalist cedar timber pavilion beside calm pond, overcast Nordic daylight, architectural photography, 24mm tilt-shift lens, natural paper tones',
            clip: ['2', 1],
          },
          _meta: { title: 'Positive Prompt' },
        },
        '4': {
          class_type: 'CLIPTextEncode',
          inputs: {
            text: 'cgi render, harsh shadows, oversaturated sky, text, logo',
            clip: ['2', 1],
          },
          _meta: { title: 'Negative Prompt' },
        },
        '5': {
          class_type: 'EmptyLatentImage',
          inputs: { width: 1152, height: 896, batch_size: 1 },
          _meta: { title: 'Empty Latent' },
        },
        '6': {
          class_type: 'KSampler',
          inputs: {
            seed: 88240195321,
            steps: 24,
            cfg: 3.5,
            sampler_name: 'euler',
            scheduler: 'simple',
            denoise: 1.0,
            model: ['2', 0],
            positive: ['3', 0],
            negative: ['4', 0],
            latent_image: ['5', 0],
          },
          _meta: { title: 'Base Pass' },
        },
        '7': {
          class_type: 'KSampler',
          inputs: {
            seed: 88240195322,
            steps: 10,
            cfg: 3.0,
            sampler_name: 'dpmpp_2m',
            scheduler: 'karras',
            denoise: 0.35,
            model: ['2', 0],
            positive: ['3', 0],
            negative: ['4', 0],
            latent_image: ['6', 0],
          },
          _meta: { title: 'Detail Refine Pass' },
        },
        '8': {
          class_type: 'VAELoader',
          inputs: { vae_name: 'ae.safetensors' },
          _meta: { title: 'Load VAE' },
        },
        '9': {
          class_type: 'VAEDecode',
          inputs: { samples: ['7', 0], vae: ['8', 0] },
          _meta: { title: 'VAE Decode' },
        },
      };

      const comfyWorkflow = {
        last_node_id: 9,
        last_link_id: 11,
        nodes: Object.entries(comfyPrompt).map(([id, n], idx) => ({
          id: Number(id),
          type: n.class_type,
          pos: [120 + (idx % 3) * 340, 80 + Math.floor(idx / 3) * 220],
          size: [280, 140],
          title: n._meta.title,
        })),
        links: [],
        version: 0.4,
      };

      return injectPngChunksBeforeIend(basePng, [
        makePngTextChunk('prompt', JSON.stringify(comfyPrompt)),
        makePngTextChunk('workflow', JSON.stringify(comfyWorkflow)),
      ]);
    },
  },
  {
    id: 'c2pa-provenance',
    label: 'C2PA + IPTC Provenance',
    subtitle: 'AI Credentials PNG',
    fileName: 'editorial_ceramic_provenance.png',
    mimeType: 'image/png',
    build: async () => {
      const canvas = drawScenicCanvas(1080, 760, {
        bg1: '#f5f2e8',
        bg2: '#e1e8de',
        accent: '#2c765a',
        line: '#22332c',
        title: 'CONTENT PROVENANCE SPECIMEN',
        detail: 'IPTC trainedAlgorithmicMedia  |  TDM Opt-Out  |  C2PA Box',
      });
      const basePng = await canvasToUint8(canvas, 'image/png');

      const xmpXml = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
      xmlns:xmp="http://ns.adobe.com/xap/1.0/"
      xmlns:iptcExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"
      xmlns:plus="http://ns.useplus.org/ldf/xmp/1.0/"
      xmlns:tdm="http://www.w3.org/ns/tdmrep/"
      xmp:CreatorTool="Studio Generative Engine 4.2"
      iptcExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"
      plus:DataMining="http://ns.useplus.org/ldf/vocab/DMI-PROHIBITED"
      tdm:reservation="1">
      <dc:description xmlns:dc="http://purl.org/dc/elements/1.1/">
        <rdf:Alt><rdf:li xml:lang="x-default">Hand-thrown stoneware pitcher on sunlit linen table</rdf:li></rdf:Alt>
      </dc:description>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

      // Add a minimal C2PA-labeled JUMBF caBX chunk so C2PA inspection is demonstrated cleanly
      const c2paPayload = new TextEncoder().encode(
        'jumb\0c2pa.manifest\0OpenAI API\0c2pa.created\0http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia'
      );
      const cabx = makePngChunk('caBX', c2paPayload);

      return injectPngChunksBeforeIend(basePng, [
        makePngTextChunk('XML:com.adobe.xmp', xmpXml),
        makePngTextChunk('Description', 'Hand-thrown stoneware pitcher on sunlit linen table'),
        cabx,
      ]);
    },
  },
];
