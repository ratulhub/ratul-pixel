import type { Metadata } from 'next';
import { DM_Mono, Instrument_Sans, Schibsted_Grotesk } from 'next/font/google';
import './globals.css';

const schibsted = Schibsted_Grotesk({
  subsets: ['latin'],
  weight: ['700'],
  variable: '--font-schibsted',
  display: 'swap',
});

