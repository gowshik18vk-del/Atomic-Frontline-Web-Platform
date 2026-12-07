import React from 'react';
import { ArrowRight, Play } from 'lucide-react';
import type { RoutePath, SiteContent } from '../types';

interface AboutPageProps {
  content: SiteContent;
  onNavigate: (path: RoutePath) => void;
  onPlayBrowser: () => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ content, onNavigate, onPlayBrowser }) => {
  const sections = [
    { title: content.aboutOverviewTitle, body: content.aboutOverviewBody, image: '/brand/key-visual.webp' },
    { title: content.aboutConceptTitle, body: content.aboutConceptBody, image: '/assets/loading-firefight-poster.jpg' },
    { title: content.aboutEnvironmentTitle, body: content.aboutEnvironmentBody },
    { title: content.aboutModesTitle, body: content.aboutModesBody },
    { title: content.aboutCombatTitle, body: content.aboutCombatBody },
    { title: content.aboutPlatformsTitle, body: content.aboutPlatformsBody },
  ];

  return (
    <main className="mx-auto max-w-7xl px-5 sm:px-8 pt-36 pb-20 bg-[#101114] text-[#F3F3F3]">
      <header className="mb-16 max-w-4xl">
        <h1 className="font-display font-bold uppercase leading-[0.86] text-6xl sm:text-8xl mb-6">
          ABOUT THE GAME
        </h1>
        <p className="text-lg sm:text-xl leading-relaxed text-[#F3F3F3]/85">
          {content.introBody}
        </p>
      </header>

      <div className="space-y-20">
        {sections.slice(0, 2).map((sec, i) => (
          <section
            key={sec.title}
            className="grid lg:grid-cols-12 gap-10 items-center pt-12 border-t border-[#F3F3F3]/10"
          >
            <div className={`lg:col-span-5 space-y-4 ${i % 2 === 1 ? 'lg:order-2' : ''}`}>
              <h2 className="font-display text-4xl sm:text-5xl font-bold uppercase leading-[0.9]">
                {sec.title}
              </h2>
              <p className="text-base sm:text-lg text-[#A0A3A8] leading-relaxed">{sec.body}</p>
            </div>
            <div className={`lg:col-span-7 ${i % 2 === 1 ? 'lg:order-1' : ''}`}>
              <img
                src={sec.image}
                alt={`${sec.title} key art`}
                className="w-full aspect-video object-cover bg-[#181A1E]"
              />
            </div>
          </section>
        ))}

        <div className="divide-y divide-[#F3F3F3]/10 border-t border-[#F3F3F3]/10">
          {sections.slice(2).map((sec) => (
            <section key={sec.title} className="py-10 grid lg:grid-cols-12 gap-6 items-start">
              <h2 className="lg:col-span-4 font-display text-3xl sm:text-4xl font-bold uppercase leading-[0.92]">
                {sec.title}
              </h2>
              <p className="lg:col-span-7 lg:col-start-6 text-base sm:text-lg text-[#F3F3F3]/85 leading-relaxed">
                {sec.body}
              </p>
            </section>
          ))}
        </div>
      </div>

      <div className="mt-16 pt-12 border-t border-[#F3F3F3]/10 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => onNavigate('/download')}
          className="af-btn-primary h-12 px-8 text-lg"
        >
          DOWNLOAD GAME
        </button>
        <button
          type="button"
          onClick={onPlayBrowser}
          className="af-btn-secondary h-12 px-8 text-lg inline-flex items-center gap-2"
        >
          <Play className="w-4 h-4 fill-current text-[#D6A34A]" />
          PLAY IN BROWSER
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/features')}
          className="h-12 px-4 font-display font-bold uppercase tracking-wider text-lg text-[#D6A34A] hover:text-[#e6b55c] inline-flex items-center gap-2"
        >
          VIEW ALL FEATURES
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </main>
  );
};
