import { Checkbox, Input, Label, ListBox, Select, TextField, TextArea } from '@heroui/react';
import { Check, ChevronDown } from './icons';
import type { Option } from './desktop';
import { useI18n } from './i18n';
export function Choice({ label, value, options, onChange, disabled = false }: { label: string; value: unknown; options: Option[]; onChange: (value: string) => void; disabled?: boolean }) {
  const t = useI18n();
  const values = options.some(option => option.id === String(value)) || !value ? options : [{ id: String(value), label: `${value}（已保存）` }, ...options];
  return <Select className="field-select" aria-label={t(label)} value={String(value ?? '')} onChange={value => onChange(String(value))} isDisabled={disabled}><span className="label">{t(label)}</span><Select.Trigger><Select.Value /><Select.Indicator><ChevronDown /></Select.Indicator></Select.Trigger><Select.Popover><ListBox>{values.map(option => <ListBox.Item id={option.id} key={option.id} isDisabled={option.disabled} textValue={t(option.label)}><Label>{t(option.label)}</Label><ListBox.ItemIndicator><Check /></ListBox.ItemIndicator></ListBox.Item>)}</ListBox></Select.Popover></Select>;
}
export function Field({ label, value, onChange, type = 'text', disabled = false, multiline = false }: { label: string; value: unknown; onChange: (value: string) => void; type?: 'text' | 'password' | 'number'; disabled?: boolean; multiline?: boolean }) {
  const t = useI18n();
  return <TextField isDisabled={disabled} value={String(value ?? '')} onChange={onChange}><Label>{t(label)}</Label>{multiline ? <TextArea rows={3} /> : <Input type={type} />}</TextField>;
}
export function Tick({ label, value, onChange, disabled = false }: { label: string; value: unknown; onChange: (value: boolean) => void; disabled?: boolean }) {
  const t = useI18n();
  return <Checkbox isDisabled={disabled} isSelected={!!value} onChange={onChange}><Checkbox.Content><Checkbox.Control><Checkbox.Indicator><Check size={14} /></Checkbox.Indicator></Checkbox.Control><Label>{t(label)}</Label></Checkbox.Content></Checkbox>;
}
