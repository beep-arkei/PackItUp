import React from 'react';
import { parseMinecraftText } from '../../core/minecraftText';

interface MinecraftTextPreviewProps {
  text: string;
  defaultColor?: string;
  className?: string;
}

export const MinecraftTextPreview: React.FC<MinecraftTextPreviewProps> = ({
  text,
  defaultColor = '#ffffff',
  className = '',
}) => {
  const lines = text.split('\n');
  return (
    <div className={`font-mc-preview leading-snug ${className}`}>
      {lines.map((line, lineIdx) => {
        const spans = parseMinecraftText(line, defaultColor);
        return (
          <div key={lineIdx} className="min-h-[1.2em] whitespace-pre-wrap break-words">
            {spans.length === 0 ? (
              <span>&nbsp;</span>
            ) : (
              spans.map((span, idx) => (
                <span
                  key={idx}
                  className={span.obfuscated ? 'mc-obfuscated' : undefined}
                  style={{
                    color: span.color,
                    fontWeight: span.bold ? 700 : 400,
                    fontStyle: span.italic ? 'italic' : 'normal',
                    textDecoration:
                      span.underline && span.strikethrough
                        ? 'underline line-through'
                        : span.underline
                          ? 'underline'
                          : span.strikethrough
                            ? 'line-through'
                            : 'none',
                    textShadow: '1px 1px 0 rgba(0,0,0,0.65)',
                  }}
                >
                  {span.text}
                </span>
              ))
            )}
          </div>
        );
      })}
    </div>
  );
};
