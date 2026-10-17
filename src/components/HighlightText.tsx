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
      nodes.push(<span key={`t-${idx}`}>{text.slice(cursor, r.start)}</span>);
    }
    nodes.push(
      <mark key={`m-${idx}`} className="rp-mark">
        {text.slice(r.start, r.start + r.length)}
      </mark>
    );
    cursor = r.start + r.length;
  });

  if (cursor < text.length) {
    nodes.push(<span key="tail">{text.slice(cursor)}</span>);
  }

  return <>{nodes}</>;
}
