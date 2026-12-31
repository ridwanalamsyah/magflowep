/** Nomor HP ke bentuk +62. "0821 4001-2200" dan "62821…" sama-sama diterima. */
export function rapikanHp(v: string): string {
  const n = v.replace(/[^\d+]/g, "");
  return n.startsWith("+") ? n : n.startsWith("0") ? `+62${n.slice(1)}` : n.startsWith("8") ? `+62${n}` : `+${n}`;
}
