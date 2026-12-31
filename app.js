// Chronicles prototype. Configure Supabase in the constants below.
const SUPABASE_URL = "https://yduitockhjrvuyjwwvtu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_mHqN9WriefiebPaoSLtsMQ_8UzTFIBe";
const sbReady = SUPABASE_URL.includes("supabase.co") && !SUPABASE_URL.includes("YOUR-") && !SUPABASE_ANON_KEY.includes("YOUR_");
let db=null, channel=null, universe=null, player=null, playerId=null, secret=null, players=[], journal=[], turns={status:{}}, log=[], inbox=[], people=[], game={}, origins=null, chat=[], failure="", seq=0, busy=false;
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
 player=data.player;universe=data.universe;players=data.players;journal=data.journal;turns=data.turns;log=data.log;inbox=data.interactions||[];people=data.people||[];game=data.game||{};origins=data.origins;
 renderPlayer();renderClock();renderPlayers();renderJournal();renderLog();renderInbox();renderGame();renderPresence();checkDice();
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
 if(c.race)add("Race · Background",c.race+" · "+c.background);
 if(c.skillList?.length)add("Keahlian",c.skillList.join(", "));
 if(!c.race&&c.class&&origins){const wrap=document.createElement("div");const pick=list=>{const s=document.createElement("select");list.forEach(v=>s.add(new Option(v,v)));wrap.appendChild(s);return s};
  const r=pick(origins.races),g=pick(origins.backgrounds),b=document.createElement("button");b.id="originBtn";b.textContent="Pilih race & background (sekali saja)";b.onclick=()=>runTurn({op:"origin",race:r.value,background:g.value});wrap.appendChild(b);box.appendChild(wrap)}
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
// Overlay muncul selama server menyimpan lemparan yang belum dilihat (tahan refresh).
function showDice(d){
 if(!$("diceStyle")){const st=document.createElement("style");st.id="diceStyle";st.textContent="#dice{position:fixed;inset:0;z-index:50;background:#0d0a1a;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:safe center;gap:16px;padding:20px;text-align:center;overflow:auto}#die{width:min(62vw,42vh,230px);aspect-ratio:1;flex:none;padding:0;border:0;background:none;cursor:pointer}#die svg{width:100%;height:100%;display:block}#die text{font:800 26px system-ui,sans-serif;fill:#1a1230}#die.spin{animation:tumble 1.8s cubic-bezier(.2,.7,.2,1)}@keyframes tumble{0%{transform:translate(-30vw,-12vh) rotate(0) scale(.7)}30%{transform:translate(18vw,6vh) rotate(520deg) scale(1.1)}55%{transform:translate(-9vw,-5vh) rotate(800deg)}78%{transform:translate(4vw,2vh) rotate(1020deg)}100%{transform:none}}@media (prefers-reduced-motion:reduce){#die.spin{animation:none}}";document.head.appendChild(st)}
 const box=document.createElement("div");box.id="dice";box.setAttribute("role","dialog");
 box.innerHTML='<p id="diceHint">Ketuk dadu untuk melempar</p><button id="die" aria-label="Lempar dadu"><svg viewBox="0 0 100 100"><polygon points="50,2 92,26 92,74 50,98 8,74 8,26" fill="#e8b64a" stroke="#fff2c2" stroke-width="2"/><path d="M50 2L22 68H78ZM8 26L22 68L8 74M92 26L78 68L92 74M22 68L50 98L78 68M8 26L50 2L92 26" fill="none" stroke="#9a6a12" stroke-width="1.5"/><text x="50" y="55" text-anchor="middle">D20</text></svg></button><p id="diceResult" aria-live="polite"></p><button id="diceNext" class="choice hidden">Lanjutkan</button>';
 document.body.appendChild(box);
 const die=$("die"),face=die.querySelector("text");
 die.onclick=()=>{
  die.onclick=null;die.classList.add("spin");let i=0;
  const timer=setInterval(()=>face.textContent=(i+=7)%20+1,90);
  setTimeout(()=>{clearInterval(timer);die.classList.remove("spin");face.textContent=d.d20;
   const names={kritis:"Sukses kritis!",berhasil:"Berhasil",sebagian:"Berhasil sebagian",gagal:"Gagal",gagal_kritis:"Gagal kritis!"};
   $("diceHint").textContent=names[d.outcome];
   $("diceResult").textContent="Dadu "+d.d20+" · Modifier "+(d.modifier<0?"−":"+")+Math.abs(d.modifier)+" · Total "+d.total+" · DC "+d.dc+" ("+d.ability.toUpperCase()+(d.skill?" · "+d.skill:"")+(d.save?" · saving throw":"")+")"+(d.dice?.length>1?" · "+d.edge+" ["+d.dice.join(", ")+"]":"")+(d.hp?" · HP "+(d.hp>0?"+":"")+d.hp:"")+(d.xp?" · EXP +"+d.xp:"");
   $("diceNext").classList.remove("hidden")},1800);
 };
 $("diceNext").onclick=async()=>{
  $("diceNext").disabled=true;
  try{const data=await api({op:"seen",playerId,secret});box.remove();apply(data);renderScene()}
  catch(e){$("diceNext").disabled=false;$("diceHint").textContent="Gagal menyimpan, coba ketuk Lanjutkan lagi."}
 };
}
function checkDice(){const d=player.story?.dice;if(d&&!d.seen&&!$("dice"))showDice(d)}
async function runTurn(input){
 if(!player||!universe||busy)return false;
 failure="";seq++;setBusy(true);renderStatus();
 let failed=false;
 try{apply(await api({playerId,secret,...input}))}catch(e){failed=true;failure="Gagal: "+e.message}
 setBusy(false);renderScene();
 if(failed){refresh();return false}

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
 box.querySelector("p").textContent=(game.weather?"⛅ "+game.weather+" · ":"")+((c.conditions||[]).length?"⚠️ "+c.conditions.join(", ")+" · ":"")+(c.quest?"📜 Quest "+c.quest.done+"/"+c.quest.need+" · ":"")+["alignment","subclass","feat","class2"].map(k=>c[k]?c[k]+" · ":"").join("")+(game.event?"🌍 "+game.event+" · ":"")+"Stamina "+(c.stamina??10)+(e?" · ⚔️ "+e.name+" HP "+e.hp+"/"+e.max:"")+((c.property||[]).length?" · 🏠 "+c.property.map(p=>p.type+" di "+p.location).join(", "):"");
 list.innerHTML="";
 const add=(label,move,item)=>{const b=document.createElement("button");b.className="choice";b.textContent=label;b.disabled=busy;b.onclick=()=>gameAct(move,item);list.appendChild(b)};
 if(e)[["Serang","serang"],["Serangan kuat (3 stamina)","kuat"],["Bertahan","tahan"],["Kabur","kabur"],["Negosiasi","nego"],["Menyerah","menyerah"]].forEach(([l,m])=>add(l,m));
 else{add("Cari musuh","cari");add("Bekerja","kerja");Object.entries(game.shop||{}).forEach(([i,h])=>add("Beli "+n(i)+" ("+h+")","beli",i));add("Beli Rumah (100)","properti","Rumah");add("Beli Usaha (150)","properti","Usaha");if((c.property||[]).some(p=>p.type==="Usaha"))add("Tagih pemasukan","tagih")}
 (game.menu||[]).forEach(([l,m,i])=>add(l,m,i));
 [...new Set(c.inventory||[])].forEach(i=>{if(i==="Roti"||i==="Obat")add("Pakai "+n(i),"pakai",i);if(!e&&game.shop?.[i])add("Jual "+n(i),"jual",i)});
}
function addChat(m){chat=[...chat,m].slice(-6);const box=$("chatLog");if(!box)return;box.innerHTML="";chat.forEach(x=>row(box,"eventrow",x.name,x.text))}
async function gameAct(move,item){
 if(busy)return;failure="";seq++;setBusy(true);
 try{const data=await api({op:"game",playerId,secret,move,item});setBusy(false);apply(data);if(data.message)failure=data.message;channel.send({type:"broadcast",event:"world_update",payload:{}})}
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
