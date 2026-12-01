/**
 * Server only. Wording replacements ("Revise with AI") applied at render time by the shared text primitive `T`
 * (kit.tsx), so every template built on it gets them without per-template code.
 *
 * - A render runs inside runWithTextEdits(...): renderPdf (kit.tsx) reads the edits from AsyncLocalStorage and
 *   wraps the document in a React context; `T` replaces text in its own string children and in the inline <Text>
 *   runs of rich text (bold, marks) under it. Nested `T` elements handle their own text.
 * - An edit is applied only where its old text sits, exactly once, inside ONE string (a sentence split across bold
 *   and plain runs, or across two text nodes, is never half-applied: it is not applied at all). White space may
 *   differ (wrapping, no-break spaces, zero-width break points); everything else must match exactly.
 * - Every match is recorded (hits / multi per edit), so the caller can verify each edit landed exactly once, and
 *   then checks the rendered PDF text as well (lib/server/agreements/revise.ts). It fails loudly otherwise.
 * - With no edits (no runWithTextEdits, or an empty list) nothing is wrapped and `T` returns exactly the element
 *   it always did: the output is byte for byte the same as before.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { Fragment, cloneElement, createContext, isValidElement, useContext, type Context, type ReactNode } from 'react';
import { Text } from '@react-pdf/renderer';
import { normText, type TextEdit } from '@/lib/agreements/revision';

export interface EditRun {
  edits: (TextEdit & { re: RegExp })[];
  /** Per edit: the (distinct) source strings it was applied in, in the last render. */
  hits: Set<string>[];
  /** Per edit: it matched more than once inside one string (not applied there). */
  multi: boolean[];
}

// One store and one context per process, even if this module is loaded twice (bundler chunks, path aliases):
// the caller sets the edits and `T` reads them through the same objects.
const shared = globalThis as unknown as { __appyTextEditsAls?: AsyncLocalStorage<EditRun>; __appyTextEditsCtx?: Context<EditRun | null> };
const als = (shared.__appyTextEditsAls ??= new AsyncLocalStorage<EditRun>());

export const TextEditsContext = (shared.__appyTextEditsCtx ??= createContext<EditRun | null>(null));

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The old text as a pattern: its characters in order, optional zero-width breaks between them, any white space between words. */
export function editPattern(old: string): RegExp {
  const words = normText(old).split(' ').filter(Boolean);
  const Z = '[\\u200B\\u00AD]?';
  return new RegExp(words.map((w) => [...w].map(esc).join(Z)).join('[\\s\\u00A0\\u200B]+'), 'g');
}

export function newEditRun(edits: TextEdit[]): EditRun {
  return { edits: edits.map((e) => ({ ...e, re: editPattern(e.old) })), hits: edits.map(() => new Set<string>()), multi: edits.map(() => false) };
}

/** Clear the per-render record (a template may render more than once; the last render is the output). */
export function resetEditRun(run: EditRun): void {
  run.hits = run.edits.map(() => new Set<string>());
  run.multi = run.edits.map(() => false);
}

/** Render `fn` with these edits applied by `T` (no edits: the plain render). */
export function runWithTextEdits<R>(run: EditRun | null, fn: () => Promise<R>): Promise<R> {
  return run && run.edits.length ? als.run(run, fn) : fn();
}

export function currentEditRun(): EditRun | null {
  const r = als.getStore();
  return r && r.edits.length ? r : null;
}

function applyToString(s: string, run: EditRun): string {
  let out = s;
  run.edits.forEach((e, i) => {
    e.re.lastIndex = 0;
    const n = (out.match(e.re) ?? []).length;
    if (n === 0) return;
    if (n > 1) {
      run.multi[i] = true;
      return;
    }
    e.re.lastIndex = 0;
    out = out.replace(e.re, () => e.new);
    run.hits[i].add(s);
  });
  return out;
}

function mapChildren(children: ReactNode, run: EditRun): ReactNode {
  if (typeof children === 'string') return applyToString(children, run);
  if (Array.isArray(children)) return children.map((c) => mapChildren(c, run));
  if (isValidElement(children) && (children.type === Text || children.type === Fragment)) {
    const props = children.props as { children?: ReactNode };
    if (props.children === undefined || props.children === null) return children;
    return cloneElement(children, undefined, mapChildren(props.children, run));
  }
  return children;
}

/** `T`'s children with the current render's edits applied (unchanged when there are none). */
export function useEditedChildren(children: ReactNode): ReactNode {
  const run = useContext(TextEditsContext);
  if (!run || !run.edits.length || children === undefined || children === null) return children;
  return mapChildren(children, run);
}
