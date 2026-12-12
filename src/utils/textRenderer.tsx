import type { ReactNode } from 'react';

interface RichTextProps {
  text: string;
  className?: string;
}

type TextBlock =
  | { type: 'text'; content: string }
  | { type: 'codeblock'; content: string };

function splitCodeBlocks(input: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  const fenceRegex = /```(?:[a-zA-Z0-9_+-]*\r?\n)?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      blocks.push({
        type: 'text',
        content: input.slice(lastIndex, match.index),
      });
    }

    const rawCode = match[1].replace(/^\r?\n/, '').replace(/\r?\n$/, '');
    blocks.push({
      type: 'codeblock',
      content: rawCode,
    });

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < input.length) {
    blocks.push({
      type: 'text',
      content: input.slice(lastIndex),
    });
  }

  return blocks;
}

function renderInlineCode(
  text: string,
  inlineClassName: string,
  keyPrefix: string,
): ReactNode[] {
  const parts: ReactNode[] = [];
  const inlineRegex = /`([^`\n]+)`/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let segmentIndex = 0;

  while ((match = inlineRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    parts.push(
      <code key={`${keyPrefix}-code-${segmentIndex}`} className={inlineClassName}>
        {match[1]}
      </code>,
    );

    segmentIndex += 1;
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export function RichText({ text, className = '' }: RichTextProps) {
  const blocks = splitCodeBlocks(text);

  const inlineClassName =
    'rounded-sm bg-[#1A1A17] px-1.5 py-0.5 font-mono text-[0.88em] text-inherit';
  const blockClassName =
    'my-3.5 overflow-x-auto rounded-sm bg-[#1A1A17] px-4 py-3 font-mono text-[min(0.88em,15.5px)] leading-[1.6] text-inherit';

  const hasCodeBlock = blocks.some((b) => b.type === 'codeblock');

  if (!hasCodeBlock) {
    return (
      <span className={`whitespace-pre-wrap break-words ${className}`}>
        {renderInlineCode(text, inlineClassName, 'single')}
      </span>
    );
  }

  return (
    <div className={`space-y-1.5 break-words ${className}`}>
      {blocks.map((block, index) => {
        if (block.type === 'codeblock') {
          return (
            <pre key={`block-${index}`} className={blockClassName}>
              <code>{block.content}</code>
            </pre>
          );
        }

        const trimmedEdges = block.content.replace(/^\r?\n+|\r?\n+$/g, '');
        if (!trimmedEdges) {
          return null;
        }

        return (
          <div key={`block-${index}`} className="whitespace-pre-wrap">
            {renderInlineCode(trimmedEdges, inlineClassName, `block-${index}`)}
          </div>
        );
      })}
    </div>
  );
}
