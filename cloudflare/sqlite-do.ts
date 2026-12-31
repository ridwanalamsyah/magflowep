import { DurableObject } from "cloudflare:workers";
import type { DurableObjectState } from "@cloudflare/workers-types";
import { DAFTAR_SQL_SEED, DAFTAR_SQL_SKEMA } from "./sql-bundle.ts";
import { MIGRASI } from "./sql-migrasi.ts";

interface ItemQuery {
  sql: string;
  params?: unknown[];
  mode?: "all" | "first" | "run";
}

interface TabelDump {
  name: string;
  cols: string[];
  rows: unknown[][];
}

const adalahTrigger = (stmt: string) => /^\s*CREATE\s+TRIGGER\b/i.test(stmt);

function kutipId(nama: string): string {
  return `"${nama.replace(/"/g, '""')}"`;
}

/**
 * Cloudflare SQLite-backed Durable Object (`MagflowSqliteDO`):
 * - Menjalankan engine SQLite native Cloudflare (`ctx.storage.sql`) dengan 69 tabel, indeks, & trigger.
 * - Mendukung eksekusi `/batch` agar `Promise.all` (10–20 query halaman Panel Kantor) tuntas dalam 1 perjalanan.
 * - Mendukung auto-migrasi sekali jalan dari instans lama (`magflow-utama`) ke instans Asia-Pacific (`magflow-apac-v1`)
 *   yang ditempatkan dekat Indonesia (`locationHint: "apac"`).
 */
export class MagflowSqliteDO extends DurableObject<CloudflareEnv> {
  protected declare ctx: DurableObjectState;
  private skemaDasarSiap = false;
  private apacSiap = false;
  private janjiMigrasi: Promise<void> | null = null;

  constructor(ctx: DurableObjectState, env: CloudflareEnv) {
    super(ctx, env);
  }

  private migrasiSiap = false;

  /**
   * Migrasi bertahap (0002+): setiap berkas dijalankan sekali per instans dan dicatat di `_magflow_meta`.
   * Pernyataannya idempoten (IF NOT EXISTS) sehingga aman bila terputus di tengah lalu diulang.
   */
  private terapkanMigrasi() {
    if (this.migrasiSiap) return;
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS _magflow_meta (k TEXT PRIMARY KEY, v TEXT);");
    const sudah = new Set(
      sql
        .exec<{ k: string }>("SELECT k FROM _magflow_meta WHERE k LIKE 'migrasi:%'")
        .toArray()
        .map((r) => r.k),
    );
    for (const m of MIGRASI) {
      if (sudah.has(`migrasi:${m.id}`)) continue;
      const jalankan = () =>
        this.ctx.storage.transactionSync(() => {
          for (const stmt of m.sql) sql.exec(stmt);
          sql.exec("INSERT OR REPLACE INTO _magflow_meta (k, v) VALUES (?, ?)", `migrasi:${m.id}`, new Date().toISOString());
        });
      if (!/^\d{4}_isi_/.test(m.id)) {
        jalankan();
        continue;
      }
      // Berkas `isi_` hanya menambah data, bukan skema. Bila bentrok dengan data yang ada, isiannya dibatalkan utuh dan layanan tetap jalan.
      try {
        jalankan();
      } catch (e) {
        console.error(`Migrasi ${m.id} dilewati:`, e);
        sql.exec("INSERT OR REPLACE INTO _magflow_meta (k, v) VALUES (?, ?)", `migrasi:${m.id}`, `dilewati: ${String(e).slice(0, 300)}`);
      }
    }
    this.migrasiSiap = true;
  }

  /** Inisialisasi instans standar (`magflow-utama`) bila belum ada tabel. */
  private pastikanSkemaUtama() {
    if (this.skemaDasarSiap) return;
    const sql = this.ctx.storage.sql;
    try {
      sql.exec("PRAGMA foreign_keys = ON;");
    } catch {
      // Abaikan bila runtime sudah mengatur bawaan
    }

    const cek = sql
      .exec<{ ada: number }>(
        "SELECT COUNT(*) AS ada FROM sqlite_master WHERE type = 'table' AND name = 'profil_perusahaan'",
      )
      .toArray();

    if ((cek[0]?.ada ?? 0) === 0) {
      this.ctx.storage.transactionSync(() => {
        for (const stmt of DAFTAR_SQL_SKEMA) {
          sql.exec(stmt);
        }
        for (const stmt of DAFTAR_SQL_SEED) {
          sql.exec(stmt);
        }
      });
    }
    this.skemaDasarSiap = true;
  }

