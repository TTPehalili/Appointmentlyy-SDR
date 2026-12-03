/**
 * Merge tokens in call scripts and rebuttals ({{first_name}}, {{calling_as}}, ...).
 *
 * A token with a value is replaced by it. A token without one (an unknown token in a saved playbook, or a field the
 * lead or workspace doesn't have) never reaches the screen: the phrase that introduces it is dropped instead
 * ("I'm with {{calling_as}}. We help..." -> "We help..."; "ramp at {{company}}?" -> "ramp?").
 */
const ANY_TOKEN = /\{\{\s*[a-z_]+\s*\}\}/i;
const CONNECTED_TOKEN = /\s*,?\s*\b(?:with|from|at|for|of|in|as|across|like|over at)\s+(?:the\s+)?\{\{\s*[a-z_]+\s*\}\}(?:'s)?/gi;
const BARE_TOKEN = /\s*,?\s*\{\{\s*[a-z_]+\s*\}\}(?:'s)?/gi;
const SENTENCE_START = String.raw`(^|["“]|[.!?]["”]?\s+)`;
const EMPTY_SENTENCE = new RegExp(`${SENTENCE_START}(?:I'm|I am|this is|it's|we're|we are)\\s*[.!?]\\s*`, 'gi');
const LEADING_COMMA = new RegExp(`${SENTENCE_START},\\s*`, 'g');

export type ScriptTokenValues = Record<string, string | null | undefined>;

export function fillScriptTokens(text: string, values: ScriptTokenValues): string {
  if (!text) return '';
  const valueOf = (key: string) => (values[key.toLowerCase()] ?? '').trim();
  let out = text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (all, key: string) => valueOf(key) || all);
  if (!ANY_TOKEN.test(out)) return out;
  out = out
    .replace(CONNECTED_TOKEN, '')
    .replace(BARE_TOKEN, '')
    .replace(EMPTY_SENTENCE, '$1')
    .replace(LEADING_COMMA, '$1')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/,([.!?])/g, '$1')
    .replace(/(["“])\s+/g, '$1')
    .replace(/ {2,}/g, ' ')
    .trim();
  // A sentence that now starts with a lower-case word gets its capital back.
  return out.replace(new RegExp(`${SENTENCE_START}([a-z])`, 'g'), (_m, lead: string, c: string) => lead + c.toUpperCase());
}
