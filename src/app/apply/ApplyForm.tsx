'use client';

import React, { useState, useRef } from 'react';
import {
  MapPin,
  Upload,
  FileText,
  CheckCircle2,
  X,
  ArrowDown,
  ArrowRight,
  Zap,
  Moon,
  DollarSign,
  Laptop,
  Mic,
  Sparkles,
  HeartHandshake,
  AlertCircle,
} from 'lucide-react';

const ELIGIBLE_LOCATION_KEYWORDS = [
  'pampanga',
  'angeles',
  'san fernando',
  'mabalacat',
  'clark',
  'porac',
  'guagua',
  'lubao',
  'mexico',
  'apalit',
  'arayat',
  'bacolor',
  'candaba',
  'floridablanca',
  'macabebe',
  'magalang',
  'masantol',
  'minalin',
  'san luis',
  'san simon',
  'santa ana',
  'santa rita',
  'santo tomas',
  'sasmuan',
  'manila',
  'ncr',
  'metro manila',
  'makati',
  'bgc',
  'taguig',
  'quezon city',
  'qc',
  'pasig',
  'ortigas',
  'mandaluyong',
  'pasay',
  'paranaque',
  'parañaque',
  'alabang',
  'muntinlupa',
  'las pinas',
  'las piñas',
  'marikina',
  'san juan',
  'caloocan',
  'malabon',
  'navotas',
  'valenzuela',
  'pateros',
];

function addressLooksEligible(address: string): boolean {
  const normalized = address.toLowerCase().trim();
  if (!normalized) return true; // let required validation handle empty
  return ELIGIBLE_LOCATION_KEYWORDS.some((kw) => normalized.includes(kw));
}

