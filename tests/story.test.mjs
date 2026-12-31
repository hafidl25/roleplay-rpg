import test from "node:test";
import assert from "node:assert/strict";
import handler, { knowledge, resolve, sheet, prepare, facts } from "../netlify/functions/story.mjs";

Object.assign(process.env, { GEMINI_API_KEY: "g", SUPABASE_SERVICE_ROLE_KEY: "s" });
delete process.env.GEMINI_MODEL;
console.error = () => {};
const json = (d, status = 200) => new Response(JSON.stringify(d), { status });
let T, event, aiStatus, lastPrompt, verdict;

function reset() {
  T = { universes: [], players: [], world_events: [], player_secrets: [] };
  event = { kind: "keributan", description: "Han membuat keributan di pasar.", rumor: "Ada keributan di pasar.", impact: "Penjaga waspada.", npcs: [] };
  aiStatus = 200;
  verdict = { feasible: true, reason: "", needs_roll: false, ability: "dex", difficulty: "sedang", risk: "tidak_ada", travel: true };
}
globalThis.fetch = async (url, opt = {}) => {
  const u = new URL(url);
  if (u.host.includes("googleapis")) {
    lastPrompt = JSON.parse(JSON.parse(opt.body).messages[1].content);
    if (aiStatus !== 200) return json({ error: "rahasia" }, aiStatus);
    if (JSON.parse(opt.body).response_format.json_schema.name === "verdict") return json({ choices: [{ message: { content: JSON.stringify(verdict) } }] });
    const content = JSON.stringify({ title: "T", location: "Pasar", text: "Cerita.", choices: ["a", "b", "c", "d"], event });
    return json({ choices: [{ message: { content } }] });
  }
  const table = u.pathname.split("/").pop();
  if (u.pathname.includes("/rpc/")) {
    const a = JSON.parse(opt.body);
    if (table === "turn_sync") return json({ blocked: false, round: 1, status: Object.fromEntries(T.players.map((p) => [p.id, "menunggu"])) });
    if (table === "claim_turn") return json("ok");
    if (table === "finish_turn") {
      const p = T.players.find((x) => x.id === a.p_player);
      Object.assign(p, { story: a.p_story, location: a.p_location, character: a.p_character });
      return json(true);
    }
    return json(null);
  }
  if (table === "turn_log" || table === "interactions") return json([]);
  const match = (r) => [...u.searchParams].every(([k, v]) => {
    if (["select", "order", "limit"].includes(k)) return true;
    const value = k === "story->>turn" ? r.story.turn : r[k];
    return v === "is.null" ? value === undefined : String(value) === v.slice(3);
  });
  if (opt.method === "POST") {
    const row = JSON.parse(opt.body);
    if (table === "world_events") row.id = T.world_events.length + 1;
    T[table].push(row);
    return json([row], 201);
  }
  const rows = T[table].filter(match);
  if (opt.method === "PATCH") rows.forEach((r) => Object.assign(r, JSON.parse(opt.body)));
  return json(table === "world_events" ? [...rows].reverse() : rows);
};
const post = async (body) => {
  const res = await handler(new Request("http://x", { method: "POST", body: JSON.stringify(body) }));
  return [res.status, await res.json()];
};
const setup = async () => {
  reset();
  const [, a] = await post({ op: "create", name: "Han", universeName: "Eldoria", theme: "Science fiction" });
  const [, b] = await post({ op: "join", name: "Lia", room: a.universe.code });
  return [a, b];
};
const act = (p, extra = {}) => post({ playerId: p.player.id, secret: p.secret, action: "jalan", ...extra });
const cool = () => T.players.forEach((p) => delete p.story.lastTurnAt);

