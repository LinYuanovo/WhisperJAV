import { createContext, useContext } from 'react';
import chinese from './locale-zh.json';
import additions from './locale-en.json';

export const Locale = createContext('zh-CN');
const zh: Record<string, string> = chinese;
const en: Record<string, string> = { ...Object.fromEntries(Object.entries(zh).map(([english, chinese]) => [chinese, english])), ...additions };
export function translate(text: string, language: string) {
  if (text === 'English' || text === '简体中文') return text;
  if (language === 'en') {
    if (en[text]) return en[text];
    return text.replace(/第 (\d+) 遍/g, 'Pass $1').replace(/（已保存）/g, ' (saved)').replace(/显示 (\d+) \/ (\d+) 条记录/, 'Showing $1 / $2 entries');
  }
  return zh[text] || text;
}
export function useI18n() { const language = useContext(Locale); return (text: string) => translate(text, language); }
