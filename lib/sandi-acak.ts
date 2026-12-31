/** Kata sandi acak 12 karakter tanpa huruf yang mudah tertukar, selalu memuat huruf dan angka. */
export function sandiAcak(): string {
  const huruf = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const angka = "23456789";
  const semua = huruf + angka;
  const b = crypto.getRandomValues(new Uint32Array(12));
  const s = Array.from(b, (x) => semua[x % semua.length]).join("");
  return s.slice(0, 10) + huruf[b[10] % huruf.length] + angka[b[11] % angka.length];
}
