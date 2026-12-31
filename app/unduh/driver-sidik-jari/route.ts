/** Driver alat sidik jari USB langsung dari penyimpanan ZKTeco. Lewat alamat kita supaya bisa diganti tanpa memperbarui program di laptop. */
export function GET() {
  return new Response(null, { status: 302, headers: { location: "https://new-website-file.s3.ap-southeast-1.amazonaws.com/files/20220725/9774a946c3f659ddf2ae90bc8dadc3eb.rar", "cache-control": "no-store" } });
}
