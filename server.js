const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true } });
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "world.json");
fs.mkdirSync(DATA_DIR, { recursive: true });

const START_ITEMS = ["Stone", "Coal", "Copper", "Iron", "Silver", "Gold", "Diamond", "Emerald", "Obsidian", "Netherite", "Ancient Relic", "Void Crystal", "Alien Core"];
const ORES = [
  {name:"Stone",weight:38,min:1,max:4,value:2,depth:0},
  {name:"Coal",weight:23,min:1,max:3,value:9,depth:0},
  {name:"Copper",weight:16,min:1,max:3,value:15,depth:0},
  {name:"Iron",weight:11,min:1,max:2,value:32,depth:1},
  {name:"Silver",weight:6,min:1,max:2,value:65,depth:1},
  {name:"Gold",weight:3.2,min:1,max:1,value:145,depth:2},
  {name:"Diamond",weight:1.5,min:1,max:1,value:420,depth:2},
  {name:"Emerald",weight:.7,min:1,max:1,value:650,depth:3},
  {name:"Obsidian",weight:.35,min:1,max:1,value:900,depth:3},
  {name:"Netherite",weight:.12,min:1,max:1,value:2800,depth:4},
  {name:"Ancient Relic",weight:.07,min:1,max:1,value:5500,depth:4},
  {name:"Void Crystal",weight:.025,min:1,max:1,value:12000,depth:5},
  {name:"Alien Core",weight:.008,min:1,max:1,value:50000,depth:5}
];
const JOBS = [
  {id:"courier",name:"Courier",description:"Deliver supplies around the world",pay:120,xp:18},
  {id:"builder",name:"Builder",description:"Help expand settlements",pay:180,xp:25},
  {id:"geologist",name:"Geologist",description:"Survey underground deposits",pay:240,xp:32},
  {id:"treasure",name:"Treasure Hunter",description:"Search for lost artefacts",pay:350,xp:45}
];
let db = {users:{},bases:[],market:[],messages:[],nextBase:1,nextListing:1};
try { if(fs.existsSync(DB_FILE)) db = {...db,...JSON.parse(fs.readFileSync(DB_FILE,"utf8"))}; } catch(e) { console.error("Could not read save file:",e.message); }
let saveTimer;
const OWNER_USERNAME=clean(process.env.OWNER_USERNAME||"iwotslegacy").toLowerCase();
if(process.env.OWNER_PASSWORD){
  const ownerSalt=crypto.randomBytes(16).toString("hex");
  if(!db.users[OWNER_USERNAME]){
    db.users[OWNER_USERNAME]={username:process.env.OWNER_USERNAME||"iwotslegacy",passwordHash:hash(process.env.OWNER_PASSWORD,ownerSalt),salt:ownerSalt,money:50000,xp:2500,inventory:{},bases:[],lastJob:0,lastDig:0,created:Date.now(),online:false,rank:"Owner",isOwner:true};
  }else{
    const owner=db.users[OWNER_USERNAME];owner.username=process.env.OWNER_USERNAME||"iwotslegacy";owner.passwordHash=hash(process.env.OWNER_PASSWORD,ownerSalt);owner.salt=ownerSalt;owner.rank="Owner";owner.isOwner=true;owner.banned=false;
  }
  save();
}
for(const [key,u] of Object.entries(db.users)){u.rank=u.isOwner||key===OWNER_USERNAME?"Owner":(u.rank||"Member");u.banned=!!u.banned;u.timeoutUntil=Number(u.timeoutUntil)||0;}
function isOwner(u){return !!u&&(u.isOwner===true||u.username.toLowerCase()===OWNER_USERNAME);}
function save(){ clearTimeout(saveTimer); saveTimer=setTimeout(()=>{try{const tmp=DB_FILE+".tmp";fs.writeFileSync(tmp,JSON.stringify(db));fs.renameSync(tmp,DB_FILE);}catch(e){console.error("Save failed:",e.message);}},100); }
function clean(s,max=18){return String(s||"").trim().replace(/[^a-zA-Z0-9 _.-]/g,"").slice(0,max);}
function hash(password,salt){return crypto.scryptSync(password,salt,64).toString("hex");}
function safeUser(u){return {username:u.username,money:u.money,xp:u.xp,level:Math.floor(u.xp/250)+1,inventory:u.inventory,bases:u.bases,online:!!u.online,rank:u.rank||"Member"};}
function userByToken(socket){const u=db.users[socket.data.username];return u&&socket.data.authenticated?u:null;}
function broadcast(){io.emit("world",publicWorld());}
function publicWorld(){return {players:Object.values(db.users).map(safeUser),bases:db.bases.map(b=>({id:b.id,owner:b.owner,name:b.name,lat:b.lat,lng:b.lng,level:b.level,shield:b.shield})),market:db.market.slice(-30).reverse(),leaderboard:Object.values(db.users).sort((a,b)=>b.money-a.money).slice(0,10).map(u=>({username:u.username,money:u.money,level:Math.floor(u.xp/250)+1})),online:Object.values(db.users).filter(u=>u.online).length};}
function sendState(socket){const u=userByToken(socket);if(u)socket.emit("state",{me:safeUser(u),world:publicWorld(),jobs:JOBS,oreTable:ORES.map(o=>({name:o.name,value:o.value,depth:o.depth}))});}
function fail(socket,message){socket.emit("notice",{type:"error",message});}
function ok(socket,message){socket.emit("notice",{type:"success",message});}
app.use(express.static(path.join(__dirname,"public")));
app.get("/",(req,res)=>res.sendFile(path.join(__dirname,"index.html")));
app.get("/health",(req,res)=>res.json({ok:true,players:Object.keys(db.users).length}));
io.on("connection",socket=>{
  socket.emit("hello",{message:"Welcome to BloxoWorld"});
  socket.on("register",({username,password}={})=>{
    username=clean(username);
    if(username.toLowerCase()===OWNER_USERNAME)return fail(socket,"That username is reserved.");
    if(username.length<3||username.length>18||!password||password.length<6)return fail(socket,"Use a 3–18 character username and password of at least 6 characters.");
    const key=username.toLowerCase();if(db.users[key])return fail(socket,"That username is already taken.");
    const salt=crypto.randomBytes(16).toString("hex");
    db.users[key]={username,passwordHash:hash(password,salt),salt,money:500,xp:0,inventory:{Stone:0,Coal:0},bases:[],lastJob:0,lastDig:0,created:Date.now(),online:true};
    socket.data.username=key;socket.data.authenticated=true;save();ok(socket,"Account created. Your expedition begins!");sendState(socket);broadcast();
  });
  socket.on("login",({username,password}={})=>{
    const key=clean(username).toLowerCase(),u=db.users[key];
    if(!u||!password||hash(password,u.salt)!==u.passwordHash)return fail(socket,"Incorrect username or password.");
    if(u.banned&&!isOwner(u))return fail(socket,"This account is banned"+(u.banReason?": "+u.banReason:"")+".");
    socket.data.username=key;socket.data.authenticated=true;socket.data.isOwner=isOwner(u);u.online=true;save();ok(socket,"Welcome back, "+u.username+"!");sendState(socket);broadcast();
  });
  socket.on("job",({jobId}={})=>{
    const u=userByToken(socket);if(!u)return fail(socket,"Log in first.");
    const job=JOBS.find(j=>j.id===jobId);if(!job)return;
    if(Date.now()-u.lastJob<60000)return fail(socket,"Your next shift is available in "+Math.ceil((60000-(Date.now()-u.lastJob))/1000)+" seconds.");
    u.lastJob=Date.now();u.money+=job.pay;u.xp+=job.xp;save();ok(socket,job.name+" completed: +$"+job.pay+" and "+job.xp+" XP.");sendState(socket);broadcast();
  });
  socket.on("dig",({baseId}={})=>{
    const u=userByToken(socket);if(!u)return fail(socket,"Log in first.");
    if(Date.now()-u.lastDig<1800)return fail(socket,"Slow down — your drill is cooling down.");
    const base=db.bases.find(b=>b.id===Number(baseId)&&b.owner===u.username);if(!base)return fail(socket,"Choose one of your bases before mining.");
    u.lastDig=Date.now();const depth=Math.min(5,Math.floor((base.level-1)/2)+Math.floor(Math.random()*2));
    const pool=ORES.filter(o=>o.depth<=depth);let total=pool.reduce((s,o)=>s+o.weight,0),roll=Math.random()*total,found=pool[0];
    for(const ore of pool){roll-=ore.weight;if(roll<=0){found=ore;break;}}
    const qty=Math.floor(Math.random()*(found.max-found.min+1))+found.min;
    u.inventory[found.name]=(u.inventory[found.name]||0)+qty;u.xp+=12+found.depth*5;
    save();socket.emit("loot",{name:found.name,qty,value:found.value,depth:found.depth});sendState(socket);broadcast();
  });
  socket.on("createBase",({name,lat,lng}={})=>{
    const u=userByToken(socket);if(!u)return fail(socket,"Log in first.");
    if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)return fail(socket,"Pick a valid spot on Earth.");
    if(u.money<300)return fail(socket,"You need $300 to establish a base.");if(u.bases.length>=3)return fail(socket,"You can own up to 3 bases.");
    const nearby=db.bases.some(b=>Math.abs(b.lat-lat)<1.2&&Math.abs(b.lng-lng)<1.2);if(nearby)return fail(socket,"This area is already occupied. Pick somewhere further away.");
    u.money-=300;const base={id:db.nextBase++,owner:u.username,name:clean(name,24)||u.username+"'s bunker",lat,lng,level:1,shield:0,created:Date.now(),vault:[]};
    db.bases.push(base);u.bases.push(base.id);save();ok(socket,"Underground base established!");sendState(socket);broadcast();
  });
  socket.on("upgradeBase",({baseId}={})=>{
    const u=userByToken(socket),b=db.bases.find(x=>x.id===Number(baseId)&&x.owner===u?.username);if(!u||!b)return fail(socket,"Base not found.");
    const cost=500*b.level;if(u.money<cost)return fail(socket,"Upgrade costs $"+cost+".");u.money-=cost;b.level++;save();ok(socket,"Base upgraded to level "+b.level+". Deeper mining unlocked.");sendState(socket);broadcast();
  });
  socket.on("pay",({to,amount}={})=>{
    const u=userByToken(socket);if(!u)return fail(socket,"Log in first.");
    const target=db.users[clean(to).toLowerCase()],n=Math.floor(Number(amount));
    if(!target||target===u)return fail(socket,"Choose another existing player.");
    if(!Number.isSafeInteger(n)||n<1||n>u.money)return fail(socket,"Invalid amount or insufficient funds.");
    u.money-=n;target.money+=n;save();ok(socket,"Sent $"+n+" to "+target.username+".");io.emit("notice",{type:"info",message:u.username+" paid "+target.username+" $"+n+"."});sendState(socket);broadcast();
  });
  socket.on("quickSell",({item,qty}={})=>{
    const u=userByToken(socket);if(!u)return fail(socket,"Log in first.");
    const ore=ORES.find(o=>o.name===item),n=Math.floor(Number(qty)),owned=u.inventory[item]||0;if(!ore||!Number.isSafeInteger(n)||n<1||n>owned)return fail(socket,"Invalid item quantity.");
    u.inventory[item]-=n;const earned=Math.floor(ore.value*n*.9);u.money+=earned;save();ok(socket,"Sold "+n+" "+item+" for $"+earned+".");sendState(socket);broadcast();
  });
  socket.on("listItem",({item,qty,price}={})=>{
    const u=userByToken(socket);if(!u)return fail(socket,"Log in first.");
    const ore=ORES.find(o=>o.name===item),n=Math.floor(Number(qty)),p=Math.floor(Number(price));
    if(!ore||!Number.isSafeInteger(n)||n<1||n>(u.inventory[item]||0)||!Number.isSafeInteger(p)||p<1||p>100000000)return fail(socket,"Check your item, quantity and price.");
    u.inventory[item]-=n;db.market.push({id:db.nextListing++,seller:u.username,item,qty:n,price:p});save();ok(socket,"Your listing is live.");sendState(socket);broadcast();
  });
  socket.on("buyListing",({id}={})=>{
    const u=userByToken(socket);if(!u)return fail(socket,"Log in first.");
    const i=db.market.findIndex(x=>x.id===Number(id));if(i<0)return fail(socket,"Listing no longer exists.");
    const l=db.market[i];if(l.seller===u.username)return fail(socket,"You cannot buy your own listing.");if(u.money<l.price)return fail(socket,"Not enough money.");
    const seller=db.users[l.seller.toLowerCase()];if(!seller)return fail(socket,"Seller account unavailable.");
    u.money-=l.price;seller.money+=l.price;u.inventory[l.item]=(u.inventory[l.item]||0)+l.qty;db.market.splice(i,1);save();ok(socket,"Purchase complete: "+l.qty+" "+l.item+".");sendState(socket);broadcast();
  });
  socket.on("raid",({baseId}={})=>{
    const u=userByToken(socket);if(!u)return fail(socket,"Log in first.");
    const b=db.bases.find(x=>x.id===Number(baseId));if(!b)return fail(socket,"Base not found.");
    if(b.owner===u.username)return fail(socket,"You cannot raid your own base.");
    if(Date.now()-b.created<300000)return fail(socket,"This base is protected by a new-base shield for 5 minutes.");
    const success=Math.random()>(Math.min(.72,.22+b.level*.06)+b.shield*.08);
    if(success){const victim=db.users[b.owner.toLowerCase()];const loot=Math.min(victim.money,Math.floor(100+Math.random()*250));victim.money-=loot;u.money+=loot;u.xp+=30;ok(socket,"Raid successful! You escaped with $"+loot+".");}
    else {u.money=Math.max(0,u.money-100);fail(socket,"Raid repelled! You lost $100 in supplies.");}
    save();sendState(socket);broadcast();
  });
  socket.on("chat",({message}={})=>{
    const u=userByToken(socket);if(!u)return fail(socket,"Log in to chat.");
    if(u.timeoutUntil>Date.now()&&!isOwner(u))return fail(socket,"You are timed out for "+Math.ceil((u.timeoutUntil-Date.now())/1000)+" more seconds.");
    const msg=String(message||"").trim().slice(0,240);if(!msg)return;
    const entry={username:u.username,message:msg,time:Date.now()};db.messages.push(entry);db.messages=db.messages.slice(-100);io.emit("chatMessage",entry);
    for(const watcher of io.sockets.sockets.values()){if(watcher.data.isOwner&&watcher.data.spyTarget&&watcher.data.spyTarget.toLowerCase()===u.username.toLowerCase())watcher.emit("spyMessage",entry);}
    save();
  });

  socket.on("adminAction",({action,target,value,reason,duration}={})=>{
    const actor=userByToken(socket);if(!isOwner(actor))return fail(socket,"Owner access required.");
    const key=clean(target,18).toLowerCase(),victim=db.users[key];
    if(!victim)return fail(socket,"Player account not found.");
    if(isOwner(victim)&&action!=="locate"&&action!=="morphas"&&action!=="spy")return fail(socket,"You cannot moderate the owner account.");
    if(action==="timeout"){
      const mins=Math.max(1,Math.min(10080,Math.floor(Number(duration)||5)));victim.timeoutUntil=Date.now()+mins*60000;
      io.emit("notice",{type:"info",message:victim.username+" has been timed out for "+mins+" minute(s)."});
      socket.emit("adminResult",{action,message:victim.username+" timed out for "+mins+" minute(s)."});
    }else if(action==="ban"){
      victim.banned=true;victim.banReason=String(reason||"Banned by owner").slice(0,120);victim.online=false;
      for(const client of io.sockets.sockets.values()){if(client.data.username===key){client.emit("notice",{type:"error",message:"Your account has been banned: "+victim.banReason});client.disconnect(true);}}
      socket.emit("adminResult",{action,message:victim.username+" has been banned."});
    }else if(action==="unban"){
      victim.banned=false;victim.banReason="";socket.emit("adminResult",{action,message:victim.username+" has been unbanned."});
    }else if(action==="setmoney"){
      const amount=Math.floor(Number(value));if(!Number.isSafeInteger(amount)||amount<0||amount>1000000000000)return fail(socket,"Enter a valid balance from 0 to 1 trillion.");
      victim.money=amount;socket.emit("adminResult",{action,message:victim.username+"'s balance is now $"+amount.toLocaleString()+"."});
    }else if(action==="locate"){
      const bases=db.bases.filter(b=>b.owner.toLowerCase()===key);
      socket.emit("adminResult",{action,message:bases.length?bases.map(b=>b.name+": "+b.lat.toFixed(4)+", "+b.lng.toFixed(4)+" (base #"+b.id+")").join("\n"):"This player has no bases.",bases});
    }else if(action==="username"){
      const next=clean(value,18),nextKey=next.toLowerCase();if(next.length<3||db.users[nextKey])return fail(socket,"New username must be 3–18 characters and unused.");
      delete db.users[key];victim.username=next;db.users[nextKey]=victim;
      db.bases.forEach(b=>{if(b.owner.toLowerCase()===key)b.owner=next;});
      db.market.forEach(l=>{if(l.seller.toLowerCase()===key)l.seller=next;});
      db.messages.forEach(m=>{if(m.username.toLowerCase()===key)m.username=next;});
      for(const client of io.sockets.sockets.values()){if(client.data.username===key)client.data.username=nextKey;}
      socket.emit("adminResult",{action,message:"Username changed to "+next+"."});
    }else if(action==="setrank"){
      const rank=clean(value,24);if(!rank)return fail(socket,"Enter a rank name.");victim.rank=rank;socket.emit("adminResult",{action,message:victim.username+"'s rank is now "+rank+"."});
    }else if(action==="removerank"){
      victim.rank="Member";socket.emit("adminResult",{action,message:victim.username+"'s custom rank was removed."});
    }else if(action==="morphas"){
      socket.data.morphTarget=key;socket.emit("adminResult",{action,message:"Morph preview active: viewing "+victim.username+". Your owner permissions remain unchanged.",player:safeUser(victim)});
    }else if(action==="spy"){
      socket.data.spyTarget=key;socket.emit("adminResult",{action,message:"RemoteSpy is now watching "+victim.username+".",messages:db.messages.filter(m=>m.username.toLowerCase()===key).slice(-30)});
    }else return fail(socket,"Unknown admin action.");
    save();sendState(socket);broadcast();
  });
  socket.on("adminStopSpy",()=>{if(socket.data.isOwner){socket.data.spyTarget=null;socket.emit("adminResult",{action:"spy",message:"RemoteSpy stopped."});}});
  socket.on("disconnect",()=>{const u=userByToken(socket);if(u){u.online=false;save();broadcast();}});
});
server.listen(PORT,()=>console.log("BloxoWorld running on port "+PORT));
