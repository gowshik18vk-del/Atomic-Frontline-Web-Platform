import React from 'react';
import type { UpdatePost } from '../types';

interface UpdatesPageProps {
  updates: UpdatePost[];
}

export const UpdatesPage: React.FC<UpdatesPageProps> = ({ updates }) => {
  return (
    <main className="mx-auto max-w-7xl px-5 sm:px-8 pt-36 pb-20 bg-[#101114] text-[#F3F3F3]">
      <header className="mb-12 max-w-4xl">
        <h1 className="font-display font-bold uppercase leading-[0.86] text-6xl sm:text-8xl mb-6">
          UPDATES
        </h1>
        <p className="text-lg text-[#A0A3A8]">
          Release dispatches, engine updates, and patch notes.
        </p>
      </header>

      {updates.length === 0 ? (
        <p className="bg-[#181A1E] text-[#A0A3A8] p-8 max-w-xl">No updates have been published yet.</p>
      ) : (
        <div className="divide-y divide-[#F3F3F3]/10">
          {updates.map((post) => (
            <article key={post.id} className="py-10 grid lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-3 space-y-1">
                <p className="font-display uppercase text-3xl font-bold text-[#D6A34A]">
                  v{post.version}
                </p>
                <p className="text-sm text-[#A0A3A8]">{post.date}</p>
                <p className="text-xs font-tactical uppercase tracking-widest text-[#A0A3A8]">
                  {post.tag}
                </p>
              </div>

              <div className="lg:col-span-8 space-y-4">
                <h2 className="font-display text-3xl font-bold uppercase">{post.title}</h2>
                <p className="text-base text-[#F3F3F3]/85 leading-relaxed">{post.summary}</p>
                {post.body.length > 0 && (
                  <ul className="space-y-1.5 text-sm text-[#A0A3A8] pt-2">
                    {post.body.map((line, idx) => (
                      <li key={idx}>• {line}</li>
                    ))}
                  </ul>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
};
