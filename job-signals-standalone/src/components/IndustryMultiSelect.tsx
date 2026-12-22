'use client';

import { useMemo, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { GETLEADS_INDUSTRIES, POPULAR_FREELANCER_INDUSTRIES } from '@/lib/linkedinIndustries';

interface Props {
  selected: string[];
  onChange: (next: string[]) => void;
  maxAllowed: number;
}

export function IndustryMultiSelect({ selected, onChange, maxAllowed }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GETLEADS_INDUSTRIES.slice(0, 60);
    return GETLEADS_INDUSTRIES.filter((ind) => ind.toLowerCase().includes(q)).slice(0, 60);
  }, [query]);

  const toggle = (label: string) => {
    if (selected.includes(label)) {
      onChange(selected.filter((s) => s !== label));
    } else if (selected.length < maxAllowed) {
      onChange([...selected, label]);
    }
  };

  return (
    <div className="relative">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-semibold text-stone-700">
          LinkedIn Industries (optional · up to {maxAllowed})
        </label>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-xs font-medium text-stone-500 hover:text-stone-900"
          >
            Clear
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="mt-1.5 flex min-h-10 w-full items-center justify-between gap-2 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-left text-sm text-stone-800 hover:border-stone-400"
      >
        <div className="flex flex-wrap gap-1.5">
          {selected.length === 0 ? (
            <span className="text-stone-400">All 441 LinkedIn industries (click to filter)</span>
          ) : (
            selected.map((label) => (
              <span
                key={label}
                className="inline-flex items-center gap-1 rounded-full bg-stone-900 px-2.5 py-0.5 text-xs font-medium text-white"
              >
                {label}
                <X
                  className="h-3 w-3 cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(label);
                  }}
                />
              </span>
            ))
          )}
        </div>
        <ChevronDown className="h-4 w-4 shrink-0 text-stone-400" />
      </button>

      {open && (
        <div className="absolute z-30 mt-2 w-full rounded-xl border border-stone-200 bg-white p-3 shadow-lg">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search all 441 LinkedIn industries..."
              className="h-9 w-full rounded-lg border border-stone-200 pl-9 pr-3 text-sm outline-none focus:border-stone-900"
            />
          </div>

          {!query.trim() && (
            <div className="mt-2.5 border-b border-stone-100 pb-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                Popular for Freelancers &amp; VAs
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {POPULAR_FREELANCER_INDUSTRIES.map((ind) => {
                  const active = selected.includes(ind);
                  const disabled = !active && selected.length >= maxAllowed;
                  return (
                    <button
                      key={ind}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggle(ind)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                        active
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-400 disabled:opacity-40'
                      }`}
                    >
                      {ind}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-2 max-h-52 overflow-y-auto">
            {filtered.map((ind) => {
              const active = selected.includes(ind);
              const disabled = !active && selected.length >= maxAllowed;
              return (
                <button
                  key={ind}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggle(ind)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-sm text-stone-800 hover:bg-stone-100 disabled:opacity-40"
                >
                  <span>{ind}</span>
                  {active && <Check className="h-4 w-4 text-emerald-700" />}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex justify-end border-t border-stone-100 pt-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full bg-stone-900 px-3.5 py-1 text-xs font-semibold text-white"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
