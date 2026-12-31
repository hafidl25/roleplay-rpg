// Pertarungan, ekonomi, dan event dunia. Semua dihitung server, tanpa AI.
import { randomInt } from "node:crypto";

const ENEMIES = [["Preman", 18, 11, 2, 4], ["Prajurit", 30, 14, 4, 7], ["Monster", 45, 13, 5, 9]];
const ITEMS = { Roti: 4, Obat: 15, Senjata: 40, Armor: 50 };
const PROPERTY = { Rumah: 100, Usaha: 150 };
const EVENTS = {
  "Perang antarkerajaan": { Senjata: 1.6, Armor: 1.6, Roti: 1.5 },
  "Wabah penyakit": { Obat: 2 }, "Bencana alam": { Roti: 1.8 }, "Krisis ekonomi": { Roti: 1.3, Obat: 1.3, Senjata: 1.3, Armor: 1.3 },
  "Pemberontakan": { Senjata: 1.4 }, "Pergantian pemimpin": {}, "Invasi musuh": { Senjata: 1.5 }, "Organisasi baru muncul": {},
};
// Tampilan per tema: [3 musuh], [Roti, Obat, Senjata, Armor]. Kunci barang di database tetap sama.
const SKINS = {
  "Medieval fantasy": [["Bandit", "Prajurit bayaran", "Troll"], ["Roti", "Ramuan", "Pedang", "Baju zirah"]],
  "Dark medieval fantasy": [["Perampok makam", "Ksatria terkutuk", "Iblis bayangan"], ["Roti keras", "Ramuan gelap", "Pedang berkarat", "Zirah hitam"]],
  "Zombie apocalypse": [["Zombie", "Penjarah", "Zombie raksasa"], ["Makanan kaleng", "Kotak P3K", "Linggis", "Rompi pelindung"]],
  "Modern survival": [["Preman", "Gerombolan bersenjata", "Binatang buas"], ["Ransum", "Kotak P3K", "Parang", "Rompi"]],
  "Science fiction": [["Pemulung liar", "Droid tempur", "Makhluk asing"], ["Ransum", "Medkit", "Pistol plasma", "Pelindung energi"]],
  "Mystery supernatural": [["Pengikut sekte", "Arwah penasaran", "Makhluk gaib"], ["Bekal", "Air suci", "Belati perak", "Jimat pelindung"]],
};
const skin = (u) => SKINS[u.theme] || SKINS["Medieval fantasy"];
export const itemNames = (u) => Object.fromEntries(Object.keys(ITEMS).map((key, i) => [key, skin(u)[1][i]]));
const mod = (n = 10) => Math.floor((n - 10) / 2);
const key = (location) => location.trim().toLowerCase();
export const activeEvent = (u) => (u.global_state?.world?.until > u.world_minutes ? u.global_state.world : null);
export const price = (item, u) => Math.round(ITEMS[item] * (EVENTS[activeEvent(u)?.title]?.[item] || 1));
const isOpen = (u) => { const h = Math.floor(u.world_minutes / 60) % 24; return h >= 6 && h < 22; };

// Musuh yang dihadapi pemain ini (yang sudah lolos tidak dihitung).
export const foeFor = (u, player) => {
  const enemy = u.global_state?.fights?.[key(player.location)];
  return enemy && !enemy.away?.includes(player.id) ? enemy : null;
};

export const gameView = (u, player) => ({
  enemy: foeFor(u, player),
  menu: menu(u, player.character || {}, foeFor(u, player)),
  weather: weather(u),
  event: activeEvent(u)?.title || null,
  names: itemNames(u),
  shop: isOpen(u) ? Object.fromEntries(Object.keys(ITEMS).map((i) => [i, price(i, u)])) : null,
});

