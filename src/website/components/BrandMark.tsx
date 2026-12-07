import React from 'react';

interface BrandMarkProps {
  logoUrl?: string;
  compact?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ logoUrl, compact = false }) => {
  const src = logoUrl || '/brand/logo-256.webp';
  return (
    <span className="inline-flex items-center gap-3.5 select-none">
      <img
        src={src}
        alt="Atomic Frontline"
        className="h-10 w-10 object-cover object-[50%_30%]"
        draggable={false}
      />
      {!compact && (
        <span className="font-display text-xl sm:text-2xl font-bold tracking-[0.14em] text-[#F3F3F3] uppercase">
          ATOMIC FRONTLINE
        </span>
      )}
    </span>
  );
};
