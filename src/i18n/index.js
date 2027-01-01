import { useState } from 'react';
import { vault as ptBR } from './pt-BR/vault';
import { vault as enUS } from './en-US/vault';

export const locales = {
  'pt-BR': { vault: ptBR },
  'en-US': { vault: enUS }
};

export function detectInitialLocale() {
  try {
    const saved = localStorage.getItem('barao_vault_locale');
    if (saved && locales[saved]) return saved;
  } catch {
    // ignore storage error
  }
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('pt')) {
    return 'pt-BR';
  }
  return 'en-US';
}

export function translate(locale, key, vars = {}) {
  const dict = locales[locale] || locales['pt-BR'];
  const val = String(key)
    .split('.')
    .reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), dict);
  if (typeof val !== 'string') return key;
  return val.replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
}

export function useI18n() {
  const [locale, setLocaleState] = useState(detectInitialLocale);

  const setLocale = (next) => {
    if (!locales[next]) return;
    setLocaleState(next);
    try {
      localStorage.setItem('barao_vault_locale', next);
    } catch {
      // ignore storage error
    }
  };

  return {
    locale,
    setLocale,
    messages: (locales[locale] || locales['pt-BR']).vault,
    t: (key, vars) => translate(locale, `vault.${key}`, vars)
  };
}
