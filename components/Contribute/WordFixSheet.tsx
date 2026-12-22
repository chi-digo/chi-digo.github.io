'use client';

import { useState, type ReactNode } from 'react';
import { BottomSheet } from '@chi-digo/design-system';
import { useLocale, useTranslations } from '@/lib/i18n/context';
import { refreshWordOverlay } from '@/lib/dictionary/loader';
import { track } from '@/lib/analytics/track';
import { POS_ABBREVIATIONS } from '@/lib/constants';
import type { DictionaryEntry, Sense } from '@/lib/dictionary/types';
import type { WordEntry } from '@/lib/contributions/apply/words';
import { canSuggest } from './WordContribute';
import { DefinitionForm, ExampleForm, ExampleFixForm, EquivalentsForm, VariantForm, FlagForm } from './WordForms';
import styles from './Contribute.module.css';

/** One meaning the reader can pick: an entry (a homonym) and one of its senses, numbered across the page. */
type Meaning = { n: number; entry: DictionaryEntry; sense: Sense };
type Form =
  | { kind: 'definition' } | { kind: 'example_fix'; index: number } | { kind: 'example' }
  | { kind: 'equivalents'; lang: 'sw' | 'en' } | { kind: 'variant' } | { kind: 'flag' };

const clean = (h: string) => h.replace(/[\d;]+$/, '');

/**
 * "Spotted something wrong? Suggest a fix" (ISSUES UX-4, owner 2026-12-22): one quiet line at the end of
 * the word page instead of links under every meaning. The reader picks the meaning first, seeing each one
 * as it reads on the page, then what about it to fix; the form opens with that meaning quoted on top.
 */
