// Chronicles prototype. Configure Supabase in the constants below.
const SUPABASE_URL = "https://yduitockhjrvuyjwwvtu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_mHqN9WriefiebPaoSLtsMQ_8UzTFIBe";
const sbReady = SUPABASE_URL.includes("supabase.co") && !SUPABASE_URL.includes("YOUR-") && !SUPABASE_ANON_KEY.includes("YOUR_");
let db=null, channel=null, universe=null, player=null, playerId=null, secret=null, presence={}, players=[], journal=[], busy=false;
const SESSION_KEY="chronicles.session";
const $=id=>document.getElementById(id);
const setText=(id,v)=>$(id).textContent=v??"";
function toast(msg){$("toast").textContent=msg;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),3200)}
function loadSession(){try{return JSON.parse(localStorage.getItem(SESSION_KEY))}catch{return null}}
function saveSession(s){try{localStorage.setItem(SESSION_KEY,JSON.stringify(s))}catch{}}
async function api(body){
 const r=await fetch("/.netlify/functions/story",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await r.json().catch(()=>({}));
 if(!r.ok||!data.player)throw new Error(data.error||"Server tidak merespons ("+r.status+").");
 return data;
}
function apply(data){
 player=data.player;universe=data.universe;players=data.players;journal=data.journal;
 renderPlayer();renderClock();renderPlayers();renderJournal();
}
async function init(){
 if(!sbReady){$("connection").textContent="Belum dikonfigurasi";return}
 db=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
 $("connection").textContent="Siap terhubung";
 const saved=loadSession();
 if(saved){$("resumeBtn").textContent="Lanjutkan sebagai "+saved.name+" ("+saved.room+")";$("resumeBtn").classList.remove("hidden")}
}
async function createOrJoin(body){
 if(busy||!db)return;
 setBusy(true);
 try{const data=await api(body);setBusy(false);await enter(data,data.secret)}
 catch(e){setBusy(false);toast(e.message)}
}
function createUniverse(){
 const name=$("playerName").value.trim(), universeName=$("universeName").value.trim();
 if(!name||!universeName)return toast("Isi nama pemain dan universe.");
 return createOrJoin({op:"create",name,universeName,theme:$("theme").value});
}
function joinUniverse(){
 const name=$("playerName").value.trim(), room=$("roomCode").value.trim().toUpperCase();
 if(!name||!room)return toast("Isi nama pemain dan kode room.");
 return createOrJoin({op:"join",name,room});
}
async function enter(data,key){
 playerId=data.player.id;secret=key;apply(data);
 const p=player,u=universe;
 saveSession({playerId,secret,room:u.code,name:p.name});
 $("setup").classList.add("hidden");$("game").classList.remove("hidden");
 setText("worldTitle",u.name);setText("themeLabel",u.theme.toUpperCase());setText("roomLabel","KODE ROOM: "+u.code);
 renderScene();
 channel=db.channel("universe-"+u.id,{config:{presence:{key:playerId}}});
 channel.on("presence",{event:"sync"},()=>{presence=channel.presenceState();renderPresence();refresh()})
 .on("broadcast",{event:"world_update"},()=>refresh())
 .subscribe(async status=>{if(status==="SUBSCRIBED"){await channel.track({player_id:playerId});$("connection").textContent="Terhubung realtime"}});
 const story=p.story||{};
 if(story.turn===undefined&&!(story.history||[]).length)await runTurn({start:true});
}
async function refresh(){
 if(busy||!playerId)return;
 try{const data=await api({op:"state",playerId,secret});if(!busy){apply(data);renderScene()}}catch(e){console.warn(e)}
}
async function resume(){
 const s=loadSession();if(!s||!db||busy)return;
 setBusy(true);
 try{const data=await api({op:"state",playerId:s.playerId,secret:s.secret});setBusy(false);await enter(data,data.secret||s.secret)}
 catch(e){setBusy(false);toast(e.message)}
}
function renderPlayer(){const c=player.character||{};setText("myName",player.name);setText("hp",c.hp??100);setText("gold",c.gold??0);setText("myLocation",player.location||"—")}
function renderScene(){const s=(player.story||{}).scene||{};setText("location",player.location);setText("chapter","Bab "+((player.story||{}).chapter||1));setText("sceneTitle",s.title);setText("storyText",s.text);const box=$("choices");box.innerHTML="";(s.choices||[]).forEach((choice,i)=>{const b=document.createElement("button");b.className="choice";b.innerHTML=`<b>${String.fromCharCode(65+i)}</b><span></span>`;b.querySelector("span").textContent=choice;b.disabled=busy;b.onclick=()=>act(choice);box.appendChild(b)});setText("turnStatus","Pilihanmu hanya memengaruhi karakter dan ceritamu. Universe tetap sama.")}
function setBusy(value){busy=value;["customBtn","createBtn","joinBtn","resumeBtn"].forEach(id=>$(id).disabled=value);document.querySelectorAll(".choice").forEach(b=>b.disabled=value)}
async function runTurn(input){
 if(!player||!universe||busy)return false;
 setBusy(true);$("turnStatus").textContent="Cerita sedang diproses...";
 let failure=null;
 try{apply(await api({playerId,secret,...input}))}catch(e){failure=e.message}
 setBusy(false);renderScene();
 if(failure){$("turnStatus").textContent="Gagal: "+failure+" Ceritamu tidak berubah, silakan coba lagi.";return false}
 await channel.send({type:"broadcast",event:"world_update",payload:{}});
 return true;
}
async function act(action){return runTurn({action})}
function stamp(mins){const h=Math.floor(mins/60)%24,m=mins%60;return {day:Math.floor(mins/1440)+1,time:String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")}}
function renderClock(){const t=stamp(universe?.world_minutes??480);setText("worldClock",t.time);document.querySelector(".worldclock small").textContent="HARI "+t.day}
function row(box,cls,title,sub){const el=document.createElement("div");el.className=cls;el.innerHTML="<b></b><small></small>";el.querySelector("b").textContent=title;el.querySelector("small").textContent=sub;box.appendChild(el)}
function renderPlayers(){const box=$("players");box.innerHTML="";players.forEach(p=>row(box,"playerrow",p.name+(p.id===playerId?" (kamu)":""),p.location+" · "+(presence[p.id]?"online":"offline")))}
function renderJournal(){
 const box=$("worldEvents");box.innerHTML="";
 const label={kamu:"Perbuatanmu",saksi:"Kamu saksikan",rumor:"Rumor (belum tentu benar)"};
 journal.slice(0,10).forEach(e=>{const t=stamp(e.minutes);row(box,"eventrow",e.text,label[e.source]+" · Hari "+t.day+" "+t.time+" · "+e.location)});
 if(!journal.length)box.innerHTML='<p class="hint">Belum ada kabar.</p>';
}
function renderPresence(){setText("worldState",Object.keys(presence).length?"Berjalan":"Dijeda")}
async function leave(){if(channel){await channel.untrack();await db.removeChannel(channel)}location.reload()}
$("createBtn").onclick=createUniverse;$("joinBtn").onclick=joinUniverse;$("leaveBtn").onclick=leave;$("resumeBtn").onclick=resume;
$("customBtn").onclick=async()=>{const v=$("customAction").value.trim();if(v&&!busy&&await act(v))$("customAction").value=""};
$("customAction").onkeydown=e=>{if(e.key==="Enter")$("customBtn").onclick()};
init();
