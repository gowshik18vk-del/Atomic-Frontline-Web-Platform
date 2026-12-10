import React from 'react';
import { Reveal } from '../motion/Reveal';

interface LegalLayoutProps {
  eyebrow: string;
  title: string;
  lastUpdated: string;
  intro: string;
  children: React.ReactNode;
}

/** Shared editorial layout for Terms of Service and Privacy Policy pages. */
export const LegalLayout: React.FC<LegalLayoutProps> = ({ eyebrow, title, lastUpdated, intro, children }) => (
  <main className="mx-auto max-w-4xl px-5 sm:px-8 pt-36 pb-24 bg-[#101114] text-[#F3F3F3]">
    <Reveal variant="mask">
      <header className="pb-10 border-b border-[#F3F3F3]/10">
        <div className="flex items-center gap-3">
          <span className="h-[2px] w-10 bg-[#D6A34A]" aria-hidden="true" />
          <span className="font-tactical text-xs font-bold tracking-[0.24em] uppercase text-[#D6A34A]">
            {eyebrow}
          </span>
        </div>
        <h1 className="font-display font-bold uppercase leading-[0.9] text-5xl sm:text-7xl mt-4">{title}</h1>
        <p className="font-tactical text-xs uppercase tracking-[0.2em] text-[#A0A3A8] mt-4">
          Last updated: {lastUpdated}
        </p>
        <p className="text-base sm:text-lg text-[#A0A3A8] leading-relaxed mt-5 max-w-2xl">{intro}</p>
      </header>
    </Reveal>
    <div className="space-y-10 pt-10">{children}</div>
  </main>
);

export const LegalSection: React.FC<{ heading: string; children: React.ReactNode }> = ({ heading, children }) => (
  <section>
    <h2 className="font-display text-3xl sm:text-4xl font-bold uppercase tracking-wide text-[#F3F3F3]">{heading}</h2>
    <div className="mt-4 space-y-3 text-base leading-relaxed text-[#A0A3A8] [&_strong]:text-[#F3F3F3] [&_a]:text-[#EBC06D] [&_a]:underline [&_a]:underline-offset-4">
      {children}
    </div>
  </section>
);

export const LegalList: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ul className="list-disc pl-6 space-y-2 marker:text-[#D6A34A]">{children}</ul>
);
