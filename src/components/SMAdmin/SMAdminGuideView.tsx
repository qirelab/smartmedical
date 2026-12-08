'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { AdminMenu } from '@/components/SMAdmin/SMAdminMenu';
import NotFound from '@/app/not-found';
import { AdminAuthForm } from '@/components/SMAdmin/SMAdminAuthForm';
import { useAdminSession } from '@/hooks/useAdminSession';
import { AdminAccessSkeleton } from '@/components/SMAdmin/SMAdminSkeleton';
import {
  ADMIN_GUIDE_SECTIONS,
  adminGuideAt,
  adminGuidePath,
  type GuideBlock,
  type GuideSpan,
} from '@/lib/adminGuide';

const cardClass = 'bg-white rounded-xl border border-gray-100 p-6 space-y-3';
const warnClass = 'bg-white rounded-xl border border-amber-100 p-6 space-y-3';
const h3 = 'text-base font-semibold text-gray-900 scroll-mt-24';

function Spans({ spans }: { spans: GuideSpan[] }) {
  return (
    <>
      {spans.map((span, index) => {
        if (typeof span === 'string') return <span key={index}>{span}</span>;
        if ('b' in span) return <b key={index}>{span.b}</b>;
        if ('code' in span) return <span key={index} className="font-mono text-sm">{span.code}</span>;
        return (
          <Link key={index} href={span.href} className="text-[#18A36C] hover:underline">
            {span.a}
          </Link>
        );
      })}
    </>
  );
}

function Blocks({ blocks }: { blocks: GuideBlock[] }) {
  return (
    <>
      {blocks.map((block, index) => {
        if ('p' in block) {
          return <p key={index}><Spans spans={block.p} /></p>;
        }
        if ('ul' in block) {
          return (
            <ul key={index} className="space-y-2 list-disc pl-5">
              {block.ul.map((item, itemIndex) => (
                <li key={itemIndex}><Spans spans={item} /></li>
              ))}
            </ul>
          );
        }
        return (
          <ol key={index} className="space-y-2 list-decimal pl-5">
            {block.ol.map((item, itemIndex) => (
              <li key={itemIndex}><Spans spans={item} /></li>
            ))}
          </ol>
        );
      })}
    </>
  );
}

export function AdminGuideView({ slug }: { slug: string }) {
  const { status } = useSession();
  const { sessionVerified, isLoading: sessionLoading, verifySession } = useAdminSession();
  const [hasAdminRole, setHasAdminRole] = useState<boolean | null>(null);
  const { section, prev, next } = adminGuideAt(slug);

  useEffect(() => {
    if (status === 'authenticated') {
      fetch('/api/admin/auth')
        .then((res) => res.json())
        .then((data) => setHasAdminRole(Boolean(data.isAdmin)))
        .catch(() => setHasAdminRole(false));
    } else if (status === 'unauthenticated') {
      setHasAdminRole(false);
    }
  }, [status]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [slug]);

  if (status === 'loading' || hasAdminRole === null || sessionLoading) {
    return <AdminAccessSkeleton />;
  }

  if (status === 'unauthenticated' || !hasAdminRole) {
    return <NotFound />;
  }

  if (!sessionVerified) {
    return <AdminAuthForm onSuccess={() => verifySession()} />;
  }

  return (
    <div className="flex min-h-screen bg-gray-50">
      <AdminMenu />
      <div className="flex-1 p-4 lg:p-8 overflow-auto">
        <div className="max-w-5xl lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8 lg:items-start">
          <nav className="mb-6 lg:mb-0 lg:sticky lg:top-6">
            <p className="hidden lg:block text-xs font-medium uppercase tracking-wide text-gray-400 mb-3">
              Разделы
            </p>
            <div className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
              {ADMIN_GUIDE_SECTIONS.map((item) => {
                const active = item.slug === slug;
                return (
                  <div key={item.slug} className="shrink-0 lg:shrink">
                    <Link
                      href={adminGuidePath(item.slug)}
                      className={`block rounded-lg px-3 py-2 text-sm whitespace-nowrap lg:whitespace-normal ${
                        active
                          ? 'bg-[#18A36C] text-white'
                          : 'text-gray-700 hover:bg-white'
                      }`}
                    >
                      {item.title}
                    </Link>
                    {active && item.parts && (
                      <div className="hidden lg:block mt-1 mb-2 ml-3 space-y-1 border-l border-gray-200 pl-3">
                        {item.parts.map((part) => (
                          <a
                            key={part.id}
                            href={`#${part.id}`}
                            className="block text-sm text-gray-500 hover:text-[#18A36C]"
                          >
                            {part.title}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </nav>

          <article className="min-w-0 space-y-6 text-gray-700 leading-relaxed">
            {section ? (
              <>
                <header>
                  <p className="text-sm text-[#18A36C]">Справка</p>
                  <h1 className="mt-1 text-2xl font-semibold text-gray-900">{section.title}</h1>
                  <p className="mt-2">{section.lead}</p>
                </header>
                {section.cards.map((card) => (
                  <section
                    key={card.id ?? card.title ?? 'warn'}
                    id={card.id}
                    className={card.warn ? warnClass : cardClass}
                  >
                    {card.title && <h3 className={h3}>{card.title}</h3>}
                    <Blocks blocks={card.blocks} />
                  </section>
                ))}
                <footer className="flex items-stretch justify-between gap-3 pt-2">
                  {prev ? (
                    <Link href={adminGuidePath(prev.slug)} className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm hover:border-[#18A36C]">
                      <span className="block text-xs text-gray-400">Назад</span>
                      <span className="text-gray-900">{prev.title}</span>
                    </Link>
                  ) : <span />}
                  {next ? (
                    <Link href={adminGuidePath(next.slug)} className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-right hover:border-[#18A36C]">
                      <span className="block text-xs text-gray-400">Дальше</span>
                      <span className="text-gray-900">{next.title}</span>
                    </Link>
                  ) : <span />}
                </footer>
              </>
            ) : (
              <header className={cardClass}>
                <h1 className="text-2xl font-semibold text-gray-900">Такого раздела нет</h1>
                <p className="mt-2">
                  Адрес справки не совпал ни с одним разделом.{' '}
                  <Link href="/admin/guide" className="text-[#18A36C] hover:underline">К обзору</Link>
                </p>
              </header>
            )}
          </article>
        </div>
      </div>
    </div>
  );
}