// Satu aksi tempur. Musuh di satu lokasi dipakai bersama (kerja sama).
export function fight(enemy, c, move, d20 = randomInt(1, 21), foe = randomInt(1, 21), spell, d20b = randomInt(1, 21)) {
  if (hindered(c)) d20 = Math.min(d20, d20b);
  const inv = c.inventory || [];
  const e = { ...enemy };
  const r = { c: { ...c, stamina: c.stamina ?? 10 }, e, loot: 0, lose: 0 };
  let text, roll = null;
  const rolled = (ability, bonus, dc, ok) => ({ ability, d20, modifier: bonus, total: d20 + bonus, dc,
    outcome: ability === "str" && d20 === 20 ? "kritis" : ability === "str" && d20 === 1 ? "gagal_kritis" : ok ? "berhasil" : "gagal" });
  if (move === "serang" || move === "kuat") {
    if (move === "kuat") {
      if (r.c.stamina < 3) throw new Error("Stamina kurang.");
      r.c.stamina -= 3;
    }
    const total = d20 + mod(c.attrs?.str) + 2 + Math.floor(((c.level || 1) - 1) / 4);
    const hit = d20 === 20 || (d20 !== 1 && total >= e.def);
    const damage = hit ? (6 + (inv.includes("Senjata") ? 3 : 0)) * (move === "kuat" ? 2 : 1) * (d20 === 20 ? 2 : 1) : 0;
    e.hp -= damage;
    roll = rolled("str", total - d20, e.def, hit);
    text = `🎲 ${total} vs ${e.def}: ${hit ? `kena ${damage}` : "meleset"}.`;
  } else if (move === "sihir") {
    if (!(r.c.slots ?? maxSlots(c))) throw new Error("Slot habis. Istirahat dulu.");
    r.c.slots = (r.c.slots ?? maxSlots(c)) - 1;
    if (spell === "serang") {
      const bonus = mod(c.attrs?.int) + 2 + Math.floor(((c.level || 1) - 1) / 4);
      const hit = d20 === 20 || (d20 !== 1 && d20 + bonus >= e.def);
      e.hp -= hit ? (d20 === 20 ? 24 : 12) : 0;
      roll = { ability: "int", d20, modifier: bonus, total: d20 + bonus, dc: e.def, outcome: hit ? "berhasil" : "gagal" };
      text = `🎲 ${d20 + bonus} vs ${e.def}: ${magic(c.theme)[0]} ${hit ? "mengenai musuh" : "meleset"}.`;
    } else if (spell === "pulih") {
      c = { ...c, hp: Math.min(c.maxHp || 100, c.hp + 12 + (c.level || 1)) };
      r.c.hp = c.hp;
      text = `${magic(c.theme)[2]} memulihkanmu.`;
    } else text = `${magic(c.theme)[1]} melindungimu.`;
  } else if (move === "tahan") {
    r.c.stamina = Math.min(10, r.c.stamina + 3);
    text = "Kamu bertahan.";
  } else if (move === "kabur" || move === "nego") {
    const skilled = c.skillList?.includes(move === "kabur" ? "stealth" : "persuasion");
    const total = d20 + mod(c.attrs?.[move === "kabur" ? "dex" : "cha"]) + (skilled ? 2 : 0);
    const ok = total >= (move === "kabur" ? 12 : 15);
    text = `🎲 ${total}: ${move === "kabur" ? "kabur" : "negosiasi"} ${ok ? "berhasil" : "gagal"}.`;
    roll = rolled(move === "kabur" ? "dex" : "cha", total - d20, move === "kabur" ? 12 : 15, ok);
    if (ok) return { roll, ...r, e: move === "nego" ? null : e, escaped: true, text };
  } else if (move === "menyerah") {
    return { ...r, escaped: true, lose: Math.ceil((c.gold || 0) / 2), text: "Kamu menyerah dan kehilangan separuh uang." };
  } else throw new Error("Aksi tempur tidak dikenal.");
  r.roll = roll;
  if (e.hp <= 0) return { ...r, e: null, loot: Math.ceil(e.max / 2), text: `${text} ${e.name} kalah!` };
  if (d20 === 20) return { ...r, text: `${text} Musuh goyah dan tidak membalas.` };
  if (foe + e.atk >= 10 + mod(c.attrs?.dex) + (inv.includes("Armor") ? 3 : 0)) {
    const damage = move === "tahan" || spell === "lindung" ? Math.ceil(e.dmg / 2) : e.dmg;
    if (foe >= 15 && e.inflicts) r.c.conditions = [...new Set([...(c.conditions || []), e.inflicts])];
    r.c.hp = c.hp - damage;
    text += ` ${e.name} melukaimu ${damage}.`;
  }
  if (r.c.hp <= 0) return { ...r, c: { ...r.c, hp: 1, dying: { ok: 0, fail: 0 } }, escaped: true, text: `${text} Kamu sekarat!` };
  return { ...r, text };
}

