import type { TextRange } from '@/lib/types';

interface HighlightTextProps {
  text: string;
  ranges: TextRange[];
}

export function HighlightText({ text, ranges }: HighlightTextProps) {
  if (!ranges || ranges.length === 0) {
    return <>{text}</>;
  }

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  ranges.forEach((r, idx) => {
    if (r.start > cursor) {
