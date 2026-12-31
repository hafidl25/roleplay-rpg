// Chronicles prototype. Configure Supabase in the constants below.
const SUPABASE_URL = "https://yduitockhjrvuyjwwvtu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_mHqN9WriefiebPaoSLtsMQ_8UzTFIBe";
const sbReady = SUPABASE_URL.includes("supabase.co") && !SUPABASE_URL.includes("YOUR-") && !SUPABASE_ANON_KEY.includes("YOUR_");
let db=null, channel=null, universe=null, player=null, playerId=null, secret=null, players=[], journal=[], turns={status:{}}, log=[], inbox=[], people=[], game={}, chat=[], failure="", seq=0, busy=false;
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
 player=data.player;universe=data.universe;players=data.players;journal=data.journal;turns=data.turns;log=data.log;inbox=data.interactions||[];people=data.people||[];game=data.game||{};
 renderPlayer();renderClock();renderPlayers();renderJournal();renderLog();renderInbox();renderGame();renderPresence();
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
 return createOrJoin({op:"create",name,universeName,theme:$("theme").value,className:$("className").value});
}
function joinUniverse(){
 const name=$("playerName").value.trim(), room=$("roomCode").value.trim().toUpperCase();
 if(!name||!room)return toast("Isi nama pemain dan kode room.");
 return createOrJoin({op:"join",name,room,className:$("className").value});
}
async function enter(data,key){
 playerId=data.player.id;secret=key;apply(data);
 const p=player,u=universe;
 saveSession({playerId,secret,room:u.code,name:p.name});
 $("setup").classList.add("hidden");$("game").classList.remove("hidden");
 setText("worldTitle",u.name);setText("themeLabel",u.theme.toUpperCase());setText("roomLabel","KODE ROOM: "+u.code);
 renderScene();
 channel=db.channel("universe-"+u.id);
 channel.on("broadcast",{event:"chat"},({payload})=>addChat(payload)).on("broadcast",{event:"world_update"},()=>refresh())
 .subscribe(status=>{if(status==="SUBSCRIBED")$("connection").textContent="Terhubung realtime"});
 setInterval(()=>{if(document.visibilityState==="visible")refresh()},10000);
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refresh()});
 window.addEventListener("pagehide",bye);
 const story=p.story||{};
 if(story.turn===undefined&&!(story.history||[]).length)await runTurn({start:true});
}
async function refresh(){
 if(busy||!playerId)return;
 const mine=++seq;
 try{const data=await api({op:"state",playerId,secret});if(mine===seq&&!busy){apply(data);renderScene()}}catch(e){console.warn(e)}
}
function bye(){fetch("/.netlify/functions/story",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},body:JSON.stringify({op:"bye",playerId,secret})}).catch(()=>{})}
async function resume(){
 const s=loadSession();if(!s||!db||busy)return;
 setBusy(true);
 try{const data=await api({op:"state",playerId:s.playerId,secret:s.secret});setBusy(false);await enter(data,data.secret||s.secret)}
 catch(e){setBusy(false);toast(e.message)}
}
function renderPlayer(){const c=player.character||{};setText("myName",player.name);setText("hp",(c.hp??100)+"/"+(c.maxHp??100));
 const box=$("sheet");box.innerHTML="";
 const add=(a,b)=>{const el=document.createElement("div");el.className="stat";el.innerHTML="<span></span><b></b>";el.querySelector("span").textContent=a;el.querySelector("b").textContent=b;box.appendChild(el)};
 add("Tas",(c.inventory||[]).map(i=>game.names?.[i]||i).join(", ")||"Kosong");add("Uang",c.gold??0);
 add("Kelas",c.class||"Belum dipilih");add("Level",(c.level||1)+" · EXP "+(c.xp||0)+"/"+50*((c.level||1)+1)*(c.level||1));
 Object.entries(c.attrs||{}).forEach(([k,v])=>{const m=Math.floor((v-10)/2);add(k.toUpperCase(),v+" ("+(m<0?"":"+")+m+")")});
 const names={penguasa:"Penguasa",pemberontak:"Pemberontak",pedagang:"Serikat Dagang",rahasia:"Org. Rahasia",bayaran:"Tentara Bayaran"};
 Object.entries(c.rep||{}).filter(([,v])=>v).forEach(([k,v])=>add("Reputasi "+names[k],(v>0?"+":"")+v));
 people.slice(0,8).forEach(n=>add(n.nama+" ("+n.pekerjaan+", "+n.lokasi+")",n.sikap>2?"Suka":n.sikap<-2?"Benci":"Netral"));
 $("classPick").classList.toggle("hidden",!!c.class);setText("gold",c.gold??0);setText("myLocation",player.location||"—")}
