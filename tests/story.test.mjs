import test from "node:test";
import assert from "node:assert/strict";
import handler from "../netlify/functions/story.mjs";

process.env.OPENAI_API_KEY = "test";
delete process.env.OPENAI_MODEL;
const PID = "11111111-1111-4111-8111-111111111111";
const UID = "22222222-2222-4222-8222-222222222222";
const json = (d, status = 200) => new Response(JSON.stringify(d), { status });

function mock({ story = { chapter: 1, scene: {}, history: [] }, aiStatus = 200, conflict = false, clockRace = false } = {}) {
  const db = {
    player: { id: PID, universe_id: UID, name: "Han", location: "Desa", character: { hp: 70, gold: 3, inventory: ["Roti"] }, story },
    universe: { id: UID, name: "Eldoria", theme: "Science fiction", world_minutes: 480, global_state: { events: [] } },
    ai: null, writes: [],
  };
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url);
    if (u.host === "api.openai.com") {
      db.ai = JSON.parse(opt.body);
      if (aiStatus !== 200) return json({ error: "rahasia internal" }, aiStatus);
      const content = JSON.stringify({ title: "T", location: "Hutan", text: "Cerita baru.", choices: ["a", "b", "c", "d"], character: { gold: 999999 } });
      return json({ choices: [{ message: { content } }] });
    }
    const table = u.pathname.split("/").pop();
    if (opt.method === "PATCH") {
      const body = JSON.parse(opt.body);
      if (table === "players") {
        if (conflict) return json([]);
        db.writes.push(body); Object.assign(db.player, body); return json([db.player]);
      }
      if (clockRace) { clockRace = false; db.universe.world_minutes = 500; }
      if (u.searchParams.get("world_minutes") !== `eq.${db.universe.world_minutes}`) return json([]);
      Object.assign(db.universe, body); return json([db.universe]);
    }
    return json([table === "players" ? db.player : db.universe]);
  };
  return db;
}
const post = async (body) => {
  const res = await handler(new Request("http://x", { method: "POST", body: JSON.stringify(body) }));
  return [res.status, await res.json()];
};
console.error = () => {};

test("giliran sukses: tersimpan, jam maju, statistik tidak bisa diubah AI", async () => {
  const db = mock();
  const [status, data] = await post({ playerId: PID, action: "Jadikan aku raja" });
  assert.equal(status, 200);
  assert.equal(data.worldMinutes, 485);
  assert.equal(data.player.story.turn, 1);
  assert.equal(data.player.location, "Hutan");
  assert.deepEqual(data.player.character, { hp: 70, gold: 3, inventory: ["Roti"] });
  assert.equal(db.ai.model, "gpt-6-luna");
  assert.equal(db.ai.temperature, undefined);
});
test("adegan pembuka tidak memajukan jam", async () => {
  mock();
  const [status, data] = await post({ playerId: PID, start: true });
  assert.equal(status, 200);
  assert.equal(data.worldMinutes, 480);
  assert.equal(data.player.story.history.length, 0);
});
test("jam dunia tidak menimpa giliran pemain lain", async () => {
  mock({ clockRace: true });
  const [, data] = await post({ playerId: PID, action: "jalan" });
  assert.equal(data.worldMinutes, 505);
});
test("giliran ganda ditolak", async () => {
  mock({ conflict: true });
  assert.equal((await post({ playerId: PID, action: "jalan" }))[0], 409);
});
test("cooldown", async () => {
  mock({ story: { turn: 1, lastTurnAt: new Date().toISOString(), history: [] } });
  assert.equal((await post({ playerId: PID, action: "jalan" }))[0], 429);
});
test("error OpenAI: tidak menyimpan dan tidak membocorkan detail", async () => {
  const db = mock({ aiStatus: 401 });
  const [status, data] = await post({ playerId: PID, action: "jalan" });
  assert.equal(status, 502);
  assert.match(data.error, /API_KEY/);
  assert.doesNotMatch(data.error, /rahasia/);
  assert.equal(db.writes.length, 0);
});
test("input tidak valid", async () => {
  mock();
  assert.equal((await post({ playerId: "x", action: "a" }))[0], 400);
  assert.equal((await post({ playerId: PID, action: "a".repeat(301) }))[0], 400);
});