// Jual beli & properti: mengubah uang/barang, tidak memakan giliran.
export function trade(c, u, location, move, item) {
  const next = { ...c, inventory: [...(c.inventory || [])], property: [...(c.property || [])] };
  const need = (ok, message) => { if (!ok) throw new Error(message); };
  if (move === "pakai") {
    const heal = { Roti: 8, Obat: 30 }[item];
    need(heal && next.inventory.includes(item), "Barang tidak bisa dipakai.");
    next.inventory.splice(next.inventory.indexOf(item), 1);
    next.hp = Math.min(next.maxHp || 100, next.hp + heal);
  } else if (move === "tagih") {
    let income = 0;
    next.property = next.property.map((p) => {
      const days = p.type === "Usaha" ? Math.floor((u.world_minutes - p.at) / 1440) : 0;
      income += days * 10;
      return days ? { ...p, at: p.at + days * 1440 } : p;
    });
    need(income, "Belum ada pemasukan (10 per hari dunia per usaha).");
    next.gold += income;
  } else if (move === "properti") {
    need(PROPERTY[item], "Properti tidak dikenal.");
    need(next.gold >= PROPERTY[item], "Uang tidak cukup.");
    need(!next.property.some((p) => p.type === item && key(p.location) === key(location)), "Kamu sudah punya di sini.");
    next.gold -= PROPERTY[item];
    next.property.push({ type: item, location, at: u.world_minutes });
  } else {
    need(ITEMS[item], "Barang tidak dikenal.");
    need(isOpen(u), "Pedagang tutup pada malam hari.");
    if (move === "beli") {
      need(next.gold >= price(item, u), "Uang tidak cukup.");
      need(next.inventory.length < capacity(next), "Tas penuh.");
      next.gold -= price(item, u);
      next.inventory.push(item);
    } else {
      need(move === "jual" && next.inventory.includes(item), "Kamu tidak punya barang itu.");
      next.inventory.splice(next.inventory.indexOf(item), 1);
      next.gold += Math.floor(price(item, u) / 2);
    }
  }
  return next;
}

export const newEnemy = (u) => {
  const i = randomInt(ENEMIES.length);
  const [, hp, def, atk, dmg] = ENEMIES[i];
  const name = skin(u)[0][i];
  return { name, inflicts: ["jatuh", "takut", "racun"][i], hp, max: hp, def, atk: atk + (activeEvent(u)?.title === "Invasi musuh" ? 2 : 0), dmg };
};

// Paling banyak satu pengecekan event per hari dunia.
export function tickWorld(state, minutes, chance = randomInt(100), pick = randomInt(Object.keys(EVENTS).length)) {
  const day = Math.floor(minutes / 1440);
  if ((state.day ?? 0) >= day) return null;
  const busy = state.world?.until > minutes;
  const title = !busy && chance < 40 ? Object.keys(EVENTS)[pick] : null;
  return { state: { ...state, day, world: title ? { title, until: minutes + 2880 } : state.world }, title };
}

// ===== B-G: pilihan karakter, kondisi, sihir/teknologi, barang, quest, cuaca =====
const WEATHER = ["Cerah", "Hujan", "Kabut", "Badai"];
export const weather = (u) => WEATHER[(Math.floor(u.world_minutes / 1440) * 7 + 0) % 4];
export const hindered = (c) => (c.conditions || []).length > 0;
export const maxSlots = (c) => 2 + Math.floor((c.level || 1) / 2);
export const capacity = (c) => 5 + Math.floor((c.attrs?.str ?? 10) / 2);
export const magic = (theme = "") => /fantasy/i.test(theme) ? ["Panah Api", "Perisai Arkana", "Mantra Pemulih"]
  : theme === "Science fiction" ? ["Tembakan Energi", "Perisai Gaya", "Nanobot"]
  : theme === "Mystery supernatural" ? ["Jampi Pengusir", "Lingkaran Pelindung", "Doa Pemulih"]
  : ["Molotov", "Barikade", "Pertolongan Pertama"];

export const CHOICES = {
  alignment: { min: 1, label: "Prinsip", list: ["Baik", "Netral", "Jahat", "Taat aturan", "Bebas"] },
  subclass: { min: 3, label: "Subclass", list: ["Pengintai", "Cendekiawan", "Diplomat"] },
  feat: { min: 4, label: "Feat", list: ["Tangguh", "Kuli Angkut", "Fokus Sihir"] },
  class2: { min: 5, label: "Multiclass", list: ["Petarung", "Penyusup", "Cendekia", "Perawat", "Negosiator"] },
};