function renderRoll(r){
 const el=$("rollResult");el.classList.toggle("hidden",!r);if(!r)return;
 const names={kritis:"Sukses kritis!",berhasil:"Berhasil",sebagian:"Berhasil sebagian",gagal:"Gagal",gagal_kritis:"Gagal kritis!",mustahil:"Mustahil"};
 if(r.outcome==="mustahil"){el.textContent="⛔ Mustahil: "+(r.reason||"");return}
 el.textContent="🎲 "+r.d20+(r.modifier<0?" − ":" + ")+Math.abs(r.modifier)+" = "+r.total+" vs DC "+r.dc+" ("+r.ability.toUpperCase()+") → "+names[r.outcome]+(r.hp?" · HP "+(r.hp>0?"+":"")+r.hp:"")+" · EXP +"+r.xp+(r.levelUp?" · NAIK LEVEL!":"");
}
function renderScene(){const s=(player.story||{}).scene||{};renderRoll(s.roll);setText("location",player.location);setText("chapter","Bab "+((player.story||{}).chapter||1));setText("sceneTitle",s.title);setText("storyText",s.text);const box=$("choices"),key=JSON.stringify(s.choices||[]);if(box.dataset.key!==key){box.dataset.key=key;box.innerHTML="";(s.choices||[]).forEach((choice,i)=>{const b=document.createElement("button");b.className="choice";b.innerHTML=`<b>${String.fromCharCode(65+i)}</b><span></span>`;b.querySelector("span").textContent=choice;b.onclick=()=>act(choice);box.appendChild(b)})}lock();renderStatus()}
function lock(){
 ["createBtn","joinBtn","resumeBtn","classBtn"].forEach(id=>$(id).disabled=busy);
 const off=busy||!!turns.blocked;$("customBtn").disabled=off;document.querySelectorAll(".choice").forEach(b=>b.disabled=off);
}
function renderStatus(){
 if(busy)return setText("turnStatus","Cerita sedang diproses...");
 if(turns.blocked){const wait=players.filter(p=>turns.status[p.id]==="menunggu"&&p.location.trim().toLowerCase()===player.location.trim().toLowerCase()).map(p=>p.name);
  return setText("turnStatus","✅ Selesai. Menunggu "+(wait.join(", ")||"pemain lain")+(turns.secondsLeft!=null?" (maks. "+turns.secondsLeft+" dtk)":""))}
 setText("turnStatus",failure||"Ronde "+(turns.round||1)+" · Giliranmu");
}
function setBusy(value){busy=value;lock()}
// Angka sudah ditentukan server; ketukan hanya membukanya.
function showDice(number,detail){
 if(!$("diceStyle")){const st=document.createElement("style");st.id="diceStyle";st.textContent="#dice{position:fixed;inset:0;z-index:50;background:rgba(10,8,20,.92);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:24px;text-align:center}#die{width:150px;height:150px;padding:0;border:0;font-size:44px;font-weight:800;color:#1a1230;background:linear-gradient(145deg,#ffe29a,#d99a2b);clip-path:polygon(50% 0,93% 25%,93% 75%,50% 100%,7% 75%,7% 25%);cursor:pointer}#die.spin{animation:roll .5s linear infinite}@keyframes roll{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){#die.spin{animation:none}}";document.head.appendChild(st)}
 $("dice")?.remove();
 const box=document.createElement("div");box.id="dice";box.innerHTML='<p>Ketuk dadu untuk melempar</p><button id="die" aria-label="Lempar dadu">D20</button><p id="diceResult" aria-live="polite"></p>';
 document.body.appendChild(box);
 const die=$("die");let done=false;
 die.onclick=()=>{
  if(done)return box.remove();
  if(die.classList.contains("spin"))return;
  die.classList.add("spin");
  const timer=setInterval(()=>die.textContent=1+Math.floor(Math.random()*20),80);
  setTimeout(()=>{clearInterval(timer);die.classList.remove("spin");die.textContent=number;done=true;
   box.querySelector("p").textContent="Ketuk dadu untuk lanjut";$("diceResult").textContent=detail},1500);
 };
}
async function runTurn(input){
 if(!player||!universe||busy)return false;
 failure="";seq++;setBusy(true);renderStatus();
 let failed=false;
 try{apply(await api({playerId,secret,...input}))}catch(e){failed=true;failure="Gagal: "+e.message}
 setBusy(false);renderScene();
 if(failed){refresh();return false}
 const r=player.story?.scene?.roll;
 if(input.action&&r?.d20)showDice(r.d20,$("rollResult").textContent);
 await channel.send({type:"broadcast",event:"world_update",payload:{}});
 return true;
}
async function act(action){return runTurn({action})}
function stamp(mins){const h=Math.floor(mins/60)%24,m=mins%60;return {day:Math.floor(mins/1440)+1,time:String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")}}
function renderClock(){const t=stamp(universe?.world_minutes??480);setText("worldClock",t.time);document.querySelector(".worldclock small").textContent="HARI "+t.day}
function row(box,cls,title,sub){const el=document.createElement("div");el.className=cls;el.innerHTML="<b></b><small></small>";el.querySelector("b").textContent=title;el.querySelector("small").textContent=sub;box.appendChild(el)}
function renderPlayers(){const box=$("players");box.innerHTML="";players.forEach(p=>row(box,"playerrow",p.name+(p.id===playerId?" (kamu)":""),p.location+" · "+({selesai:"✅ Selesai",menunggu:"⏳ Menunggu Giliran",tidak_aktif:"💤 Tidak aktif"}[turns.status[p.id]]||"⚫ Offline")))}
function renderGame(){
 let box=$("gameBox");
 if(!box){box=document.createElement("div");box.id="gameBox";box.innerHTML='<p></p><div class="choices"></div><div id="chatLog" class="events"></div><input id="chatInput" maxlength="200" placeholder="Chat semua pemain (Enter)">';$("choices").after(box);
  $("chatInput").onkeydown=e=>{const t=e.target.value.trim();if(e.key!=="Enter"||!t||!channel)return;const m={name:player.name,text:t};channel.send({type:"broadcast",event:"chat",payload:m});addChat(m);e.target.value=""}}
 const c=player.character||{},n=i=>game.names?.[i]||i,e=game.enemy,list=box.querySelector(".choices");
 box.querySelector("p").textContent=(game.event?"🌍 "+game.event+" · ":"")+"Stamina "+(c.stamina??10)+(e?" · ⚔️ "+e.name+" HP "+e.hp+"/"+e.max:"")+((c.property||[]).length?" · 🏠 "+c.property.map(p=>p.type+" di "+p.location).join(", "):"");
 list.innerHTML="";
 const add=(label,move,item)=>{const b=document.createElement("button");b.className="choice";b.textContent=label;b.disabled=busy;b.onclick=()=>gameAct(move,item);list.appendChild(b)};
 if(e)[["Serang","serang"],["Serangan kuat (3 stamina)","kuat"],["Bertahan","tahan"],["Kabur","kabur"],["Negosiasi","nego"],["Menyerah","menyerah"]].forEach(([l,m])=>add(l,m));
 else{add("Cari musuh","cari");add("Bekerja","kerja");Object.entries(game.shop||{}).forEach(([i,h])=>add("Beli "+n(i)+" ("+h+")","beli",i));add("Beli Rumah (100)","properti","Rumah");add("Beli Usaha (150)","properti","Usaha");if((c.property||[]).some(p=>p.type==="Usaha"))add("Tagih pemasukan","tagih")}
 [...new Set(c.inventory||[])].forEach(i=>{if(i==="Roti"||i==="Obat")add("Pakai "+n(i),"pakai",i);if(!e&&game.shop?.[i])add("Jual "+n(i),"jual",i)});
}
function addChat(m){chat=[...chat,m].slice(-6);const box=$("chatLog");if(!box)return;box.innerHTML="";chat.forEach(x=>row(box,"eventrow",x.name,x.text))}
async function gameAct(move,item){
 if(busy)return;failure="";seq++;setBusy(true);
 try{const data=await api({op:"game",playerId,secret,move,item});setBusy(false);apply(data);if(data.message)failure=data.message;const hit=data.message?.match(/🎲 (\d+)/);if(hit)showDice(hit[1],data.message);channel.send({type:"broadcast",event:"world_update",payload:{}})}
 catch(e){setBusy(false);failure="Gagal: "+e.message}
 renderGame();renderScene();
}
function renderInbox(){
 const box=$("interactions");box.innerHTML="";
 inbox.slice(0,3).forEach(i=>{const e=i.effects||{};const got=[e.damage&&"HP −"+e.damage,e.gold&&"+"+e.gold+" uang",e.item&&"+"+e.item].filter(Boolean).join(" · ");
  row(box,"eventrow","👁 "+i.title+" (ronde "+i.round+" · "+i.location+")",i.body+(got?" ["+got+"]":""))});
}
function renderLog(){const box=$("turnLog");box.innerHTML="";log.forEach(l=>{const r=l.roll,dice=r&&r.d20?" · 🎲 "+r.total+" vs DC "+r.dc:"";row(box,"eventrow",l.player_name+": "+l.action,"Ronde "+l.round+" · "+l.location+dice+(r?" · "+r.outcome.replace("_"," "):"")+(l.title?" — "+l.title:""))});if(!log.length)box.innerHTML='<p class="hint">Belum ada aksi.</p>'}
function renderJournal(){
 const box=$("worldEvents");box.innerHTML="";
 const label={kamu:"Perbuatanmu",saksi:"Kamu saksikan",rumor:"Rumor (belum tentu benar)"};
 journal.slice(0,10).forEach(e=>{const t=stamp(e.minutes);row(box,"eventrow",e.text,label[e.source]+" · Hari "+t.day+" "+t.time+" · "+e.location)});
 if(!journal.length)box.innerHTML='<p class="hint">Belum ada kabar.</p>';
}
function renderPresence(){setText("worldState",Object.values(turns.status).some(v=>v!=="offline")?"Berjalan":"Dijeda")}
async function leave(){if(channel){bye();await db.removeChannel(channel)}location.reload()}
$("classBtn").onclick=()=>runTurn({op:"class",className:$("classLate").value});
$("createBtn").onclick=createUniverse;$("joinBtn").onclick=joinUniverse;$("leaveBtn").onclick=leave;$("resumeBtn").onclick=resume;
$("customBtn").onclick=async()=>{const v=$("customAction").value.trim();if(v&&!busy&&await act(v))$("customAction").value=""};
$("customAction").onkeydown=e=>{if(e.key==="Enter")$("customBtn").onclick()};
init();
