import { useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { sanitizeJira } from '../room/derive';

interface JiraValue {
  value: string;
  /** Caret to restore after render; null when the value was set programmatically. */
  caret: number | null;
}

/**
 * Controlled Jira # field: strips characters other than letters, digits and
 * dashes, uppercases, and restores the caret (app.js jiraInput 'input' handler).
 */
export function useJiraField(initial = '') {
  const ref = useRef<HTMLInputElement>(null);
  // A fresh object each change forces a render (and the caret restore) even
  // when the sanitized value did not change.
  const [state, setState] = useState<JiraValue>({ value: initial, caret: null });

  useLayoutEffect(() => {
    if (state.caret !== null) ref.current?.setSelectionRange(state.caret, state.caret);
  }, [state]);

  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const field = e.target;
    const next = sanitizeJira(field.value, field.selectionStart ?? field.value.length);
    setState({ value: next.value, caret: next.caret });
  };

  const setValue = (value: string) => setState({ value, caret: null });

  return { ref, value: state.value, onChange, setValue };
}
