// Chronicles prototype. Configure Supabase in the constants below.
const SUPABASE_URL = "https://yduitockhjrvuyjwwvtu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_mHqN9WriefiebPaoSLtsMQ_8UzTFIBe";
const sbReady = SUPABASE_URL.includes("supabase.co") && !SUPABASE_URL.includes("YOUR-") && !SUPABASE_ANON_KEY.includes("YOUR_");
let db=null, channel=null, universe=null, player=null, playerId=null, presence={}, busy=false;
const SESSION_KEY="chronicles.session";
const $=id=>document.getElementById(id);
const setText=(id,v)=>$(id).textContent=v??"";
function toast(msg){$("toast").textContent=msg;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),3200)}
function code(){return Math.random().toString(36).slice(2,7).toUpperCase()}
function uid(){return crypto.randomUUID()}
function loadSession(){try{return JSON.parse(localStorage.getItem(SESSION_KEY))}catch{return null}}
function saveSession(s){try{localStorage.setItem(SESSION_KEY,JSON.stringify(s))}catch{}}
function localFallback(theme,name){
 return {title:"Awal Perjalanan",location:"Desa Perbatasan",text:`Kau tiba di sebuah desa kecil di perbatasan. Asap terlihat dari balik bukit, sementara penduduk berbisik tentang ancaman yang mendekat. Ini adalah awal perjalanan ${name} di dunia ${theme}.`,choices:["Menyelidiki suara dari gerbang desa","Mencari penginapan dan informasi","Meninggalkan desa menuju hutan","Berbicara dengan penjaga desa"]};
}
async function init(){
 if(!sbReady){$("connection").textContent="Belum dikonfigurasi";return}
 db=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
 $("connection").textContent="Siap terhubung";
 const saved=loadSession();
 if(saved){$("resumeBtn").textContent="Lanjutkan sebagai "+saved.name+" ("+saved.room+")";$("resumeBtn").classList.remove("hidden")}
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
 const {data:u,error}=await db.from("universes").select("*").eq("id",uidUniverse).single();
 const {data:p,error:e2}=await db.from("players").select("*").eq("id",pid).single();
 if(error||e2)return toast("Gagal memuat karakter: "+(error||e2).message);
 playerId=pid;universe=u;player=p;
 saveSession({universeId:u.id,playerId:pid,room,name:p.name});
 $("setup").classList.add("hidden");$("game").classList.remove("hidden");
 setText("worldTitle",u.name);setText("themeLabel",u.theme.toUpperCase());setText("roomLabel","KODE ROOM: "+room);setText("myName",p.name);
 renderPlayer();renderScene();renderClock();await refreshPlayers();
 channel=db.channel("universe-"+u.id,{config:{presence:{key:pid}}});
 channel.on("presence",{event:"sync"},async()=>{presence=channel.presenceState();renderPresence();await refreshPlayers()})
 .on("broadcast",{event:"world_update"},async()=>{await refreshUniverse();await refreshPlayers()})
 .subscribe(async status=>{if(status==="SUBSCRIBED"){await channel.track({name:p.name,player_id:pid,location:p.location,online:true});$("connection").textContent="Terhubung realtime";await markOnline(true)}});
 const story=p.story||{};
 if(story.turn===undefined&&!(story.history||[]).length)await runTurn({start:true});
}
async function resume(){const s=loadSession();if(s&&db)await enter(s.universeId,s.playerId,s.room)}
function renderPlayer(){const c=player.character||{};setText("myName",player.name);setText("hp",c.hp??100);setText("gold",c.gold??0);setText("myLocation",player.location||"—")}
function renderScene(){const s=(player.story||{}).scene||localFallback(universe.theme,player.name);setText("location",player.location);setText("chapter","Bab "+((player.story||{}).chapter||1));setText("sceneTitle",s.title);setText("storyText",s.text);const box=$("choices");box.innerHTML="";(s.choices||[]).forEach((choice,i)=>{const b=document.createElement("button");b.className="choice";b.innerHTML=`<b>${String.fromCharCode(65+i)}</b><span></span>`;b.querySelector("span").textContent=choice;b.disabled=busy;b.onclick=()=>act(choice);box.appendChild(b)});setText("turnStatus","Pilihanmu hanya memengaruhi karakter dan ceritamu. Universe tetap sama.")}
function setBusy(value){busy=value;$("customBtn").disabled=value;document.querySelectorAll(".choice").forEach(b=>b.disabled=value)}
async function runTurn(input){
 if(!player||!universe||busy)return false;
 setBusy(true);$("turnStatus").textContent="Cerita sedang diproses...";
 let failure=null;
 try{
  const r=await fetch("/.netlify/functions/story",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({playerId,...input})});
  const data=await r.json().catch(()=>({}));
  if(!r.ok||!data.player)throw new Error(data.error||"Server cerita tidak merespons ("+r.status+").");
  player=data.player;universe.world_minutes=data.worldMinutes;
  renderPlayer();renderClock();
 }catch(e){failure=e.message}
 setBusy(false);renderScene();
 if(failure){$("turnStatus").textContent="Gagal: "+failure+" Ceritamu tidak berubah, silakan coba lagi.";return false}
 await channel.send({type:"broadcast",event:"world_update",payload:{type:"player_action",player_id:playerId,location:player.location}});
 await refreshPlayers();
 return true;
}
async function act(action){return runTurn({action})}
function renderClock(){const mins=universe?.world_minutes??480;const h=Math.floor(mins/60)%24,m=mins%60;setText("worldClock",String(h).padStart(2,"0")+":"+String(m).padStart(2,"0"))}
async function refreshUniverse(){const {data}=await db.from("universes").select("*").eq("id",universe.id).single();if(data){universe=data;renderClock()}}
async function refreshPlayers(){const {data}=await db.from("players").select("id,name,location,online").eq("universe_id",universe.id);const box=$("players");box.innerHTML="";(data||[]).forEach(p=>{const el=document.createElement("div");el.className="playerrow";el.innerHTML=`<b></b><small></small>`;el.querySelector("b").textContent=p.name+(p.id===playerId?" (kamu)":"");el.querySelector("small").textContent=(p.location||"Lokasi tidak diketahui")+" · "+(presence[p.id]?"online":"offline");box.appendChild(el)})}
function renderPresence(){const online=Object.values(presence).flat().length;setText("worldState",online?"Berjalan":"Dijeda")}
async function markOnline(value){await db.from("players").update({online:value}).eq("id",playerId)}
async function leave(){if(channel){await channel.untrack();await db.from("players").update({online:false}).eq("id",playerId);await db.removeChannel(channel)}location.reload()}
$("createBtn").onclick=createUniverse;$("joinBtn").onclick=joinUniverse;$("leaveBtn").onclick=leave;$("resumeBtn").onclick=resume;
$("customBtn").onclick=async()=>{const v=$("customAction").value.trim();if(v&&!busy&&await act(v))$("customAction").value=""};
$("customAction").onkeydown=e=>{if(e.key==="Enter")$("customBtn").onclick()};
init();
