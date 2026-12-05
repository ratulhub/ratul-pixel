<div align="center">

# Ratul-Pixel

**Browser-native EXIF, IPTC, XMP, GPS, and AI generation metadata inspector and editor.**

[![CI](https://github.com/ratulhub/ratul-pixel/actions/workflows/ci.yml/badge.svg)](https://github.com/ratulhub/ratul-pixel/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2c7a5b.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15-black.svg)](https://nextjs.org)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fratulhub%2Fratul-pixel)

</div>

Ratul-Pixel is an open-source, light-first web workbench for inspecting, filtering, editing, and stripping photo and AI metadata completely inside your browser. Every file stays in local browser memory and is never uploaded to any server.

## Features

- **Full grouped metadata table**: Inspect `File`, `IFD0`, `ExifIFD`, `GPS`, `IPTC`, `XMP`, `PNG`, `ICC_Profile`, `JFIF`, `JUMBF`, and `Composite` tags with live search highlighting, column sorting, raw value mode (`-n`), group rail visibility toggles, and quick-filter chips (`AI`, `Prompts`, `Models`, `Provenance`, `Dates and times`, `GPS`, `Converted`, `Tag ID`).
- **AI generation & provenance inspection**: Parses prompts, negative prompts, models, LoRAs, hashes, samplers, schedulers, steps, CFG, seeds, and multi-pass ComfyUI workflows (with `.json` workflow download) across AUTOMATIC1111, Forge, reForge, SD.Next, Civitai, ComfyUI, InvokeAI, NovelAI, Fooocus, SwarmUI, Draw Things, Easy Diffusion, and Midjourney. Displays C2PA Content Credentials (explicitly marked *Not verified*), IPTC Digital Source Type, and AI training rights signals.
- **Lossless client-side editing & stripping**: Stage individual tag edits, add new tags, delete tags, remove GPS data, remove AI metadata, or strip all metadata, then save and download the modified JPEG or PNG directly from the browser without re-compressing pixels.
- **Live ExifTool command bar & exports**: Displays the exact ExifTool read or staged write command ready to copy, and exports visible rows as RFC 4180 CSV, tab-separated plain text, or ExifTool-compatible JSON.
- **Built-in sample specimens**: Inspect realistic camera EXIF + GPS, Forge/A1111, ComfyUI multi-pass workflow, and C2PA/IPTC provenance specimens immediately on load, or open, drag-drop, or paste (`Ctrl+V`) your own images.

## Quick Start

```bash
git clone https://github.com/ratulhub/ratul-pixel.git
cd ratul-pixel
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local Next.js development server |
| `npm run typecheck` | Run TypeScript strict type checking (`tsc --noEmit`) |
| `npm run build` | Create an optimized production build |
| `npm run start` | Serve the production build locally |

## Deploying to Vercel

1. Fork or push this repository to your GitHub account (`https://github.com/ratulhub/ratul-pixel`).
2. Import the repository in [Vercel](https://vercel.com/new).
3. Vercel automatically detects Next.js using [vercel.json](vercel.json) and deploys with zero extra configuration.

## Contributing & Community

- Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.
- Review [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [SECURITY.md](SECURITY.md).
- Read [PRIVACY.md](PRIVACY.md) for our client-side privacy architecture.

## License

Released under the [MIT License](LICENSE).
