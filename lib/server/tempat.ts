import { GalatApi } from "@/lib/server/konteks";
import { ambilTautan, bacaTitik, daerahDari, diIndonesia, namaDariTautan, tautanGoogle, type TitikPeta } from "@/lib/tempat";

export interface Tempat extends TitikPeta {
  nama: string;
  /** Titiknya persis dari tautan atau angka yang ditempel, bukan hasil pencarian alamat. */
  tepat: boolean;
  /** Tempat yang dicari tidak ditemukan; ini daerah di sekitarnya. */
  perkiraan?: boolean;
}

const BATAS = 5_000;
const KEPALA = { "user-agent": "panel-kantor/1.0", "accept-language": "id" };

/** Mengikuti tautan pendek Google sampai alamat lengkapnya. Setiap lompatan harus tetap di layanan peta Google. */
async function bukaTautan(awal: URL): Promise<{ titik: TitikPeta | null; nama: string | null }> {
  let u = awal;
  let nama: string | null = null;
  for (let i = 0; i < 5; i++) {
    const titik = bacaTitik(u.href);
    if (titik) return { titik, nama: namaDariTautan(u) };
    nama = namaDariTautan(u) ?? nama;
    const res = await fetch(u, { redirect: "manual", headers: KEPALA, signal: AbortSignal.timeout(BATAS) });
    const ke = res.headers.get("location");
    if (!ke) {
      // Halaman tempat memuat gambar peta kecil yang berisi titiknya.
      const isi = res.ok ? (await res.text()).slice(0, 400_000) : "";
      const m = /center=(-?\d+\.\d+)(?:%2C|,)(-?\d+\.\d+)/.exec(isi);
      return { titik: m ? bacaTitik(`${m[1]},${m[2]}`) : null, nama };
    }
    await res.body?.cancel().catch(() => undefined);
    const berikut = tautanGoogle(new URL(ke, u).href);
    if (!berikut) {
      const t = bacaTitik(ke);
      return { titik: t, nama };
    }
    u = berikut;
  }
  return { titik: null, nama };
}

/** Sambungan yang putus sesaat dicoba sekali lagi. */
const cobaDua = async <T>(f: () => Promise<T>): Promise<T> => f().catch(async () => (await new Promise((r) => setTimeout(r, 400)), f()));

const rapikan = (d: Tempat[]) => d.filter((t) => t.nama && diIndonesia(t)).slice(0, 5);

async function cariNominatim(q: string): Promise<Tempat[]> {
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: "jsonv2", countrycodes: "id", limit: "5" })}`, { headers: KEPALA, signal: AbortSignal.timeout(BATAS) });
  if (!res.ok) throw new Error(`Pencarian alamat ${res.status}`);
  const d = (await res.json()) as { display_name?: string; lat?: string; lon?: string }[];
  return rapikan(d.map((x) => ({ nama: String(x.display_name ?? "").replace(/, Indonesia$/, ""), lat: Number(x.lat), lng: Number(x.lon), tepat: false })));
}

async function cariPhoton(q: string): Promise<Tempat[]> {
  const res = await fetch(`https://photon.komoot.io/api/?${new URLSearchParams({ q, limit: "5", bbox: "94,-11,141.5,6.5" })}`, { headers: KEPALA, signal: AbortSignal.timeout(3_000) });
  if (!res.ok) throw new Error(`Pencarian alamat cadangan ${res.status}`);
  const d = (await res.json()) as { features?: { geometry?: { coordinates?: number[] }; properties?: Record<string, string> }[] };
  return rapikan(
    (d.features ?? []).map((f) => {
      const p = f.properties ?? {};
      return { nama: [...new Set([p.name, p.street, p.district, p.city ?? p.county, p.state].filter(Boolean))].join(", "), lat: Number(f.geometry?.coordinates?.[1]), lng: Number(f.geometry?.coordinates?.[0]), tepat: false };
    }),
  );
}

/** Alamat, nama tempat, atau tautan Google Maps menjadi daftar titik yang bisa dipilih. */
export async function cariTempat(teks: string): Promise<Tempat[]> {
  const langsung = bacaTitik(teks);
  if (langsung) return [{ ...langsung, nama: "Titik dari tautan", tepat: true }];
  let q = teks.trim();
  const tautan = ambilTautan(teks);
  if (tautan) {
    const u = tautanGoogle(tautan);
    if (!u) throw new GalatApi(422, "Tautan ini bukan dari Google Maps. Tempel tautan Google Maps atau tulis alamatnya.", "tautan_tidak_dikenal");
    const h = await bukaTautan(u).catch(() => ({ titik: null, nama: null }));
    if (h.titik) return [{ ...h.titik, nama: h.nama && !bacaTitik(h.nama) ? h.nama : "Titik dari tautan", tepat: true }];
    if (!h.nama) throw new GalatApi(422, "Titik di tautan ini tidak terbaca. Tulis alamatnya, lalu geser peta ke tempatnya.", "tautan_tanpa_titik");
    q = h.nama;
  }
  // Dua layanan pencarian; yang kedua dipakai bila yang pertama kosong atau sedang tidak bisa dihubungi.
  let terhubung = false;
  for (const cari of [cariNominatim, cariPhoton]) {
    const d = await (cari === cariNominatim ? cobaDua(() => cari(q)) : cari(q)).catch(() => null);
    terhubung ||= d !== null;
    if (d?.length) return d;
  }
  if (!terhubung) throw new GalatApi(503, "Pencarian alamat sedang tidak bisa dipakai. Tempel tautan Google Maps, atau pilih di peta.", "cari_gagal");
  // Nama pabrik atau gardu sering tidak ada di peta umum: cari daerahnya, lalu petanya tinggal digeser.
  for (const daerah of daerahDari(q)) {
    const d = await cariNominatim(daerah).catch(() => []);
    if (d.length) return d.map((t) => ({ ...t, perkiraan: true }));
  }
  return [];
}
