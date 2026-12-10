import React from 'react';

interface KineticTextProps {
  text: string;
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'span';
  className?: string;
  delayMs?: number;
  stepMs?: number;
}

export const KineticText: React.FC<KineticTextProps> = ({
  text,
  as: Tag = 'h2',
  className = '',
  delayMs = 0,
  stepMs = 45,
}) => {
  const words = text.split(/\s+/).filter(Boolean);

  return (
    <Tag className={className} aria-label={text}>
      {words.map((word, idx) => (
        <span key={`${word}-${idx}`} aria-hidden="true" className="inline-block overflow-hidden align-bottom mr-[0.26em] last:mr-0">
          <span
            className="inline-block af-mask-up"
            style={{ animationDelay: `${delayMs + idx * stepMs}ms` }}
          >
            {word}
          </span>
        </span>
      ))}
    </Tag>
  );
};
