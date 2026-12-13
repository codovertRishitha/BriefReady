import React from 'react';

/**
 * Safe, zero-dependency Markdown preview renderer returning pure React elements.
 * Never uses `dangerouslySetInnerHTML`, preventing HTML/script injection.
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${partIdx++}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`${keyPrefix}-i-${partIdx++}`} className="italic text-ink-secondary">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${partIdx++}`}
          className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function MarkdownPreview({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      i += 1;
      continue;
    }

    if (/^---+$/.test(line)) {
      blocks.push(<hr key={`hr-${i}`} className="my-4 border-line" />);
      i += 1;
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push(
        <h3 key={`h3-${i}`} className="mt-5 mb-2 text-sm font-semibold text-ink">
          {renderInline(line.slice(4), `h3-${i}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    if (line.startsWith('## ')) {
      blocks.push(
        <h2
          key={`h2-${i}`}
          className="mt-6 mb-2 border-b border-line pb-1.5 text-base font-semibold text-ink"
        >
          {renderInline(line.slice(3), `h2-${i}`)}
        </h2>
      );
      i += 1;
      continue;
    }

    if (line.startsWith('# ')) {
      blocks.push(
        <h1 key={`h1-${i}`} className="mb-3 text-xl font-bold tracking-tight text-ink">
          {renderInline(line.slice(2), `h1-${i}`)}
        </h1>
      );
      i += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      const start = i;
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        const text = lines[i].trim().replace(/^[-*]\s+/, '');
        items.push(
          <li key={`ul-${i}`} className="leading-relaxed text-ink-secondary">
            {renderInline(text, `ul-${i}`)}
          </li>
        );
        i += 1;
      }
      blocks.push(
        <ul key={`ul-blk-${start}`} className="my-2 list-disc space-y-1.5 pl-5 text-sm">
          {items}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      const start = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const text = lines[i].trim().replace(/^\d+\.\s+/, '');
        items.push(
          <li key={`ol-${i}`} className="leading-relaxed text-ink-secondary">
            {renderInline(text, `ol-${i}`)}
          </li>
        );
        i += 1;
      }
      blocks.push(
        <ol key={`ol-blk-${start}`} className="my-2 list-decimal space-y-1.5 pl-5 text-sm">
          {items}
        </ol>
      );
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="my-2 text-sm leading-relaxed text-ink-secondary">
        {renderInline(line, `p-${i}`)}
      </p>
    );
    i += 1;
  }

  if (blocks.length === 0) {
    return (
      <p className="text-sm text-ink-muted italic">
        No project brief content yet. Switch to Edit mode or regenerate the brief.
      </p>
    );
  }

  return <article className="max-w-none">{blocks}</article>;
}