  /**
   * Inisialisasi instans Asia-Pacific (`magflow-apac-v1`):
   * Menyalin seluruh data produksi dari `magflow-utama` sebelum memasang trigger penjaga,
   * atau mengisi `DAFTAR_SQL_SEED` bila `magflow-utama` kosong/tidak ada.
   */
  private async pastikanSkemaDanMigrasiApac(): Promise<void> {
    if (this.apacSiap) return;
    if (this.janjiMigrasi) return this.janjiMigrasi;

    this.janjiMigrasi = (async () => {
      const sql = this.ctx.storage.sql;
      sql.exec("CREATE TABLE IF NOT EXISTS _magflow_meta (k TEXT PRIMARY KEY, v TEXT);");
      const meta = sql
        .exec<{ v: string }>("SELECT v FROM _magflow_meta WHERE k = 'migrated_utama_v1'")
        .toArray();

      if (meta.length > 0) {
        try {
          sql.exec("PRAGMA foreign_keys = ON;");
        } catch {
          // Abaikan
        }
        this.apacSiap = true;
        return;
      }

      // 1. Pasang seluruh tabel & indeks terlebih dahulu (tanpa trigger agar impor baris dikunci tidak ditolak).
      try {
        sql.exec("PRAGMA foreign_keys = OFF;");
      } catch {
        // Abaikan
      }
      this.ctx.storage.transactionSync(() => {
        for (const stmt of DAFTAR_SQL_SKEMA) {
          if (!adalahTrigger(stmt)) sql.exec(stmt);
        }
      });

      // 2. Tarik seluruh baris dari instans `magflow-utama` bila tersedia.
      let berhasilSalin = false;
      try {
        if (this.env?.SQLITE_DO) {
          const stubLama = this.env.SQLITE_DO.get(this.env.SQLITE_DO.idFromName("magflow-utama"));
          const res = await stubLama.fetch("http://sqlite-do/dump");
          if (res.ok) {
            const paket = (await res.json()) as { ok: boolean; tables?: TabelDump[] };
            const daftarTabel = paket.tables ?? [];
            const totalBaris = daftarTabel.reduce((n, t) => n + t.rows.length, 0);
            if (paket.ok && totalBaris > 0) {
              this.ctx.storage.transactionSync(() => {
                for (const t of daftarTabel) {
                  if (t.cols.length === 0) continue;
                  const namaTabel = kutipId(t.name);
                  sql.exec(`DELETE FROM ${namaTabel}`);
                  if (t.rows.length === 0) continue;
                  const daftarKol = t.cols.map(kutipId).join(", ");
                  const tandaTanya = t.cols.map(() => "?").join(", ");
                  const sqlIns = `INSERT INTO ${namaTabel} (${daftarKol}) VALUES (${tandaTanya})`;
                  for (const baris of t.rows) {
                    sql.exec(sqlIns, ...baris);
                  }
                }
              });
              berhasilSalin = true;
            }
          }
        }
      } catch {
        // Bila gagal menghubungi instans lama, gunakan seed bawaan agar layanan tetap berjalan normal.
      }

      // 3. Bila instans lama belum berisi data, jalankan seed awal, lalu pasang seluruh trigger penjaga.
      this.ctx.storage.transactionSync(() => {
        if (!berhasilSalin) {
          const jmlPegawai = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM employees").toArray()[0]?.n ?? 0;
          if (jmlPegawai === 0) {
            for (const stmt of DAFTAR_SQL_SEED) {
              sql.exec(stmt);
            }
          }
        }
        for (const stmt of DAFTAR_SQL_SKEMA) {
          if (adalahTrigger(stmt)) sql.exec(stmt);
        }
        sql.exec(
          "INSERT OR REPLACE INTO _magflow_meta (k, v) VALUES ('migrated_utama_v1', ?)",
          new Date().toISOString(),
        );
      });

      try {
        sql.exec("PRAGMA foreign_keys = ON;");
      } catch {
        // Abaikan
      }
      this.apacSiap = true;
    })();

    try {
      await this.janjiMigrasi;
    } finally {
      this.janjiMigrasi = null;
    }
  }

