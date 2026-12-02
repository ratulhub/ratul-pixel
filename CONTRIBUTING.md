# Contributing to Ratul-Pixel

Thank you for your interest in contributing to **Ratul-Pixel**! Everything in this repository is built to keep image metadata inspection and editing fast, transparent, and 100% client-side.

## Getting Started

1. **Fork and clone** the repository:
   ```bash
   git clone https://github.com/ratulhub/ratul-pixel.git
   cd ratul-pixel
   ```
2. **Install dependencies** (Node.js 20+ recommended):
   ```bash
   npm install
   ```
3. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

## Quality Checks

Before opening a pull request, make sure both type-checking and the production build pass cleanly:

```bash
npm run typecheck
npm run build
```

## Areas Where Contributions Are Welcome

- **AI metadata parsers** (`src/lib/ai-parsers.ts`): Support for additional image generators, workflow schemas, or provenance extensions.
- **Container & binary decoders** (`src/lib/binary-parsers.ts`, `src/lib/metadata-parser.ts`): Improved handling for AVIF, HEIC, TIFF, RAW sidecars, and XMP namespaces.
- **Lossless metadata writing** (`src/lib/metadata-writer.ts`): Extended tag writing for additional container formats.
- **Accessibility & keyboard navigation** (`src/components/`): Screen reader refinements and keyboard shortcuts.

## Privacy Guarantee

All contributions must preserve Ratul-Pixel's core guarantee: **user images must never be uploaded or transmitted to any remote server**.
