import type { Metadata } from 'next';
import { DM_Mono, Instrument_Sans, Schibsted_Grotesk } from 'next/font/google';
import './globals.css';

const schibsted = Schibsted_Grotesk({
  subsets: ['latin'],
  weight: ['700'],
  variable: '--font-schibsted',
  display: 'swap',
});

const instrument = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-instrument',
  display: 'swap',
});

const dmMono = DM_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-dm-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Ratul-Pixel: EXIF and AI Metadata Inspector',
  description:
    'Inspect, filter, edit, and strip EXIF, IPTC, XMP, GPS, ComfyUI, AUTOMATIC1111, and C2PA metadata directly in your browser.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${schibsted.variable} ${instrument.variable} ${dmMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
