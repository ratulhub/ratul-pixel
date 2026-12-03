# Security Policy

## Client-Side Processing Model

Ratul-Pixel parses, inspects, edits, and strips image metadata entirely inside the user's browser memory. No image bytes, EXIF tags, GPS coordinates, or AI prompts are uploaded to any server.

## Supported Versions

| Version | Supported |
| --- | --- |
| `1.x` (`main`) | Yes |

## Reporting a Vulnerability

If you discover a security issue (for example, an XSS vector via crafted EXIF/XMP/PNG metadata strings, a parser crash/DoS, or a dependency vulnerability):

1. **Please do not open a public GitHub issue** with exploit payloads before a fix is ready.
2. Contact the maintainer directly at `06224205101026@student.kyau.edu.bd` or use GitHub Private Vulnerability Reporting if enabled.
3. Include steps to reproduce, affected browser/environment, and any sample metadata snippet.

Reports are acknowledged as soon as possible and patched in the next release.