  private buatDaftarTabel(): string[] {
    return this.ctx.storage.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT IN ('_magflow_meta', '_rate_limits') ORDER BY name",
      )
      .toArray()
      .map((t) => t.name);
  }

  /** Hanya kolom biasa (`hidden = 0`), tanpa kolom GENERATED ALWAYS (`hidden = 2` atau `3`). */
  private kolomBiasa(name: string): string[] {
    return this.ctx.storage.sql
      .exec<{ name: string; hidden: number }>(`PRAGMA table_xinfo(${kutipId(name)})`)
      .toArray()
      .filter((c) => Number(c.hidden) === 0)
      .map((c) => c.name);
  }

  private buatDump(): TabelDump[] {
    const sql = this.ctx.storage.sql;
    const hasil: TabelDump[] = [];
    for (const name of this.buatDaftarTabel()) {
      const cols = this.kolomBiasa(name);
      if (cols.length === 0) continue;
      const proyeksi = cols.map(kutipId).join(", ");
      const objekBaris = sql
        .exec(`SELECT ${proyeksi} FROM ${kutipId(name)}`)
        .toArray();
      const rows = objekBaris.map((r) => cols.map((k) => (r[k] === undefined ? null : r[k])));
      hasil.push({ name, cols, rows });
    }
    return hasil;
  }

  /**
   * Mengganti isi semua tabel dengan isi cadangan dalam satu transaksi. Bila satu baris saja gagal,
   * semuanya batal dan data lama tetap utuh. Trigger penjaga dilepas selama proses lalu dipasang lagi.
   */
  private pulihkan(tables: TabelDump[]): { baris: number; dilewati: string[] } {
    const sql = this.ctx.storage.sql;
    const dilewati: string[] = [];
    let baris = 0;
    const kini = new Map(this.buatDaftarTabel().map((n) => [n, this.kolomBiasa(n)]));
    this.ctx.storage.transactionSync(() => {
      sql.exec("PRAGMA defer_foreign_keys = ON;");
      const pemicu = sql.exec<{ name: string; sql: string }>("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND sql IS NOT NULL").toArray();
      for (const t of pemicu) sql.exec(`DROP TRIGGER ${kutipId(t.name)}`);
      const pakai = tables.filter((t) => {
        if (kini.has(t.name)) return true;
        dilewati.push(t.name);
        return false;
      });
      // Sesi masuk yang sekarang dipertahankan (selama akunnya ada), supaya pemulih tidak terlempar keluar
      // dan sesi yang sudah dicabut tidak hidup lagi.
      const kolSesi = kini.get("auth_sessions") ?? [];
      const sesi = kolSesi.length ? sql.exec(`SELECT ${kolSesi.map(kutipId).join(", ")} FROM auth_sessions`).toArray() : [];
      for (const t of pakai) sql.exec(`DELETE FROM ${kutipId(t.name)}`);
      for (const t of pakai) {
        if (t.name === "auth_sessions") continue;
        const ada = kini.get(t.name)!;
        const idx = t.cols.map((c, i) => (ada.includes(c) ? i : -1)).filter((i) => i >= 0);
        if (!idx.length) continue;
        const ins = `INSERT INTO ${kutipId(t.name)} (${idx.map((i) => kutipId(t.cols[i])).join(", ")}) VALUES (${idx.map(() => "?").join(", ")})`;
        for (const r of t.rows) {
          sql.exec(ins, ...idx.map((i) => r[i]));
          baris++;
        }
      }
      if (kolSesi.length) {
        const akun = new Set(sql.exec<{ id: string }>("SELECT id FROM auth_users").toArray().map((u) => u.id));
        const ins = `INSERT INTO auth_sessions (${kolSesi.map(kutipId).join(", ")}) VALUES (${kolSesi.map(() => "?").join(", ")})`;
        for (const r of sesi) if (akun.has(String(r.user_id))) sql.exec(ins, ...kolSesi.map((k) => r[k]));
      }
      const yatim = sql.exec("PRAGMA foreign_key_check;").toArray();
      if (yatim.length) throw new Error(`Relasi data tidak lengkap (${yatim.length} baris).`);
      for (const t of pemicu) sql.exec(t.sql);
    });
    return { baris, dilewati };
  }

  /**
   * Menghapus isi semua tabel kecuali `tetap`, akun `simpan`, dan data orang itu di `milik`, dalam satu transaksi.
   * Baris tersisa yang menunjuk data terhapus dilepas rujukannya, atau dihapus bila rujukannya wajib.
   */
  private kosongkan(simpan: string[], tetap: string[], milik: string[]): number {
    const sql = this.ctx.storage.sql;
    let dihapus = 0;
    const hitung = () => this.buatDaftarTabel().reduce((n, t) => n + Number(sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${kutipId(t)}`).one().n), 0);
    this.ctx.storage.transactionSync(() => {
      const awal = hitung();
      const daftar = JSON.stringify(simpan);
      if (!Number(sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM employees e JOIN auth_users u ON u.id = e.auth_user_id WHERE e.id IN (SELECT value FROM json_each(?))", daftar).one().n)) throw new Error("Tidak ada akun yang tersisa.");
      sql.exec("PRAGMA defer_foreign_keys = ON;");
      const pemicu = sql.exec<{ name: string; sql: string }>("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND sql IS NOT NULL").toArray();
      for (const t of pemicu) sql.exec(`DROP TRIGGER ${kutipId(t.name)}`);
      const lewati = new Set([...tetap, ...milik, "employees", "auth_users", "auth_sessions"]);
      for (const t of this.buatDaftarTabel()) if (!lewati.has(t)) sql.exec(`DELETE FROM ${kutipId(t)}`);
      for (const t of milik) sql.exec(`DELETE FROM ${kutipId(t)} WHERE employee_id NOT IN (SELECT value FROM json_each(?))`, daftar);
      sql.exec("DELETE FROM employees WHERE id NOT IN (SELECT value FROM json_each(?))", daftar);
      sql.exec("DELETE FROM auth_sessions WHERE user_id NOT IN (SELECT auth_user_id FROM employees WHERE auth_user_id IS NOT NULL)");
      sql.exec("DELETE FROM auth_users WHERE id NOT IN (SELECT auth_user_id FROM employees WHERE auth_user_id IS NOT NULL)");
      for (let putaran = 0; ; putaran++) {
        const yatim = sql.exec<{ table: string; rowid: number; fkid: number }>("PRAGMA foreign_key_check;").toArray();
        if (!yatim.length) break;
        if (putaran === 10) throw new Error(`Relasi data tidak lengkap (${yatim.length} baris).`);
        for (const y of yatim) {
          const kol = sql.exec<{ id: number; from: string }>(`PRAGMA foreign_key_list(${kutipId(y.table)})`).toArray().filter((k) => k.id === y.fkid).map((k) => k.from);
          const wajib = sql.exec<{ name: string; notnull: number }>(`PRAGMA table_info(${kutipId(y.table)})`).toArray().some((k) => kol.includes(k.name) && k.notnull);
          if (wajib) sql.exec(`DELETE FROM ${kutipId(y.table)} WHERE rowid = ?`, y.rowid);
          else sql.exec(`UPDATE ${kutipId(y.table)} SET ${kol.map((k) => `${kutipId(k)} = NULL`).join(", ")} WHERE rowid = ?`, y.rowid);
        }
      }
      for (const t of pemicu) sql.exec(t.sql);
      dihapus = awal - hitung();
    });
    return dihapus;
  }

  private cekBatasLajuSqlite(kunci: string, maks: number, jendelaMs: number): boolean {
    const sql = this.ctx.storage.sql;
    sql.exec(
      "CREATE TABLE IF NOT EXISTS _rate_limits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, sampai INTEGER NOT NULL);",
    );
    // maks 0 berarti melepas kunci, dipakai saat kiriman yang dijaga ternyata gagal.
    if (maks <= 0) {
      sql.exec("DELETE FROM _rate_limits WHERE k = ?", kunci);
      return true;
    }
    const kini = Date.now();
    // Bersihkan entri kedaluwarsa sesekali tanpa membebani setiap panggilan
    if (Math.random() < 0.05) {
      sql.exec("DELETE FROM _rate_limits WHERE sampai < ?", kini);
    }
    const baris = sql
      .exec<{ n: number; sampai: number }>("SELECT n, sampai FROM _rate_limits WHERE k = ?", kunci)
      .toArray()[0];
    if (!baris || Number(baris.sampai) < kini) {
      sql.exec("INSERT OR REPLACE INTO _rate_limits (k, n, sampai) VALUES (?, 1, ?)", kunci, kini + jendelaMs);
      return true;
    }
    const baru = Number(baris.n) + 1;
    sql.exec("UPDATE _rate_limits SET n = ? WHERE k = ?", baru, kunci);
    return baru <= maks;
  }

  private jalankanSatu(item: ItemQuery) {
    const normParams = (item.params ?? []).map((p) => {
      if (p === undefined) return null;
      if (p instanceof Uint8Array) {
        return p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength);
      }
      return p;
    });

    const cursor = this.ctx.storage.sql.exec(item.sql, ...normParams);
    if (item.mode === "run") {
      cursor.toArray();
      return { ok: true as const, changes: cursor.rowsWritten };
    }
    const rows = cursor.toArray();
    if (item.mode === "first") {
      return { ok: true as const, row: rows[0] ?? null };
    }
    return { ok: true as const, results: rows };
  }

  async fetch(request: Request): Promise<Response> {
    // Penerus Asisten AI: instans khusus tanpa data, ditempatkan di wilayah yang dilayani Google.
    const tujuanAi = request.headers.get("x-tujuan-ai");
    if (tujuanAi) {
      const kepala = new Headers(request.headers);
      kepala.delete("x-tujuan-ai");
      return fetch(tujuanAi, { method: "POST", headers: kepala, body: await request.text() });
    }
    const url = new URL(request.url);
    const modeApac = request.headers.get("X-Magflow-Target") === "apac-v1";

    if (url.pathname === "/dump") {
      if (modeApac) {
        await this.pastikanSkemaDanMigrasiApac();
        this.terapkanMigrasi();
      } else {
        this.pastikanSkemaUtama();
        this.terapkanMigrasi();
      }
      return Response.json({ ok: true, tables: this.buatDump() });
    }

    if (url.pathname === "/restore" && request.method === "POST") {
      await this.pastikanSkemaDanMigrasiApac();
      this.terapkanMigrasi();
      try {
        const { tables } = (await request.json()) as { tables: TabelDump[] };
        return Response.json({ ok: true, ...this.pulihkan(tables) });
      } catch (e) {
        return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 400 });
      }
    }

    if (url.pathname === "/kosongkan" && request.method === "POST") {
      await this.pastikanSkemaDanMigrasiApac();
      this.terapkanMigrasi();
      try {
        const { simpan, tetap, milik } = (await request.json()) as { simpan: string[]; tetap: string[]; milik: string[] };
        return Response.json({ ok: true, dihapus: this.kosongkan(simpan, tetap, milik) });
      } catch (e) {
        return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 400 });
      }
    }

    if (url.pathname === "/ratelimit") {
      if (modeApac) {
        await this.pastikanSkemaDanMigrasiApac();
        this.terapkanMigrasi();
      } else {
        this.pastikanSkemaUtama();
        this.terapkanMigrasi();
      }
      const body = (await request.json().catch(() => ({}))) as {
        kunci?: string;
        maks?: number;
        jendelaMs?: number;
      };
      const diizinkan = this.cekBatasLajuSqlite(
        String(body.kunci ?? "anon"),
        Number(body.maks ?? 8),
        Number(body.jendelaMs ?? 600_000),
      );
      return Response.json({ ok: true, diizinkan });
    }

    if (modeApac) {
      await this.pastikanSkemaDanMigrasiApac();
      this.terapkanMigrasi();
    } else {
      this.pastikanSkemaUtama();
      this.terapkanMigrasi();
    }

    try {
      this.ctx.storage.sql.exec("PRAGMA foreign_keys = ON;");
    } catch {
      // Abaikan
    }

    if (url.pathname === "/batch") {
      try {
        const body = (await request.json()) as { queries?: ItemQuery[] };
        const daftar = body.queries ?? [];
        const items = daftar.map((q) => {
          try {
            return this.jalankanSatu(q);
          } catch (e) {
            const pesan = e instanceof Error ? e.message : String(e);
            return { ok: false as const, error: `D1_ERROR: ${pesan}` };
          }
        });
        return Response.json({ ok: true, items });
      } catch (e) {
        const pesan = e instanceof Error ? e.message : String(e);
        return Response.json({ ok: false, error: `D1_ERROR: ${pesan}` }, { status: 400 });
      }
    }

    try {
      const body = (await request.json()) as ItemQuery;
      return Response.json(this.jalankanSatu(body));
    } catch (e) {
      const pesan = e instanceof Error ? e.message : String(e);
      return Response.json({ ok: false, error: `D1_ERROR: ${pesan}` }, { status: 400 });
    }
  }
}