export function choose(c, field, value) {
  const rule = CHOICES[field];
  if (!rule || !rule.list.includes(value) || (c.level || 1) < rule.min || c[field] || value === c.class) throw new Error("Pilihan belum tersedia.");
  const next = { ...c, [field]: value };
  if (value === "Tangguh") { next.maxHp = (c.maxHp || 100) + 15; next.hp = c.hp + 15; }
  return next;
}

export function craft(c) {
  const inventory = [...(c.inventory || [])];
  for (let n = 0; n < 2; n++) {
    const i = inventory.indexOf("Roti");
    if (i < 0) throw new Error("Butuh 2 bahan makanan.");
    inventory.splice(i, 1);
  }
  return { ...c, inventory: [...inventory, "Obat"] };
}

export function rest(c) {
  return { ...c, hp: Math.min(c.maxHp || 100, c.hp + 20), stamina: 10, slots: maxSlots(c) + (c.feat === "Fokus Sihir" ? 1 : 0), conditions: [], fatigue: 0 };
}

// Death save: 3 sukses bangun, 3 gagal pingsan (tidak mati permanen).
export function deathSave(c, d20 = randomInt(1, 21)) {
  if (!c.dying) throw new Error("Kamu tidak sekarat.");
  const ok = c.dying.ok + (d20 === 20 ? 3 : d20 >= 10 ? 1 : 0);
  const fail = c.dying.fail + (d20 === 1 ? 2 : d20 < 10 ? 1 : 0);
  const roll = { ability: "con", d20, modifier: 0, total: d20, dc: 10, outcome: d20 >= 10 ? "berhasil" : "gagal" };
  if (ok >= 3) return { c: { ...c, dying: null, hp: 5 }, roll, text: "Kamu sadar kembali." };
  if (fail >= 3) return { c: { ...c, dying: null, hp: 1, gold: c.gold, conditions: ["lelah"] }, roll, lose: Math.ceil((c.gold || 0) / 4), text: "Kamu pingsan, lalu bangun kelelahan dan kehilangan uang." };
  return { c: { ...c, dying: { ok, fail } }, roll, text: `Death save: ${ok} sukses, ${fail} gagal.` };
}

// Hadiah setelah musuh kalah: EXP, loot, dan kemajuan quest.
export function reward(c, enemy, chance = randomInt(100)) {
  const next = { ...c, xp: (c.xp || 0) + enemy.max, inventory: [...(c.inventory || [])] };
  let loot = 0, note = ` EXP +${enemy.max}.`;
  if (chance < 25 && next.inventory.length < capacity(next)) {
    const item = chance < 5 ? "Pusaka langka" : "Obat";
    next.inventory.push(item);
    note += ` Dapat ${item}.`;
  }
  if (next.quest) {
    next.quest = { ...next.quest, done: next.quest.done + 1 };
    if (next.quest.done >= next.quest.need) { loot = 50; next.xp += 60; next.quest = null; next.questsDone = (c.questsDone || 0) + 1; note += " Quest selesai! Uang +50, EXP +60."; }
  }
  return { c: next, loot, note };
}

export function menu(u, c, enemy) {
  if (c.dying) return [["🎲 Death save", "selamat"]];
  const [a, b, h] = magic(u.theme);
  const slots = c.slots ?? maxSlots(c);
  const list = [];
  if (slots) {
    if (enemy) list.push([`${a} (slot ${slots})`, "sihir", "serang"], [b, "sihir", "lindung"], [h, "sihir", "pulih"]);
  }
  if (!enemy) {
    list.push(["Istirahat", "istirahat"]);
    if ((c.inventory || []).filter((i) => i === "Roti").length >= 2) list.push(["Racik obat (2 bahan)", "racik"]);
    if (!c.quest) list.push(["Ambil quest: kalahkan 3 musuh", "quest"]);
  }
  for (const [field, rule] of Object.entries(CHOICES)) {
    if ((c.level || 1) >= rule.min && !c[field]) rule.list.filter((v) => v !== c.class).forEach((v) => list.push([`${rule.label}: ${v}`, "pilih", `${field}:${v}`]));
  }
  return list;
}
