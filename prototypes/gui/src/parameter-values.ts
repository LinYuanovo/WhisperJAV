/** Temperature JSON must contain numbers, not another quoted JSON string. */
export function parseTemperature(text: string): number | number[] {
  const message = 'temperature 必须是非负数字或非空数字数组，例如 0 或 [0, 0.2]。';
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error(message); }
  const values = Array.isArray(value) ? value : [value];
  if (!values.length || values.some(item => typeof item !== 'number' || !Number.isFinite(item) || item < 0)) throw new Error(message);
  return value as number | number[];
}
