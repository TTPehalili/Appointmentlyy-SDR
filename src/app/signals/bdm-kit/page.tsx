'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Calendar, Check, Copy, Download, ExternalLink, Film, FileText, Sparkles } from 'lucide-react';
import { BDM_ROSTER, BDM_TEASER_VIDEOS, type BdmProfile } from '@/lib/bdmDemoRoster';

export default function BdmKitPage() {
  const [selectedSlug, setSelectedSlug] = useState<string>(BDM_ROSTER[0].slug);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const bdm: BdmProfile = BDM_ROSTER.find((b) => b.slug === selectedSlug) ?? BDM_ROSTER[0];

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5] px-4 py-10 text-stone-900 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        {/* Header */}
        <div className="rounded-2xl border border-stone-200 bg-stone-950 p-6 text-white sm:p-8">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#D90036] px-3 py-1 text-xs font-bold uppercase tracking-wide">
            <Film className="h-3.5 w-3.5" />
            Internal BDM Enablement Hub · Job Signals
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
            BDM Personal Demo Links &amp; Social Media Teaser Kit
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-stone-300">
            Select your name below to grab your personal zero-login Demo Link, your Booking Calendar, and download all 4 vertical (9:16) 30-second MP4 teaser videos + ready-to-paste Facebook &amp; LinkedIn captions.
          </p>

          {/* BDM Selector Pills */}
          <div className="mt-6 flex flex-wrap gap-2">
            {BDM_ROSTER.map((member) => {
              const active = member.slug === bdm.slug;
              return (
                <button
                  key={member.slug}
                  type="button"
                  onClick={() => setSelectedSlug(member.slug)}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                    active
                      ? 'bg-white text-stone-950 shadow-sm'
                      : 'border border-stone-700 bg-stone-900 text-stone-300 hover:bg-stone-800 hover:text-white'
                  }`}
                >
                  {member.fullName}
                </button>
              );
            })}
          </div>

          {/* Selected BDM Personal Links */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-stone-800 bg-stone-900 p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                {bdm.firstName}’s Zero-Login Live Demo Link (Mock Data)
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <code className="truncate text-xs font-semibold text-emerald-300">{bdm.demoUrl}</code>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText('demo-url', bdm.demoUrl)}
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-stone-800 px-3 text-xs font-semibold text-white hover:bg-stone-700"
                  >
                    {copiedKey === 'demo-url' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === 'demo-url' ? 'Copied' : 'Copy'}
                  </button>
                  <Link
                    href={`/signals/demo/${bdm.slug}`}
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-[#D90036] px-3 text-xs font-semibold text-white hover:bg-[#B3002C]"
                  >
                    Open <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-stone-800 bg-stone-900 p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                {bdm.firstName}’s Personal Booking Calendar
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <code className="truncate text-xs font-semibold text-stone-200">{bdm.calendarUrl}</code>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText('cal-url', bdm.calendarUrl)}
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-stone-800 px-3 text-xs font-semibold text-white hover:bg-stone-700"
                  >
                    {copiedKey === 'cal-url' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === 'cal-url' ? 'Copied' : 'Copy'}
                  </button>
                  <a
                    href={bdm.calendarUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-stone-700 px-3 text-xs font-semibold text-white hover:bg-stone-800"
                  >
                    <Calendar className="h-3 w-3" /> Open
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Playbook PDFs Quick Access */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
              <FileText className="h-4 w-4 text-[#D90036]" />
              Cold Outreach &amp; Cold Calling AI Prompts PDFs (For Live Demo Reference)
            </div>
            <p className="mt-0.5 text-xs text-stone-500">
              Both PDFs are also unlocked inside your personal demo link so you can show them on screen share.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="/playbooks/cold-outreach-ai-prompts-complete.pdf"
              download="cold-outreach-ai-prompts-complete.pdf"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-stone-900 px-4 text-xs font-semibold text-white hover:bg-stone-800"
            >
              <Download className="h-3.5 w-3.5" /> Complete PDF ($50 Pro)
            </a>
            <a
              href="/playbooks/cold-outreach-ai-prompts-core.pdf"
              download="cold-outreach-ai-prompts-core.pdf"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 text-xs font-semibold text-stone-800 hover:bg-stone-100"
            >
              <Download className="h-3.5 w-3.5" /> Core PDF ($39 Starter)
            </a>
          </div>
        </div>

        {/* 4 Social Media Teaser Videos + Captions */}
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-stone-900">4 Vertical (9:16) Teaser Videos — Facebook &amp; LinkedIn</h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-[#D90036]">
              <Sparkles className="h-3.5 w-3.5" /> First-Comment CTAs auto-filled for {bdm.firstName}
            </span>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {BDM_TEASER_VIDEOS.map((vid) => {
              const firstComment = vid.firstCommentTemplate.replace('{{CALENDAR_URL}}', bdm.calendarUrl);
              return (
                <div key={vid.id} className="flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
                  <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-5 py-4">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#D90036]">
                        Video {vid.number} · {vid.duration} · {vid.voiceLabel}
                      </span>
                      <h3 className="mt-0.5 text-base font-bold text-stone-900">{vid.title}</h3>
                    </div>
                    <a
                      href={vid.videoUrl}
                      download={vid.filename}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#D90036] px-4 text-xs font-semibold text-white hover:bg-[#B3002C]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download MP4
                    </a>
                  </div>

                  <div className="grid gap-4 p-5 sm:grid-cols-[190px_1fr]">
                    {/* 9:16 Video Player */}
                    <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-950">
                      <video
                        src={vid.videoUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="aspect-[9/16] w-full object-cover"
                      />
                    </div>

                    {/* Ready-to-Copy Captions */}
                    <div className="flex flex-col justify-between gap-3">
                      <div className="space-y-2.5">
                        <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-stone-800">Facebook Caption</span>
                            <button
                              type="button"
                              onClick={() => copyText(`${vid.id}-fb`, vid.fbCaption)}
                              className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-stone-800 hover:bg-stone-100"
                            >
                              {copiedKey === `${vid.id}-fb` ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
                              {copiedKey === `${vid.id}-fb` ? 'Copied' : 'Copy FB'}
                            </button>
                          </div>
                          <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-xs text-stone-600">{vid.fbCaption}</p>
                        </div>

                        <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-stone-800">LinkedIn Caption</span>
                            <button
                              type="button"
                              onClick={() => copyText(`${vid.id}-li`, vid.liCaption)}
                              className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-stone-800 hover:bg-stone-100"
                            >
                              {copiedKey === `${vid.id}-li` ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
                              {copiedKey === `${vid.id}-li` ? 'Copied' : 'Copy LI'}
                            </button>
                          </div>
                          <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-xs text-stone-600">{vid.liCaption}</p>
                        </div>

                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-emerald-900">
                              First-Comment CTA ({bdm.firstName}’s Calendar)
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText(`${vid.id}-c1`, firstComment)}
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
                            >
                              {copiedKey === `${vid.id}-c1` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              {copiedKey === `${vid.id}-c1` ? 'Copied' : 'Copy Comment'}
                            </button>
                          </div>
                          <p className="mt-1.5 whitespace-pre-line text-xs text-emerald-950">{firstComment}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
