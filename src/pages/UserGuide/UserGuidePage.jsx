import React, { useEffect, useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight, BookOpen } from "lucide-react";
import { LanguageSwitcher } from "../../components/Common/LanguageSwitcher.jsx";
import { languageForLocale, localeFromPath } from "../../i18n/localeRouting.js";
import { userGuide } from "../../i18n/userGuide.js";
import { Link, useLocation } from "../../routes/localizedRouter.jsx";
import { getAccessToken, subscribeAuthSession } from "../../services/authSession.js";

const destinations = {
  "bat-dau": "/lich-giang-day",
  "diem-danh": "/lop-hoc-cua-toi",
  "giao-an": "/soan-giao-an",
  elearning: "/soan-elearning",
  "hoc-lieu": "/thu-vien-bai-giang",
  "lop-online": "/lop-hoc-online",
  "bai-tap": "/ngan-hang-bai-tap",
};

export function UserGuidePage() {
  const { pathname, hash } = useLocation();
  const token = useSyncExternalStore(subscribeAuthSession, getAccessToken);
  const guide = userGuide[languageForLocale(localeFromPath(pathname))];
  const sections = Object.entries(guide.sections);

  useEffect(() => {
    const section = document.getElementById(hash.slice(1));
    section?.focus({ preventScroll: true });
    section?.scrollIntoView?.();
  }, [hash]);

  return (
    <main data-i18n-skip className="min-h-screen bg-orange-50/60 px-4 py-5 text-slate-900 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            to={token ? "/dashboard" : "/login"}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg font-bold text-orange-900 underline-offset-4 hover:underline"
          >
            <ArrowLeft size={18} aria-hidden="true" />
            {token ? guide.home : guide.login}
          </Link>
          <LanguageSwitcher />
        </div>

        <header className="rounded-3xl bg-orange-950 p-6 text-white sm:p-10">
          <BookOpen size={28} className="mb-4 text-orange-200" aria-hidden="true" />
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{guide.title}</h1>
          <p className="mt-3 max-w-2xl leading-relaxed text-orange-100">{guide.intro}</p>
        </header>

        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <nav aria-labelledby="guide-contents" className="rounded-2xl border border-orange-100 bg-white p-4 lg:sticky lg:top-5">
            <h2 id="guide-contents" className="px-2 font-black">{guide.contents}</h2>
            <ul className="mt-2">
              {sections.map(([id, section]) => (
                <li key={id}>
                  <Link to={`#${id}`} className="flex min-h-11 items-center rounded-lg px-2 py-2 text-sm font-semibold text-slate-700 hover:bg-orange-50 hover:text-orange-900">
                    {section.title}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="grid gap-4">
            {sections.map(([id, section]) => (
              <section key={id} id={id} tabIndex={-1} aria-labelledby={`${id}-title`} className="scroll-mt-5 rounded-2xl border border-orange-100 bg-white p-5 sm:p-6">
                <h2 id={`${id}-title`} className="text-xl font-black">{section.title}</h2>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-700 marker:font-bold marker:text-orange-800 sm:text-base">
                  {section.steps.map((step) => <li key={step}>{step}</li>)}
                </ol>
                <Link to={destinations[id]} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg font-bold text-orange-800 underline-offset-4 hover:underline">
                  {section.link}
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </section>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
