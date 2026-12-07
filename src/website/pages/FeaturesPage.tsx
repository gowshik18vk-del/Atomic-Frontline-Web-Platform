import React, { useState } from 'react';
import type { FeatureItem, SiteContent } from '../types';

interface FeaturesPageProps {
  content: SiteContent;
}

const CATEGORIES: Array<'ALL' | FeatureItem['category']> = [
  'ALL',
  'Combat',
  'Maps and Environments',
  'Weapons and Equipment',
  'Multiplayer',
  'Game Modes',
  'Performance and Graphics',
];

export const FeaturesPage: React.FC<FeaturesPageProps> = ({ content }) => {
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | FeatureItem['category']>('ALL');

  const items =
    selectedCategory === 'ALL'
      ? content.features
      : content.features.filter((f) => f.category === selectedCategory);

  return (
    <main className="mx-auto max-w-7xl px-5 sm:px-8 pt-36 pb-20 bg-[#101114] text-[#F3F3F3]">
      <header className="mb-12 max-w-4xl">
        <h1 className="font-display font-bold uppercase leading-[0.86] text-6xl sm:text-8xl mb-6">
          FEATURES
        </h1>
        <p className="text-lg text-[#A0A3A8]">
          Implemented combat, world, arsenal, multiplayer, and rendering systems in Atomic Frontline. Planned systems are marked Coming Soon.
        </p>
      </header>

      <div className="flex flex-wrap gap-5 border-b border-[#F3F3F3]/10 mb-6">
        {CATEGORIES.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`pb-3 font-display text-lg font-bold uppercase tracking-wider border-b-2 transition-colors ${
                active
                  ? 'border-[#D6A34A] text-[#F3F3F3]'
                  : 'border-transparent text-[#A0A3A8] hover:text-[#F3F3F3]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      <div className="divide-y divide-[#F3F3F3]/10">
        {items.map((feat) => (
          <article key={feat.id} className="py-10 grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 space-y-1">
              <p className="text-xs uppercase tracking-widest text-[#A0A3A8]">{feat.category}</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold uppercase leading-[0.92]">
                {feat.title}
              </h2>
              {feat.status === 'COMING SOON' && (
                <p className="font-display uppercase tracking-wider text-sm font-bold text-[#D6A34A] pt-1">
                  Coming soon
                </p>
              )}
            </div>

            <div className="lg:col-span-7 lg:col-start-6 space-y-4">
              <p className="text-lg text-[#F3F3F3]/85 leading-relaxed">{feat.description}</p>
              {feat.specs.length > 0 && (
                <p className="text-xs font-tactical uppercase tracking-widest text-[#A0A3A8]">
                  {feat.specs.join('  ·  ')}
                </p>
              )}
            </div>
          </article>
        ))}
      </div>
    </main>
  );
};