test("create/join; hash rahasia tidak dikirim balik", async () => {
  const [a, b] = await setup();
  assert.equal(b.players.length, 2);
  assert.equal(b.universe.id, a.universe.id);
  assert.doesNotMatch(JSON.stringify(b), /secret_hash/);
});
test("tidak bisa memakai karakter orang lain", async () => {
  const [a, b] = await setup();
  assert.equal((await act(a, { secret: b.secret }))[0], 403);
  assert.equal((await post({ op: "state", playerId: a.player.id }))[0], 403);
});
test("karakter lama bisa diklaim satu kali", async () => {
  const [a] = await setup();
  T.player_secrets = [];
  assert.ok((await post({ op: "state", playerId: a.player.id }))[1].secret);
  assert.equal((await post({ op: "state", playerId: a.player.id }))[0], 403);
});
test("pelaku tahu fakta; pemain jauh baru dengar rumor setelah jeda", async () => {
  const [a, b] = await setup();
  const [, after] = await act(a);
  assert.equal(after.journal[0].source, "kamu");
  let [, other] = await post({ op: "state", playerId: b.player.id, secret: b.secret });
  assert.equal(other.journal.length, 0);
  T.universes[0].world_minutes += 30;
  [, other] = await post({ op: "state", playerId: b.player.id, secret: b.secret });
  assert.equal(other.journal[0].source, "rumor");
  assert.doesNotMatch(JSON.stringify(other.journal), /Han/);
  cool();
  event = { ...event, kind: "tidak_ada" };
  await act(b);
  assert.equal(lastPrompt.pengetahuan_karakter[0].sumber, "rumor");
});
test("pemain di lokasi yang sama jadi saksi", async () => {
  const [a, b] = await setup();
  T.players[1].location = "pasar";
  await act(a);
  assert.equal(knowledge(T.world_events, b.player.id, 0)[0].source, "saksi");
});
test("kematian dan perang belum boleh dicatat AI", async () => {
  const [a] = await setup();
  event = { ...event, description: "Raja terbunuh." };
  assert.equal((await act(a))[0], 200);
  assert.equal(T.world_events.length, 0);
});
test("AI gagal: tidak ada yang berubah, detail tidak bocor", async () => {
  const [a] = await setup();
  aiStatus = 429;
  const [status, data] = await act(a);
  assert.equal(status, 502);
  assert.doesNotMatch(data.error, /rahasia/);
  assert.equal(T.players[0].story.turn, undefined);
  assert.equal(T.universes[0].world_minutes, 480);
});

const v = (x = {}) => ({ feasible: true, needs_roll: true, ability: "dex", difficulty: "sedang", risk: "berat", reason: "", ...x });
const thief = () => sheet({ hp: 100 }, "Penyusup");
test("modifier atribut + kelas menentukan hasil", () => {
  assert.equal(resolve(thief(), v(), 7).roll.outcome, "berhasil"); // 7+3+2=12
  assert.equal(resolve(thief(), v(), 4).roll.outcome, "sebagian");
  assert.equal(resolve(thief(), v(), 2).roll.outcome, "gagal");
});
test("kritis, konsekuensi HP, dan mustahil", () => {
  assert.equal(resolve(thief(), v({ difficulty: "nyaris_mustahil" }), 20).roll.outcome, "kritis");
  assert.equal(resolve(thief(), v({ difficulty: "mudah" }), 1).character.hp, 68);
  assert.equal(resolve(thief(), v({ feasible: false }), 20).roll.xp, 0);
});
test("naik level menambah HP dan atribut", () => {
  const { character, roll } = resolve({ ...thief(), xp: 90 }, v(), 15);
  assert.equal(roll.levelUp, true);
  assert.equal(character.level, 2);
  assert.equal(character.attrs.dex, 17);
  assert.equal(character.hp, character.maxHp);
});
test("hasil dadu disimpan dan dikirim ke narator; karakter lama pilih kelas sekali", async () => {
  const [a] = await setup();
  verdict = v();
  const [, data] = await act(a);
  assert.ok(data.player.story.scene.roll.d20 >= 1);
  assert.ok(lastPrompt.hasil_mekanik.hasil);
  delete T.players[0].character.class;
  const pick = () => post({ op: "class", playerId: a.player.id, secret: a.secret, className: "Petarung" });
  assert.equal((await pick())[1].player.character.attrs.str, 16);
  assert.equal((await pick())[0], 409);
});

const han = { id: "h", name: "Han", location: "Pasar" };
const klein = { id: "k", name: "Klein", location: "Pasar", character: sheet({}, "Petualang") };
const approach = (x) => ({ feasible: true, target: "klein", kind: "dekati", stealth: false, stay_hidden: false, direction: "depan", speech: "", item: "", gold: 0, needs_roll: false, ...x });
const run = (x, d20) => {
  const c = sheet({ inventory: ["Roti"], gold: 5 }, "Penyusup");
  const p = prepare(approach(x), han, c, [klein], { k: "menunggu" });
  const r = resolve(c, p.verdict, d20);
  return { ...p, fact: p.target && facts(p.verdict, r.roll, han, klein, r.character) };
};
test("dari depan: target sadar", () => {
  const { fact } = run({}, 10);
  assert.equal(fact.targetKnows, true);
  assert.equal(fact.target_sadar_sebelumnya, true);
});
test("diam-diam lalu mengagetkan vs tetap sembunyi vs ketahuan", () => {
  const sneak = { stealth: true, direction: "belakang" };
  assert.equal(run(sneak, 18).fact.target_sadar_sebelumnya, false);
  assert.equal(run({ ...sneak, stay_hidden: true }, 18).fact.targetKnows, false);
  const seen = run({ ...sneak, stay_hidden: true }, 2).fact;
  assert.equal(seen.targetKnows, true);
  assert.equal(seen.target_sadar_sebelumnya, true);
});
test("barang yang tidak dimiliki dan target offline ditolak", () => {
  assert.equal(run({ kind: "beri", item: "Pedang" }, 10).verdict.feasible, false);
  assert.equal(prepare(approach({}), han, {}, [klein], { k: "offline" }).verdict.feasible, false);
});