export function WordFixSheet({ headword, entries, contributions = 'all' }: {
  headword: string;
  entries: DictionaryEntry[];
  contributions?: 'all' | 'flag_only';
}) {
  const t = useTranslations();
  const c = t.contribute;
  const { locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Meaning | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  // Sent: the form shows its thank-you, and closing it ends the flow instead of going back.
  const [sent, setSent] = useState(false);

  const meanings: Meaning[] = [];
  for (const entry of entries.filter((e) => !e.is_redirect && canSuggest(e))) {
    for (const sense of entry.senses) meanings.push({ n: meanings.length + 1, entry, sense });
  }
  if (!meanings.length) return null;
  const single = meanings.length === 1;
  const current = picked ?? (single ? meanings[0] : null);

  const definitionOf = (s: Sense) => (locale === 'sw' ? s.definition_sw : locale === 'dg' ? s.definition_dg : s.definition_en)
    || s.definition_en || s.definition_dg || s.definition_sw || '';
  const label = (m: Meaning) => `${c.fix_meaning.replace('{n}', String(m.n))}${m.entry.pos ? ` · ${POS_ABBREVIATIONS[m.entry.pos] || m.entry.pos_en || m.entry.pos}` : ''}`;
  const quote = (m: Meaning, what?: string): ReactNode => (
    <>
      <span className={styles.quoteLabel}>{label(m)}{what ? ` · ${what}` : ''}</span>
      <span className={styles.quoteText}>{definitionOf(m.sense)}</span>
    </>
  );

  const start = () => {
    track('contribute', 'dictionary', 'fix_sheet_open', { headword });
    setPicked(null);
    setForm(null);
    setSent(false);
    setOpen(true);
  };
  const closeAll = () => {
    setOpen(false);
    setForm(null);
    setPicked(null);
  };
  const choose = (f: Form) => {
    track('contribute', 'dictionary', `fix_sheet_${f.kind}`, { headword });
    setSent(false);
    setForm(f);
  };
  // A form's Cancel goes back to the choices; after sending, closing ends the flow.
  const back = () => (sent ? closeAll() : setForm(null));
  const done = () => {
    refreshWordOverlay();
    setSent(true);
  };
  const flagOnly = (m: Meaning) => contributions === 'flag_only' || !!(m.entry as WordEntry).provisional;

  const step = !current ? 1 : 2;
  const total = single ? 2 : 3;
  const shown = single ? step - 1 : step;

  return (
    <>
      <p className={styles.fixLine}>
        {c.fix_line_prompt}{' '}
        <button type="button" className={styles.textBtn} onClick={start}>{c.fix_line_link}</button>
      </p>

      <BottomSheet open={open && !form} onClose={closeAll} title={c.fix_sheet_title.replace('{word}', clean(headword))} size="content">
        <div className={styles.sheet}>
          <p className={styles.fixStep} aria-live="polite">{c.fix_step.replace('{n}', String(shown)).replace('{total}', String(total))}</p>
          {!current ? (
            <>
              <p className={styles.intro}>{c.fix_pick_meaning}</p>
              <ul className={styles.fixCards}>
                {meanings.map((m) => (
                  <li key={`${m.entry.id}:${m.sense.sense_id}`}>
                    <button type="button" className={styles.fixCard} onClick={() => setPicked(m)}>
                      <span className={styles.quoteLabel}>{label(m)}</span>
                      <span className={styles.fixCardText}>{definitionOf(m.sense)}</span>
                      {m.sense.examples[0] && <span className={styles.fixCardExample} lang="dg">{m.sense.examples[0].dg}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              {!single && <button type="button" className={styles.textBtn} onClick={() => setPicked(null)}>‹ {c.fix_all_meanings}</button>}
              <div className={styles.quote}>{quote(current)}</div>
              <h3 className={styles.fixWhat}>{c.fix_what}</h3>
              <ul className={styles.fixOptions}>
                {!flagOnly(current) && (
                  <>
                    <li><button type="button" onClick={() => choose({ kind: 'definition' })}>{c.fix_opt_definition}<small>{c.fix_opt_definition_hint}</small></button></li>
                    {current.sense.examples.map((ex, i) => (
                      <li key={i}><button type="button" onClick={() => choose({ kind: 'example_fix', index: i })}>{c.fix_opt_example}<small lang="dg">“{ex.dg}”</small></button></li>
                    ))}
                    <li><button type="button" onClick={() => choose({ kind: 'example' })}>{c.fix_opt_add_example}</button></li>
                    <li><button type="button" onClick={() => choose({ kind: 'equivalents', lang: 'sw' })}>{c.fix_opt_eq_sw}<small lang="sw">{current.entry.equivalents_sw.join(', ') || '—'}</small></button></li>
                    <li><button type="button" onClick={() => choose({ kind: 'equivalents', lang: 'en' })}>{c.fix_opt_eq_en}<small lang="en">{current.entry.equivalents_en.join(', ') || '—'}</small></button></li>
                    <li><button type="button" onClick={() => choose({ kind: 'variant' })}>{c.word_menu_variant}</button></li>
                  </>
                )}
                <li><button type="button" onClick={() => choose({ kind: 'flag' })}>{c.word_menu_flag}</button></li>
              </ul>
            </>
          )}
        </div>
      </BottomSheet>

      {current && form?.kind === 'definition' && <DefinitionForm open onClose={back} onSubmitted={done} entry={current.entry} senseId={current.sense.sense_id} quote={quote(current)} />}
      {current && form?.kind === 'example_fix' && <ExampleFixForm open onClose={back} onSubmitted={done} entry={current.entry} senseId={current.sense.sense_id} index={form.index} quote={quote(current, c.fix_example_label)} />}
      {current && form?.kind === 'example' && <ExampleForm open onClose={back} onSubmitted={done} entry={current.entry} senseId={current.sense.sense_id} quote={quote(current)} />}
      {current && form?.kind === 'equivalents' && <EquivalentsForm open onClose={back} onSubmitted={done} entry={current.entry} lang={form.lang} quote={quote(current)} />}
      {current && form?.kind === 'variant' && <VariantForm open onClose={back} onSubmitted={done} entry={current.entry} quote={quote(current)} />}
      {current && form?.kind === 'flag' && <FlagForm open onClose={back} onSubmitted={done} entry={current.entry} quote={quote(current)} />}
    </>
  );
}