export default function ApplyForm() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [locationRegion, setLocationRegion] = useState<'Pampanga' | 'Metro Manila' | 'Other' | ''>('');
  const [address, setAddress] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [yearsExperience, setYearsExperience] = useState('');
  const [nightShiftReady, setNightShiftReady] = useState<'Yes' | 'No'>('Yes');
  const [expectedRate, setExpectedRate] = useState('');
  const [availability, setAvailability] = useState('');
  const [resumeLink, setResumeLink] = useState('');
  const [voiceIntroLink, setVoiceIntroLink] = useState('');
  const [pitchNote, setPitchNote] = useState('');
  const [cvFile, setCvFile] = useState<File | null>(null);

  const [showLocationModal, setShowLocationModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleRegionSelect = (region: 'Pampanga' | 'Metro Manila' | 'Other') => {
    setLocationRegion(region);
    setErrorMsg(null);
    if (region === 'Other') {
      setShowLocationModal(true);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!['.pdf', '.doc', '.docx'].includes(ext)) {
      setErrorMsg('Please upload a PDF, DOC, or DOCX file for your CV.');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Your CV file is over 5 MB. Please upload a smaller file or paste a Google Drive link.');
      e.target.value = '';
      return;
    }
    setCvFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    // Friendly location gate check
    if (locationRegion === 'Other' || !locationRegion) {
      if (locationRegion === 'Other') {
        setShowLocationModal(true);
        return;
      }
      setErrorMsg('Please select your current location.');
      return;
    }

    if (!addressLooksEligible(address)) {
      setShowLocationModal(true);
      return;
    }

    if (!cvFile && !resumeLink.trim()) {
      setErrorMsg('Please upload your CV (PDF, DOC, or DOCX) or paste a Resume/CV link.');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('role', 'US Real Estate SDR (100% Remote)');
      fd.append('fullName', fullName.trim());
      fd.append('email', email.trim());
      fd.append('phone', phone.trim());
      fd.append('locationRegion', locationRegion);
      fd.append('address', address.trim());
      fd.append('linkedinUrl', linkedinUrl.trim());
      fd.append('yearsExperience', yearsExperience);
      fd.append('nightShiftReady', nightShiftReady);
      fd.append('expectedRate', expectedRate.trim());
      fd.append('availability', availability);
      fd.append('resumeLink', resumeLink.trim());
      fd.append('voiceIntroLink', voiceIntroLink.trim());
      fd.append('pitchNote', pitchNote.trim());
      if (cvFile) {
        fd.append('cvFile', cvFile);
      }

      const res = await fetch('/api/apply', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();

      if (res.status === 422 && data?.code === 'LOCATION_INELIGIBLE') {
        setShowLocationModal(true);
        return;
      }

      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || 'Could not submit right now. Please try again.');
        return;
      }

      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setErrorMsg('Network hiccup. Please check your connection and try submitting again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5] text-[#1C1917] selection:bg-[#D2F843] selection:text-[#1C1917]">
      {/* Sticky Minimal Top Nav */}
      <header className="sticky top-0 z-30 border-b border-[#292524] bg-[#0C0A09]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3.5">
          <div className="flex items-center gap-3">
            <img
              src="/appointmentlyy-logo.png"
              alt="Appointmentlyy"
              className="h-7 w-auto"
            />
            <span className="hidden rounded-full border border-[#292524] bg-[#1C1917] px-2.5 py-0.5 text-[11px] font-medium text-[#A6A09B] sm:inline-block">
              careers.appointmentlyy.com
            </span>
          </div>
          <a
            href="#apply-form"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF0943] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#D90036]"
          >
            Apply now
            <ArrowDown className="h-3.5 w-3.5" />
          </a>
        </div>
      </header>

      {/* Full-Bleed Dark Hero (Gen Z energy + Ink & Crimson brand) */}
      <section className="relative overflow-hidden border-b-4 border-[#FF0943] bg-[#0C0A09] text-[#FAFAF9]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#FF0943]/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-10 h-72 w-72 rounded-full bg-[#D2F843]/10 blur-3xl"
        />

        <div className="relative mx-auto max-w-5xl px-5 py-16 sm:py-20">
          <div className="mb-5 inline-flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D2F843] px-3 py-1 text-xs font-bold text-[#1C1917]">
              <span className="h-2 w-2 rounded-full bg-[#1C1917]" />
              Now hiring · Fast track
            </span>
            <span className="rounded-full border border-[#292524] bg-[#1C1917] px-3 py-1 text-xs font-medium text-[#D6D3D1]">
              100% Remote · Pampanga &amp; Metro Manila
            </span>
          </div>

          <h1 className="max-w-3xl text-3xl font-bold leading-[1.1] tracking-tight text-[#FAFAF9] sm:text-5xl">
            Ever get hung up on by a grumpy US property owner at 2 AM and{' '}
            <span className="text-[#FF0943]">still smile?</span>
          </h1>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#A6A09B] sm:text-lg">
            We need to talk. Appointmentlyy is hiring a{' '}
            <strong className="font-semibold text-[#FAFAF9]">
              100% remote US Real Estate SDR
            </strong>
            . No 6-round interviews, no corporate fluff, and no &ldquo;virtual pizza party&rdquo; paychecks. Just real base, real comms, and fast decisions.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href="#apply-form"
              className="inline-flex items-center gap-2 rounded-xl bg-[#FF0943] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#FF0943]/25 transition hover:bg-[#D90036]"
            >
              Apply in 2 minutes
              <ArrowDown className="h-4 w-4" />
            </a>
            <a
              href="#vibe-check"
              className="inline-flex items-center gap-2 rounded-xl border border-[#292524] bg-[#1C1917] px-5 py-3.5 text-sm font-medium text-[#FAFAF9] transition hover:border-[#44403B]"
            >
              Read the vibe check
            </a>
          </div>

          {/* Quick Role Spec Strip */}
          <div className="mt-12 grid grid-cols-2 gap-3 border-t border-[#292524] pt-8 sm:grid-cols-4">
            <div className="rounded-xl border border-[#292524] bg-[#1C1917]/70 p-4">
              <div className="text-xs text-[#A6A09B]">Setup</div>
              <div className="mt-1 text-sm font-semibold text-[#FAFAF9]">100% Remote</div>
            </div>
            <div className="rounded-xl border border-[#292524] bg-[#1C1917]/70 p-4">
              <div className="text-xs text-[#A6A09B]">Location</div>
              <div className="mt-1 text-sm font-semibold text-[#FAFAF9]">Pampanga / Manila</div>
            </div>
            <div className="rounded-xl border border-[#292524] bg-[#1C1917]/70 p-4">
              <div className="text-xs text-[#A6A09B]">Shift</div>
              <div className="mt-1 text-sm font-semibold text-[#FAFAF9]">US Night Shift</div>
            </div>
            <div className="rounded-xl border border-[#292524] bg-[#1C1917]/70 p-4">
              <div className="text-xs text-[#A6A09B]">Compensation</div>
              <div className="mt-1 text-sm font-semibold text-[#D2F843]">Base + Comms</div>
            </div>
          </div>
        </div>
      </section>

      {/* Bento Perks Section */}
      <section className="mx-auto max-w-5xl px-5 pt-14">
        <div className="mb-6">
          <div className="text-xs font-semibold text-[#D90036]">Why closers love it here</div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#1C1917] sm:text-3xl">
            Built for fearless phone pros. Zero corporate BS.
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#E7E5E4] bg-white p-5">
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF1F3] text-[#D90036]">
              <Laptop className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-bold text-[#1C1917]">Bed-to-desk commute only</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#57534D]">
              100% remote for Pampanga and Metro Manila pros. Save your energy for closing, not fighting traffic.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E7E5E4] bg-white p-5">
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#D2F843]/40 text-[#1C1917]">
              <Zap className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-bold text-[#1C1917]">No 6-round interviews</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#57534D]">
              We move fast. If you can hold a sharp real estate conversation on the phone, you will hear back fast.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E7E5E4] bg-white p-5">
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#0E744A]">
              <DollarSign className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-bold text-[#1C1917]">Real base + comms</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#57534D]">
              Competitive monthly base plus real commissions. Zero &ldquo;virtual pizza party&rdquo; paychecks.
            </p>
          </div>

          <div className="rounded-2xl border border-[#292524] bg-[#0C0A09] p-5 text-[#FAFAF9]">
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF0943]/20 text-[#FF0943]">
              <Sparkles className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-bold text-[#FAFAF9]">AI-powered SDR cockpit</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A6A09B]">
              Enriched leads, live dialer, and AI voice sparring built in so you spend your shift winning conversations.
            </p>
          </div>
        </div>
      </section>

      {/* The Vibe Check */}
      <section id="vibe-check" className="mx-auto max-w-5xl px-5 pt-12">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5]/60 p-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#0E744A]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Who we need
            </div>
            <ul className="mt-4 space-y-2.5 text-sm text-[#1C1917]">
              <li className="flex items-start gap-2.5">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#0E744A]" />
                <span><strong>2+ years SDR experience</strong> in US Real Estate Investments (or high-ticket B2B outbound).</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#0E744A]" />
                <span><strong>Pampanga or Metro Manila based</strong> with quiet workspace and reliable internet.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#0E744A]" />
                <span><strong>Night owl</strong> ready for US business hours without losing energy on call #80.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#0E744A]" />
                <span><strong>Fearless on the phone</strong> who loves real estate talk and laughs off hang-ups.</span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-[#E7E5E4] bg-white p-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#F5F5F4] px-3 py-1 text-xs font-bold text-[#44403B]">
              <Moon className="h-3.5 w-3.5" />
              Real talk before you apply
            </div>
            <ul className="mt-4 space-y-2.5 text-sm text-[#57534D]">
              <li className="flex items-start gap-2.5">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#D90036]" />
                <span>Not a fit if you prefer pure chat/email support and hate picking up the phone.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#D90036]" />
                <span>Not a fit if you need 3 weeks of hand-holding before making your first dial.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#D90036]" />
                <span>Currently open strictly to <strong>Pampanga and Metro Manila</strong> applicants.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#D90036]" />
                <span>Pro tip: dropping a 60-second voice intro link moves your application straight to the front.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Application Form Section */}
      <section id="apply-form" className="mx-auto max-w-3xl px-5 py-14">
        {submitted ? (
          <div className="rounded-2xl border border-[#A7F3D0] bg-white p-8 text-center shadow-sm sm:p-12">
            <div className="mx-auto mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#0E744A]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <div className="inline-block rounded-full bg-[#D2F843] px-3 py-1 text-xs font-bold text-[#1C1917]">
              Application received
            </div>
            <h2 className="mt-4 text-2xl font-bold text-[#1C1917] sm:text-3xl">
              You&apos;re in the fast lane, {fullName.split(' ')[0]}!
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#57534D]">
              Your details and CV are synced straight to our hiring team. No 6-round waiting games here. If your profile matches, we&apos;ll reach out via WhatsApp or email shortly.
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <a
                href="https://www.linkedin.com/company/appointmentlyy"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-[#1C1917] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#292524]"
              >
                Follow Appointmentlyy on LinkedIn
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
              <a
                href="https://www.appointmentlyy.com"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-[#D6D3D1] bg-[#FAF9F5] px-5 py-3 text-xs font-semibold text-[#1C1917] transition hover:border-[#1C1917]"
              >
                Explore Appointmentlyy
              </a>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#E7E5E4] bg-white shadow-sm">
            <div className="border-b border-[#E7E5E4] bg-[#0C0A09] px-6 py-6 text-[#FAFAF9] sm:px-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#FF0943]">
                    Quick application · ~2 minutes
                  </div>
                  <h2 className="mt-1 text-xl font-bold text-[#FAFAF9] sm:text-2xl">
                    Apply for US Real Estate SDR
                  </h2>
                </div>
                <span className="rounded-full bg-[#D2F843] px-3 py-1 text-[11px] font-bold text-[#1C1917]">
                  Direct to hiring lead
                </span>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6 p-6 sm:p-8">
              {errorMsg && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#FECDD3] bg-[#FFF1F3] p-4 text-sm text-[#B91C1C]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Basic Info */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    Full Name <span className="text-[#D90036]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Juan Dela Cruz"
                    className="w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder-[#A6A09B] outline-none transition focus:border-[#D90036] focus:bg-white focus:ring-2 focus:ring-[#FF0943]/15"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    Email Address <span className="text-[#D90036]">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@email.com"
                    className="w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder-[#A6A09B] outline-none transition focus:border-[#D90036] focus:bg-white focus:ring-2 focus:ring-[#FF0943]/15"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    Phone / WhatsApp Number <span className="text-[#D90036]">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+63 9XX XXX XXXX"
                    className="w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder-[#A6A09B] outline-none transition focus:border-[#D90036] focus:bg-white focus:ring-2 focus:ring-[#FF0943]/15"
                  />
                </div>
              </div>

              {/* Location Gate */}
              <div className="rounded-xl border border-[#E7E5E4] bg-[#FAF9F5] p-4 sm:p-5">
                <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]">
                  <MapPin className="h-3.5 w-3.5 text-[#D90036]" />
                  Where are you currently based? <span className="text-[#D90036]">*</span>
                </label>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(['Pampanga', 'Metro Manila', 'Other'] as const).map((region) => {
                    const active = locationRegion === region;
                    return (
                      <button
                        key={region}
                        type="button"
                        onClick={() => handleRegionSelect(region)}
                        className={`rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                          active
                            ? region === 'Other'
                              ? 'border-[#D90036] bg-[#FFF1F3] text-[#D90036]'
                              : 'border-[#1C1917] bg-[#1C1917] text-white'
                            : 'border-[#D6D3D1] bg-white text-[#44403B] hover:border-[#1C1917]'
                        }`}
                      >
                        {region === 'Other' ? 'Outside Pampanga / Manila' : region}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3.5">
                  <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    Complete Address (City / Barangay) <span className="text-[#D90036]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    onBlur={() => {
                      if (address.trim() && !addressLooksEligible(address)) {
                        setShowLocationModal(true);
                      }
                    }}
                    placeholder="e.g. Angeles City, Pampanga or Makati City, Metro Manila"
                    className="w-full rounded-xl border border-[#D6D3D1] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder-[#A6A09B] outline-none transition focus:border-[#D90036] focus:ring-2 focus:ring-[#FF0943]/15"
                  />
                </div>
              </div>

              {/* LinkedIn + Experience */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    LinkedIn Profile URL <span className="text-[#D90036]">*</span>
                  </label>
                  <input
                    type="url"
                    required
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                    placeholder="https://linkedin.com/in/yourname"
                    className="w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder-[#A6A09B] outline-none transition focus:border-[#D90036] focus:bg-white focus:ring-2 focus:ring-[#FF0943]/15"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    Years of B2B Outbound / Real Estate SDR Experience <span className="text-[#D90036]">*</span>
                  </label>
                  <select
                    required
                    value={yearsExperience}
                    onChange={(e) => setYearsExperience(e.target.value)}
                    className="w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] outline-none transition focus:border-[#D90036] focus:bg-white focus:ring-2 focus:ring-[#FF0943]/15"
                  >
                    <option value="">Select experience...</option>
                    <option value="Less than 2 years">Less than 2 years</option>
                    <option value="2 to 3 years">2 to 3 years</option>
                    <option value="3 to 5 years">3 to 5 years</option>
                    <option value="5+ years">5+ years</option>
                  </select>
                </div>
              </div>

              {/* Rate + Availability + Night Shift */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    Expected Monthly Rate <span className="text-[#D90036]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={expectedRate}
                    onChange={(e) => setExpectedRate(e.target.value)}
                    placeholder="e.g. ₱55,000 or $1,000/mo"
                    className="w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder-[#A6A09B] outline-none transition focus:border-[#D90036] focus:bg-white focus:ring-2 focus:ring-[#FF0943]/15"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    Start Availability <span className="text-[#D90036]">*</span>
                  </label>
                  <select
                    required
                    value={availability}
                    onChange={(e) => setAvailability(e.target.value)}
                    className="w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] outline-none transition focus:border-[#D90036] focus:bg-white focus:ring-2 focus:ring-[#FF0943]/15"
                  >
                    <option value="">Select availability...</option>
                    <option value="Immediately">Immediately</option>
                    <option value="Within 1 week">Within 1 week</option>
                    <option value="2 weeks notice">2 weeks notice</option>
                    <option value="30 days notice">30 days notice</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    US Night Shift Ready? <span className="text-[#D90036]">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Yes', 'No'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setNightShiftReady(opt)}
                        className={`rounded-xl border py-2.5 text-xs font-semibold transition ${
                          nightShiftReady === opt
                            ? 'border-[#1C1917] bg-[#1C1917] text-white'
                            : 'border-[#D6D3D1] bg-[#FAF9F5] text-[#57534D] hover:border-[#1C1917]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* CV Upload (PDF / DOC / DOCX) + Resume Link */}
              <div className="space-y-4 rounded-xl border border-[#E7E5E4] bg-[#FAF9F5] p-4 sm:p-5">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    Upload CV / Resume (PDF, DOC, or DOCX · max 5 MB) <span className="text-[#D90036]">*</span>
                  </label>

                  {cvFile ? (
                    <div className="flex items-center justify-between rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3">
                      <div className="flex items-center gap-2.5 overflow-hidden">
                        <FileText className="h-5 w-5 shrink-0 text-[#0E744A]" />
                        <div className="truncate">
                          <div className="truncate text-xs font-semibold text-[#1C1917]">{cvFile.name}</div>
                          <div className="text-[11px] text-[#0E744A]">
                            {(cvFile.size / 1024).toFixed(0)} KB · Ready to upload
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCvFile(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="rounded-lg p-1.5 text-[#57534D] hover:bg-white hover:text-[#1C1917]"
                        aria-label="Remove CV file"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#D6D3D1] bg-white px-4 py-6 text-center transition hover:border-[#D90036] hover:bg-[#FFF1F3]/30">
                      <Upload className="mb-2 h-6 w-6 text-[#D90036]" />
                      <span className="text-xs font-semibold text-[#1C1917]">
                        Click to upload your CV (PDF, DOC, DOCX)
                      </span>
                      <span className="mt-1 text-[11px] text-[#79716B]">
                        Max 5 MB · Automatically synced to our hiring folder
                      </span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                    Or paste Resume / CV Link <span className="font-normal text-[#79716B]">(Google Drive / Portfolio)</span>
                  </label>
                  <input
                    type="url"
                    value={resumeLink}
                    onChange={(e) => setResumeLink(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full rounded-xl border border-[#D6D3D1] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder-[#A6A09B] outline-none transition focus:border-[#D90036] focus:ring-2 focus:ring-[#FF0943]/15"
                  />
                </div>
              </div>

              {/* Voice Intro Link */}
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]">
                  <Mic className="h-3.5 w-3.5 text-[#D90036]" />
                  Voice Intro Link{' '}
                  <span className="rounded-full bg-[#D2F843] px-2 py-0.5 text-[10px] font-bold text-[#1C1917]">
                    Fast-track bonus
                  </span>
                </label>
                <input
                  type="url"
                  value={voiceIntroLink}
                  onChange={(e) => setVoiceIntroLink(e.target.value)}
                  placeholder="https://voca.ro/... or Loom / Google Drive audio link"
                  className="w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder-[#A6A09B] outline-none transition focus:border-[#D90036] focus:bg-white focus:ring-2 focus:ring-[#FF0943]/15"
                />
                <p className="mt-1 text-[11px] text-[#79716B]">
                  Drop a 30 to 60 second Vocaroo or Loom intro showing your real phone energy.
                </p>
              </div>

              {/* Short Win / Note */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
                  Quick Flex <span className="font-normal text-[#79716B]">(Optional)</span>
                </label>
                <textarea
                  rows={3}
                  value={pitchNote}
                  onChange={(e) => setPitchNote(e.target.value)}
                  placeholder="Tell us about your favorite cold call save or US real estate deal you helped book..."
                  className="w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder-[#A6A09B] outline-none transition focus:border-[#D90036] focus:bg-white focus:ring-2 focus:ring-[#FF0943]/15"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#D90036] px-6 py-3.5 text-sm font-semibold text-white shadow-md shadow-[#D90036]/20 transition hover:bg-[#B3002C] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Sending your application...' : 'Submit Application'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>

              <p className="text-center text-[11px] text-[#79716B]">
                Zero spam. Your application goes straight to the Appointmentlyy hiring team.
              </p>
            </form>
          </div>
        )}
      </section>

      {/* Footer */}
      <footer className="border-t border-[#E7E5E4] bg-white py-8">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-5 text-xs text-[#79716B] sm:flex-row">
          <div className="flex items-center gap-2.5">
            <img src="/appointmentlyy-mark.png" alt="Appointmentlyy" className="h-5 w-5 rounded" />
            <span className="font-semibold text-[#1C1917]">Appointmentlyy</span>
            <span>· Fill high-ticket seats. Zero broker dependency.</span>
          </div>
          <div>careers.appointmentlyy.com</div>
        </div>
      </footer>

      {/* Friendly Location Gate Pop-Up Modal */}
      {showLocationModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C0A09]/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="location-modal-title"
        >
          <div className="relative w-full max-w-md rounded-2xl border border-[#E7E5E4] bg-white p-6 shadow-2xl sm:p-7">
            <button
              type="button"
              onClick={() => setShowLocationModal(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-[#79716B] hover:bg-[#F5F5F4] hover:text-[#1C1917]"
              aria-label="Close notice"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF1F3] text-[#D90036]">
              <HeartHandshake className="h-6 w-6" />
            </div>

            <h3 id="location-modal-title" className="text-lg font-bold text-[#1C1917]">
              We love the energy, but we&apos;re hiring locally right now!
            </h3>

            <p className="mt-2.5 text-sm leading-relaxed text-[#57534D]">
              Thank you so much for checking out Appointmentlyy. At the moment, this US Real Estate SDR role is open exclusively to applicants based in{' '}
              <strong className="font-semibold text-[#1C1917]">
                Metro Manila and Pampanga
              </strong>
              .
            </p>

            <p className="mt-2 text-xs leading-relaxed text-[#79716B]">
              We&apos;re expanding fast, so stay connected with us on LinkedIn and we&apos;d love to hear from you as soon as we open nationwide roles!
            </p>

            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  setShowLocationModal(false);
                  if (locationRegion === 'Other') setLocationRegion('');
                }}
                className="flex-1 rounded-xl bg-[#1C1917] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#292524]"
              >
                Got it, thanks!
              </button>
              <a
                href="https://www.linkedin.com/company/appointmentlyy"
                target="_blank"
                rel="noreferrer"
                className="flex-1 rounded-xl border border-[#D6D3D1] bg-[#FAF9F5] px-4 py-2.5 text-center text-xs font-semibold text-[#1C1917] transition hover:border-[#1C1917]"
              >
                Follow on LinkedIn
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
