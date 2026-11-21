// Chronicles prototype. Configure Supabase in the constants below.
const SUPABASE_URL = "https://yduitockhjrvuyjwwvtu.supabase.co/rest/v1/";
const SUPABASE_ANON_KEY = "sb_publishable_mHqN9WriefiebPaoSLtsMQ_8UzTFIBe";
const sbReady = SUPABASE_URL.includes("supabase.co") && !SUPABASE_URL.includes("YOUR-") && !SUPABASE_ANON_KEY.includes("YOUR_");
let db=null, channel=null, universe=null, player=null, playerId=null, presence={}, refreshTimer=null;
const $=id=>document.getElementById(id);
const setText=(id,v)=>$(id).textContent=v??"";
function toast(msg){$("toast").textContent=msg;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),3200)}
function code(){return Math.random().toString(36).slice(2,7).toUpperCase()}
function uid(){return crypto.randomUUID()}
function getThemePrompt(theme){return `Genre universe: ${theme}. Buat cerita fantasi interaktif yang konsisten.`}
function localFallback(theme,name){
 return {title:"Awal Perjalanan",location:"Desa Perbatasan",text:`Kau tiba di sebuah desa kecil di perbatasan. Asap terlihat dari balik bukit, sementara penduduk berbisik tentang ancaman yang mendekat. Ini adalah awal perjalanan ${name} di dunia ${theme}.`,choices:["Menyelidiki suara dari gerbang desa","Mencari penginapan dan informasi","Meninggalkan desa menuju hutan","Berbicara dengan penjaga desa"]};
}
async function init(){
 if(!sbReady){$("connection").textContent="Belum dikonfigurasi";return}
 db=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
 $("connection").textContent="Siap terhubung";
}
async function createUniverse(){
 if(!db)return toast("Isi konfigurasi Supabase dulu. Lihat README.");
 const name=$("playerName").value.trim(), title=$("universeName").value.trim(), theme=$("theme").value;
 if(!name||!title)return toast("Isi nama pemain dan universe.");
 const room=code(), id=uid(), pid=uid(), now=new Date().toISOString();
 const scene=localFallback(theme,name);
 const {error}=await db.from("universes").insert({id,code:room,name:title,theme,world_minutes:480,world_active_since:null,created_at:now,global_state:{events:[]}});
 if(error)return toast(error.message);
 const {error:e2}=await db.from("players").insert({id:pid,universe_id:id,name,location:scene.location,online:true,character:{hp:100,gold:10,inventory:["Roti"],skills:{}} ,story:{chapter:1,scene,history:[]}});
 if(e2)return toast(e2.message);
 await enter(id,pid,room);
}
async function joinUniverse(){
 if(!db)return toast("Isi konfigurasi Supabase dulu. Lihat README.");
 const name=$("playerName").value.trim(), room=$("roomCode").value.trim().toUpperCase();
 if(!name||!room)return toast("Isi nama pemain dan kode room.");
 const {data:u,error}=await db.from("universes").select("*").eq("code",room).single();
 if(error||!u)return toast("Room tidak ditemukan.");
 const pid=uid(), scene=localFallback(u.theme,name);
 const {error:e}=await db.from("players").insert({id:pid,universe_id:u.id,name,location:scene.location,online:true,character:{hp:100,gold:10,inventory:["Roti"],skills:{}},story:{chapter:1,scene,history:[]}});
 if(e)return toast(e.message);
 await enter(u.id,pid,room);
}
async function enter(uidUniverse,pid,room){
 playerId=pid;
 const {data:u}=await db.from("universes").select("*").eq("id",uidUniverse).single();
 const {data:p}=await db.from("players").select("*").eq("id",pid).single();
 universe=u;player=p;
 $("setup").classList.add("hidden");$("game").classList.remove("hidden");
 setText("worldTitle",u.name);setText("themeLabel",u.theme.toUpperCase());setText("roomLabel","KODE ROOM: "+room);setText("myName",p.name);
 renderPlayer();renderScene();await refreshPlayers();
 channel=db.channel("universe-"+u.id,{config:{presence:{key:pid}}});
 channel.on("presence",{event:"sync"},()=>{presence=channel.presenceState();renderPresence();updateClockState()})
 .on("broadcast",{event:"world_update"},async()=>{await refreshUniverse();await refreshPlayers()})
 .subscribe(async status=>{if(status==="SUBSCRIBED"){await channel.track({name:p.name,player_id:pid,location:p.location,online:true});$("connection").textContent="Terhubung realtime";await markOnline(true)}});
 await refreshUniverse();
}
function renderPlayer(){const c=player.character||{};setText("myName",player.name);setText("hp",c.hp??100);setText("gold",c.gold??0);setText("myLocation",player.location||"—")}
function renderScene(){const s=(player.story||{}).scene||localFallback(universe.theme,player.name);setText("location",player.location);setText("chapter","Bab "+((player.story||{}).chapter||1));setText("sceneTitle",s.title);setText("storyText",s.text);const box=$("choices");box.innerHTML="";(s.choices||[]).forEach((choice,i)=>{const b=document.createElement("button");b.className="choice";b.innerHTML=`<b>${String.fromCharCode(65+i)}</b><span></span>`;b.querySelector("span").textContent=choice;b.onclick=()=>act(choice);box.appendChild(b)});setText("turnStatus","Pilihanmu hanya memengaruhi karakter dan ceritamu. Universe tetap sama.")}
async function act(action){
 if(!player||!universe)return;
 $("turnStatus").textContent="Cerita sedang diproses...";
 const payload={theme:universe.theme,universe:universe.name,player:{name:player.name,location:player.location,character:player.character,story:player.story},action,world_minutes:universe.world_minutes};
 let result;
 try{const r=await fetch("/.netlify/functions/story",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});if(!r.ok)throw new Error("AI belum tersedia");result=await r.json()}catch(e){result=fallbackTurn(payload)}
 const nextStory={...(player.story||{}),chapter:result.chapter||((player.story||{}).chapter||1),scene:{title:result.title,location:result.location||player.location,text:result.text,choices:result.choices||[]},history:[...((player.story||{}).history||[]),{action,result}]};
 const nextLocation=result.location||player.location;
 const {error}=await db.from("players").update({story:nextStory,location:nextLocation,character:result.character||player.character,online:true}).eq("id",playerId);
 if(error)return toast(error.message);
 player.story=nextStory;player.location=nextLocation;if(result.character)player.character=result.character;
 renderPlayer();renderScene();await channel.send({type:"broadcast",event:"world_update",payload:{type:"player_action",player_id:playerId,location:player.location}});
 await tickWorld(5);
}
function fallbackTurn(p){const options=["Mencari informasi dari penduduk sekitar","Melanjutkan perjalanan","Beristirahat dan memulihkan tenaga","Memeriksa area di sekitar"];return {title:"Konsekuensi Pilihan",location:p.player.location,text:`${p.player.name} memilih: ${p.action}. Keputusan itu membawa perubahan kecil dalam perjalananmu. Kamu mengamati keadaan sekitar dan menyadari bahwa setiap langkah di dunia ${p.theme} memiliki konsekuensi.`,choices:options,character:p.player.character,chapter:p.player.story.chapter||1}}
async function tickWorld(minutes){
 const now=new Date().toISOString();
 await db.from("universes").update({world_minutes:(universe.world_minutes||0)+minutes,world_active_since:now}).eq("id",universe.id);
 universe.world_minutes=(universe.world_minutes||0)+minutes;renderClock();
}
function renderClock(){const mins=universe?.world_minutes??480;const h=Math.floor(mins/60)%24,m=mins%60;setText("worldClock",String(h).padStart(2,"0")+":"+String(m).padStart(2,"0"))}
async function refreshUniverse(){const {data}=await db.from("universes").select("*").eq("id",universe.id).single();if(data){universe=data;renderClock()}}
async function refreshPlayers(){const {data}=await db.from("players").select("id,name,location,online").eq("universe_id",universe.id);const box=$("players");box.innerHTML="";(data||[]).forEach(p=>{const el=document.createElement("div");el.className="playerrow";el.innerHTML=`<b></b><small></small>`;el.querySelector("b").textContent=p.name+(p.id===playerId?" (kamu)":"");el.querySelector("small").textContent=(p.location||"Lokasi tidak diketahui")+" · "+(p.online?"terdaftar online":"offline");box.appendChild(el)})}
function renderPresence(){const online=Object.values(presence).flat().length;setText("worldState",online?"Berjalan":"Dijeda")}
function updateClockState(){const online=Object.values(presence).flat().length;setText("worldState",online?"Berjalan":"Dijeda")}
async function markOnline(value){await db.from("players").update({online:value}).eq("id",playerId)}
async function leave(){if(channel){await channel.untrack();await db.from("players").update({online:false}).eq("id",playerId);await db.removeChannel(channel)}location.reload()}
$("createBtn").onclick=createUniverse;$("joinBtn").onclick=joinUniverse;$("leaveBtn").onclick=leave;
$("customBtn").onclick=()=>{const v=$("customAction").value.trim();if(v){$("customAction").value="";act(v)}};
window.addEventListener("beforeunload",()=>{if(db&&playerId)db.from("players").update({online:false}).eq("id",playerId)});
init();
