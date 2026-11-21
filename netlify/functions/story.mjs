// Server-side AI story generation. Set OPENAI_API_KEY in Netlify environment variables.
export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return Response.json({ error: "OPENAI_API_KEY belum dipasang" }, { status: 503 });
  try {
    const body = await req.json();
    const system = `Kamu adalah game master RPG multiplayer bernama Chronicles. Buat kelanjutan cerita hanya untuk karakter pemain ini. Semua pemain berbagi universe dan kejadian global, tetapi pilihan dan cerita pribadi setiap karakter independen. Jangan mengubah tindakan pemain lain. Jaga kontinuitas dari riwayat yang diberikan. Jangan membuat hasil pilihan otomatis selalu berhasil; pertimbangkan risiko, skill, inventaris, dan kondisi karakter. Tulis dalam bahasa Indonesia yang hidup, ringkas, dan sinematik. Hindari detail kekerasan grafis. Balas HANYA JSON valid dengan struktur: {"title":"judul adegan","location":"nama lokasi","text":"narasi 2-4 paragraf","choices":["pilihan 1","pilihan 2","pilihan 3","pilihan 4"],"chapter":1,"character":{"hp":100,"gold":10,"inventory":[],"skills":{}}}.`;
    const user = `Universe: ${body.universe}\nTema: ${body.theme}\nWaktu dunia menit dari awal hari: ${body.world_minutes}\nKarakter dan status: ${JSON.stringify(body.player)}\nTindakan terakhir: ${body.action}\nBuat konsekuensi masuk akal dan adegan berikutnya. Pertahankan statistik kecuali ada alasan cerita untuk berubah.`;
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-4.1-mini", temperature: 0.85, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] })
    });
    if (!response.ok) return new Response(await response.text(), { status: 502 });
    const data = await response.json();
    return Response.json(JSON.parse(data.choices[0].message.content));
  } catch (error) {
    return Response.json({ error: "Gagal membuat cerita", detail: String(error) }, { status: 500 });
  }
};
