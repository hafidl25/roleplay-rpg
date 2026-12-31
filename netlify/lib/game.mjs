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
  event: activeEvent(u)?.title || null,
  names: itemNames(u),
  shop: isOpen(u) ? Object.fromEntries(Object.keys(ITEMS).map((i) => [i, price(i, u)])) : null,
});

// Satu aksi tempur. Musuh di satu lokasi dipakai bersama (kerja sama).
export function fight(enemy, c, move, d20 = randomInt(1, 21), foe = randomInt(1, 21)) {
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
    const damage = move === "tahan" ? Math.ceil(e.dmg / 2) : e.dmg;
    r.c.hp = c.hp - damage;
    text += ` ${e.name} melukaimu ${damage}.`;
  }
  if (r.c.hp <= 0) return { ...r, c: { ...r.c, hp: 1 }, escaped: true, lose: Math.ceil((c.gold || 0) / 4), text: `${text} Kamu pingsan.` };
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
  return { name, hp, max: hp, def, atk: atk + (activeEvent(u)?.title === "Invasi musuh" ? 2 : 0), dmg };
};

// Paling banyak satu pengecekan event per hari dunia.
export function tickWorld(state, minutes, chance = randomInt(100), pick = randomInt(Object.keys(EVENTS).length)) {
  const day = Math.floor(minutes / 1440);
  if ((state.day ?? 0) >= day) return null;
  const busy = state.world?.until > minutes;
  const title = !busy && chance < 40 ? Object.keys(EVENTS)[pick] : null;
  return { state: { ...state, day, world: title ? { title, until: minutes + 2880 } : state.world }, title };
}
