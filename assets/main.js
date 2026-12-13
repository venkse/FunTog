var Ae=Object.defineProperty;var Re=(e,t,r)=>t in e?Ae(e,t,{enumerable:!0,configurable:!0,writable:!0,value:r}):e[t]=r;var y=(e,t,r)=>Re(e,typeof t!="symbol"?t+"":t,r);function O(e){var t;return{vibe:e.vibe,area:e.area,budget:e.budget,constraints:(t=e.crewConstraints)!=null?t:{},personaHints:e.personaHints,groundingMode:e.groundingMode}}function z(e){var t,r,o;return JSON.stringify([e.vibe,(t=e.area)!=null?t:"",(r=e.budget)!=null?r:"",e.constraints,e.groundingMode,(o=e.personaHints)!=null?o:{}])}var S=class{constructor(){y(this,"m",new Map)}get(t){return this.m.get(t)}set(t,r){this.m.set(t,r)}};var T={generate(e){let t=e.constraints.veg?["veg"]:void 0,r=Ie(e),o=(a,s=!0)=>({venueType:a,priceBand:r,mustHave:t,walkableFromPrev:s}),i=Le(e.vibe),n=Te(e.vibe);return[{arc:"small plates \u2192 lively bar \u2192 late-night sweet",stops:[{time:"20:00",slot:o("cosy small-plates spot",!1)},{time:"21:30",slot:o(i)},{time:"23:00",slot:o("late-night dessert window")}]},{arc:"straight to the main event",stops:[{time:"20:30",slot:o(n,!1)},{time:"22:30",slot:o("nightcap nearby")}]},{arc:"wildcard",stops:[{time:"20:00",slot:o("somewhere unexpected",!1)},{time:"22:00",slot:o("kick-on spot")}]}]}};function Ie(e){var r,o;let t=((o=(r=e.budget)!=null?r:e.constraints.budget)!=null?o:"").toString().toLowerCase();return/cheap|broke|budget/.test(t)?"$":/splash|fancy|nice/.test(t)?"$$$":"$$"}function Le(e){let t=e.toLowerCase();return/danc|club/.test(t)?"a loud pre-dance bar":/chill|cosy|cozy/.test(t)?"a quiet natural-wine bar":"a lively natural-wine bar"}function Te(e){let t=e.toLowerCase();return/danc|club/.test(t)?"a dance floor that fills up late":/chill|cosy|cozy/.test(t)?"a low-key room to settle into":"a buzzy room with great energy"}async function H(e,t,r){var i,n;let o=e.stops;for(let a=0;a<=2;a++){let s=await r.resolveVenues(o.map(l=>l.slot),(i=t.area)!=null?i:"",(n=t.crewConstraints)!=null?n:{});if(s.length>=o.length&&o.every((l,p)=>{var m;return!!((m=s[p])!=null&&m.venueId)}))return{arc:e.arc,stops:o.map((l,p)=>({time:l.time,venue:s[p],satisfiedConstraints:l.slot.mustHave}))};o=o.map(l=>({...l,slot:{...l.slot,mustHave:void 0}}))}return null}function G(e,t){return{id:e,arc:t.arc,stops:t.stops.map(r=>({time:r.time,slot:r.slot}))}}function _(e,t,r){let o=t.stops.filter(i=>r.has(i.venue.venueId)).map(i=>({time:i.time,venue:i.venue,satisfiedConstraints:i.satisfiedConstraints}));return{id:e,arc:t.arc,stops:o}}function Y(e,t){let r=t.toLowerCase(),o=e.stops.map(n=>({...n,slot:n.slot?{...n.slot}:void 0})),i=n=>{o=o.map(a=>a.slot?{...a,slot:n(a.slot)}:a)};if(/\b(quiet|quieter|chill|mellow|calm)\b/.test(r)&&i(n=>({...n,venueType:n.venueType.replace(/lively|loud|buzzy/gi,"low-key")})),/\b(livel|loud|wild|hype)\b/.test(r)&&i(n=>({...n,venueType:n.venueType.replace(/low-key|quiet|cosy/gi,"lively")})),/\b(cheap|cheaper|budget)\b/.test(r)&&i(n=>({...n,priceBand:"$"})),/\b(fancy|fancier|nicer|splash)\b/.test(r)&&i(n=>({...n,priceBand:"$$$"})),/\b(close|closer|walkab)\b/.test(r)&&i(n=>({...n,walkableFromPrev:!0})),/\b(fewer|less|shorter|drop)\b/.test(r)&&o.length>1&&(o=o.slice(0,-1)),/\b(more|another|extra|longer)\b/.test(r)){let n=o[o.length-1];n&&(o=[...o,{...n,time:Be(n.time)}])}return{id:e.id,arc:e.arc,stops:o}}function Be(e){let[t,r]=e.split(":").map(Number);return`${String(((t||0)+1)%24).padStart(2,"0")}:${String(r||0).padStart(2,"0")}`}function oe(e){var o,i;let t=(o=e.model)!=null?o:T,r=(i=e.cache)!=null?i:new S;return{async generatePlans(n){let a=O(n),s=z(a),c=r.get(s);if(c)return c.map(re);let l;try{if(l=await t.generate(a),!(l!=null&&l.length))throw new Error("empty")}catch{l=T.generate(a)}let p=[];for(let m=0;m<l.length;m++){let k=`p${m+1}`;if(n.groundingMode==="grounded"){let g=null;try{g=await H(l[m],n,e.venue)}catch{g=null}if(g){let f=new Set(g.stops.map(h=>h.venue.venueId));p.push(_(k,g,f));continue}}p.push(G(k,l[m]))}return r.set(s,p),p.map(re)},async refinePlan(n,a){return Y(n,a)}}}var re=e=>structuredClone(e);var ae=["Indiranagar","Koramangala","HSR Layout","Church Street","MG Road","Jayanagar","JP Nagar","Whitefield","Malleshwaram","BTM Layout"],$e=new Set([...ae.map(e=>e.toLowerCase()),"soho","shoreditch","dalston","peckham","clerkenwell"]),B=e=>e.trim().toLowerCase().replace(/\s+/g," ");function se(e){return $e.has(B(e))}var ie=["Velvet","Neon","Crimson","Golden","Sly","Midnight","Copper","Gilded","Rowdy","Hidden"],Ne=["cheap","comfortable","splashing"],K={async lookup(e,t){if(!se(e))return[];let r=B(e),o=De(t),n=3+ne(r+"|"+t.toLowerCase())%3,a=[];for(let s=0;s<n;s++){let c=ne(`${r}|${t}|${s}`);a.push({id:`${r}-${o}-${c%9e3+1e3}`,title:`The ${ie[c%ie.length]} ${Ve(o)}`,kind:o,price:Ne[c%3],tags:Oe(o,c),open:!0})}return a}};function De(e){let t=e.toLowerCase();return/(bar|pub|wine|cocktail|beer|tap)/.test(t)?"bar":/(ramen|food|dinner|restaurant|eat|plates|pizza|taco|kitchen|bbq|grill)/.test(t)?"food":/(club|dance|late|disco)/.test(t)?"club":/(coffee|cafe|café|brunch|tea)/.test(t)?"cafe":/(mini|golf|game|arcade|bowl|karaoke|darts|activity)/.test(t)?"activity":"spot"}function Ve(e){var t;return(t={bar:"Bar",food:"Kitchen",club:"Club",cafe:"Caf\xE9",activity:"Arcade",spot:"Spot"}[e])!=null?t:"Spot"}function Oe(e,t){let r=[];return t%4!==0&&r.push("veg"),t%3===0&&r.push("late"),e==="bar"&&t%2===1&&r.push("cocktails"),t%5===0&&r.push("outdoor"),r}function ne(e){let t=2166136261;for(let r=0;r<e.length;r++)t^=e.charCodeAt(r),t=Math.imul(t,16777619);return t>>>0}var W={venueId:"",name:"",coverageGap:!0},C={cheap:0,comfortable:1,splashing:2},ze=(e,t)=>{var r;return!t||!(t in C)?!0:((r=C[e])!=null?r:1)<=C[t]};function le(e,t,r){var s,c;let o=new Set(((s=r.dislikes)!=null?s:[]).map(l=>l.toLowerCase())),i=new Set(((c=t.mustHave)!=null?c:[]).map(l=>l.toLowerCase())),n=e.filter(l=>{if(!l.open||r.veg&&!l.tags.includes("veg")||o.has(l.kind))return!1;for(let p of l.tags)if(o.has(p))return!1;for(let p of i)if(!l.tags.includes(p)&&l.kind!==p)return!1;return!!ze(l.price,t.priceBand)});if(!n.length)return null;n.sort((l,p)=>C[l.price]-C[p.price]||l.id.localeCompare(p.id));let a=n[0];return{venueId:a.id,name:a.title,kind:a.kind,priceBand:a.price,open:a.open,tags:a.tags}}var $=class{constructor(t=1e4){this.max=t;y(this,"m",new Map);if(t<=0)throw new Error("VenueCache max must be positive")}peek(t){let r=this.m.get(t);return r&&(this.m.delete(t),this.m.set(t,r)),r}set(t,r,o){for(this.m.has(t)&&this.m.delete(t),this.m.set(t,{ref:r,expiresAt:o});this.m.size>this.max;){let i=this.m.keys().next().value;this.m.delete(i)}}get size(){return this.m.size}};function ce(e={}){var l,p,m,k;let t=(l=e.provider)!=null?l:K,r=(p=e.ttlMs)!=null?p:5*6e4,o=(m=e.jitterMs)!=null?m:3e4,i=(k=e.now)!=null?k:Date.now,n=new $(e.cacheMax),a=new Map,s=(g,f,h)=>{var w,x,u,E,L;return JSON.stringify([B(g),f.venueType.toLowerCase(),(w=f.priceBand)!=null?w:"",((x=f.mustHave)!=null?x:[]).slice().sort(),(u=h.veg)!=null?u:!1,((E=h.dislikes)!=null?E:[]).slice().sort(),(L=h.budget)!=null?L:""])};async function c(g,f,h){let w=s(g,f,h),x=n.peek(w);if(x&&i()<x.expiresAt)return x.ref;let u=a.get(w);if(u)return u;let E=(async()=>{try{let L=await t.lookup(g,f.venueType),te=le(L,f,h);return n.set(w,te,i()+r+Math.floor(Math.random()*o)),te}catch{return x?x.ref:null}finally{a.delete(w)}})();return a.set(w,E),E}return{async resolveVenues(g,f,h){let w=h!=null?h:{};return(await Promise.all(g.map(u=>c(f!=null?f:"",u,w)))).map(u=>u!=null?u:W)}}}var de={id:"troublemaker",version:"1.0.0",displayName:"The Troublemaker",tone:"cheeky, conspiratorial, a little chaotic",sprites:{idle:"bob",plotting:"rub-hands",tada:"confetti-jump",wink:"wink",thinking:"tap-chin",mischief:"eyebrow-wiggle",smug:"lean-back",cheer:"fist-pump"},dials:{chaos:.62,warmth:.7,brevity:.6},flair:["Slow Burn","Main Event","Wildcard","Scenic Route","Quiet Riot","Big Swing"]},He={id:"planner",version:"1.0.0",displayName:"The Planner",tone:"warm, organised, gently witty",sprites:{idle:"bob",plotting:"tap-chin",tada:"clap",wink:"wink",thinking:"tap-chin",mischief:"smile",smug:"nod",cheer:"clap"},dials:{chaos:.3,warmth:.85,brevity:.5},flair:["Easy Evening","The Classic","Crowd-Pleaser","Smooth Operator"]},Ge={id:"momo",version:"1.0.0",displayName:"Momo the Spark Dumpling",tone:"bubbly, breathless, delighted by everything",sprites:{idle:"star-boing",plotting:"star-charge",tada:"confetti-pop",wink:"wink",thinking:"star-dim",mischief:"waddle-wiggle",smug:"chin-up",cheer:"double-bounce"},dials:{chaos:.55,warmth:.9,brevity:.45},flair:["Snack Quest","The Cozy One","Big Comfy Night","Star Turn","Second Dessert"]},_e={id:"pip",version:"1.0.0",displayName:"Pip the Night Owl",tone:"sleepy-wise until 9pm, then suddenly ALL ideas",sprites:{idle:"slow-blink",plotting:"head-tilt",tada:"wing-flap",wink:"one-eye",thinking:"wide-eyes",mischief:"sideways-look",smug:"feather-fluff",cheer:"hoot-bounce"},dials:{chaos:.45,warmth:.8,brevity:.7},flair:["After Dark","The Rooftop Route","Owl Hours","Third Wind","Moonlit Loop"]},Ye={id:"lumi",version:"1.0.0",displayName:"Lumi the Firefly",tone:"gentle, glowing, quietly certain the night will be good",sprites:{idle:"glow-pulse",plotting:"glow-flicker",tada:"full-shine",wink:"wink",thinking:"dim-hover",mischief:"zigzag-dart",smug:"steady-glow",cheer:"light-burst"},dials:{chaos:.35,warmth:.95,brevity:.55},flair:["Glow Up","Lantern Walk","The Bright Idea","Firefly Loop","Afterglow"]},Ke={id:"boo",version:"1.0.0",displayName:"Boo the Party Ghost",tone:"mischievous, theatrical, haunts only the good bars",sprites:{idle:"float",plotting:"peek-around",tada:"sparkler-wave",wink:"wink",thinking:"hover-tilt",mischief:"vanish-reappear",smug:"slow-spin",cheer:"loop-de-loop"},dials:{chaos:.7,warmth:.75,brevity:.6},flair:["The Haunt","Ghost Route","Boo's Pick","Midnight Materialise","Friendly Haunting"]},We={id:"dizzy",version:"1.0.0",displayName:"Dizzy the Disco Ball",tone:"maximum party, zero chill, loves everyone in this crew",sprites:{idle:"sparkle-orbit",plotting:"slow-spin",tada:"strobe-burst",wink:"facet-flash",thinking:"dim-spin",mischief:"wobble",smug:"shine-on",cheer:"spin-up"},dials:{chaos:.8,warmth:.85,brevity:.4},flair:["Full Sparkle","The Big Shine","Disco Detour","Mirror Mode","Glitter Hours"]},je={id:"koko",version:"1.0.0",displayName:"Koko the Cheeky Monkey",tone:"cheeky, fast-talking, always one more spot up a sleeve",sprites:{idle:"tail-sway",plotting:"tail-question",tada:"banana-toss",wink:"wink",thinking:"head-scratch",mischief:"ear-waggle",smug:"arms-crossed",cheer:"swing-jump"},dials:{chaos:.72,warmth:.8,brevity:.65},flair:["One More Spot","The Swing-By","Rooftop Raid","Banana Split","Tail End"]},N={troublemaker:de,planner:He,momo:Ge,pip:_e,lumi:Ye,boo:Ke,dizzy:We,koko:je};function j(e){return e&&N[e]||de}function D(e){var a,s,c;let t=(a=e.overrides)!=null?a:{},r=(s=e.learnedDeltas)!=null?s:{},o=j((c=t.persona)!=null?c:e.basePersonaId),i={...o.dials};pe(i,r.dials),pe(i,t.dials);let n=typeof r.level=="number"?r.level:0;return{pack:o,dials:i,level:n}}function pe(e,t){if(!(!t||typeof t!="object"))for(let r of["chaos","warmth","brevity"]){let o=t[r];typeof o=="number"&&(e[r]=qe(o))}}var qe=e=>Math.max(0,Math.min(1,e));function me(e){return e.dials.chaos>.5?"plotting":"thinking"}function fe(e){return e?"thinking":"smug"}function ge(e){return["mischief","smug","wink"][e%3]}var F={renderPlans(e,t){return t.map((r,o)=>{let i=e.pack.flair[o%e.pack.flair.length];return{planId:r.id,name:`The ${i}`,tagline:e.dials.chaos>.5?"starts mellow, ends mischievous":"easy, warm, just right",pitch:Qe(r,e),mood:ge(o)}})},mediate(e,t){let r=Object.entries(t).sort((i,n)=>n[1]-i[1])[0],o=r?`${r[0]} is out front`:"nobody's committed yet";return{read:e.dials.brevity>.5?`${o}. Let's settle it.`:`Reading the room \u2014 ${o}, but it's close.`}}};function Qe(e,t){let r=e.arc||"a proper night";return t.dials.chaos>.5?`trust me: ${r}. you'll thank me later.`:`${r}. comfortable, but not boring.`}var Ue=new Set(["idle","plotting","tada","wink","thinking","mischief","smug","cheer"]),Ze=[/\bdamn\b/gi];function V(e,t){let r={};if(e.intro!==void 0&&(r.intro=b(v(e.intro,120),"Alright, here's the plan:")),e.mood!==void 0&&(r.mood=he(e.mood,"plotting")),e.plans){let o=e.plans.filter(i=>t.has(i.planId)).map(i=>({planId:i.planId,name:b(v(i.name,60),"A Solid Plan"),tagline:b(v(i.tagline,90),"trust me on this"),pitch:b(v(i.pitch,160),"you'll thank me later"),mood:he(i.mood,"mischief"),...i.stopNotes?{stopNotes:i.stopNotes}:{}}));o.length&&(r.plans=o)}return e.read!==void 0&&(r.read=b(v(e.read,160),"Let me read the room...")),e.advocacy!==void 0&&(r.advocacy=e.advocacy?{for:e.advocacy.for,line:b(v(e.advocacy.line,140),"someone's owed one")}:null),r}function v(e,t){let r=(e!=null?e:"").toString().trim();for(let o of Ze)r=r.replace(o,"\u2026");return r.slice(0,t)}var b=(e,t)=>e.length?e:t,he=(e,t)=>e&&Ue.has(e)?e:t;var Je=e=>({crewId:e,basePersonaId:"troublemaker",basePersonaVersion:"1.0.0",learnedDeltas:{},overrides:{}});function ue(e){var o;let t=(o=e.model)!=null?o:F;async function r(i){try{return await e.memory.getPersonaState(i)}catch{return Je(i)}}return{async render(i,n){let a=D(await r(i)),s;try{s=await t.renderPlans(a,n)}catch{s=F.renderPlans(a,n)}let c={intro:Xe(a.level),mood:me(a),plans:s};return V(c,new Set(n.map(l=>l.id)))},async mediate(i,n,a){let s=D(await r(i)),c=et(a),l;try{l=(await t.mediate(s,n,a)).read}catch{l=F.mediate(s,n,a).read}let p={read:l,mood:fe(!!c),advocacy:c?{for:c,line:`${c}'s been overruled lately \u2014 let's lean their way.`}:null};return V(p,new Set)},async setPersona(i,n){await e.memory.declareOverride(i,{persona:n},"user chose persona")},async setOverrides(i,n){await e.memory.declareOverride(i,n,"user override")}}}function Xe(e){return e>=3?"You know the drill. Three ways to make tonight a story:":"Alright, three flavours of trouble:"}function et(e){let t;for(let r of e.members)r.streak>0&&(!t||r.streak>t.streak)&&(t={id:r.memberId,streak:r.streak});return t==null?void 0:t.id}function q(e){var r;let t=(r=e.v)!=null?r:1;if(t>1)throw new Error(`memory event seq=${e.seq} has schema v${t}; this reader only knows v1 \u2014 upgrade before replaying`);return t}var M=class{constructor(){y(this,"events",[]);y(this,"subs",new Set)}append(t){let r={v:1,...t,seq:this.events.length+1};this.events.push(r);for(let o of this.subs)o(r);return r}all(){return this.events}subscribe(t){return this.subs.add(t),()=>this.subs.delete(t)}};function Q(e,t){let r=new Map,o=i=>{let n=r.get(i);return n||(n={memberId:i,got:0,overruled:0,streak:0},r.set(i,n)),n};for(let i of t){let n=i.verdict.type==="winner"?i.verdict.planId:void 0;for(let a of i.votes)o(a.memberId);if(n!==void 0)for(let a of i.votes){let s=o(a.memberId);a.planId===n?(s.got+=1,s.streak=0):(s.overruled+=1,s.streak+=1)}}return{crewId:e,members:[...r.values()]}}var tt="troublemaker",rt="1.0.0";function U(e,t,r,o=[]){let i={level:t.length};for(let a of r)Object.assign(i,a.delta);let n={};for(let a of o)Object.assign(n,a);return{crewId:e,basePersonaId:tt,basePersonaVersion:rt,learnedDeltas:i,overrides:n}}function Z(e,t){return{crewId:e,level:t.length,nights:t.map(r=>({nightId:r.nightId,timestamp:r.timestamp,verdict:r.verdict}))}}var A=class{constructor(){y(this,"nights",new Map);y(this,"deltas",new Map);y(this,"overrides",new Map)}apply(t){q(t),t.type==="night_recorded"?this.push(this.nights,t.crewId,t.payload):t.type==="persona_delta"?this.push(this.deltas,t.crewId,t.payload):t.type==="override_declared"&&this.push(this.overrides,t.crewId,t.payload.overrides)}rebuildFrom(t){this.nights.clear(),this.deltas.clear(),this.overrides.clear();for(let r of t)this.apply(r)}ledger(t){var r;return Q(t,(r=this.nights.get(t))!=null?r:[])}persona(t){var r,o,i;return U(t,(r=this.nights.get(t))!=null?r:[],(o=this.deltas.get(t))!=null?o:[],(i=this.overrides.get(t))!=null?i:[])}timeline(t){var r;return Z(t,(r=this.nights.get(t))!=null?r:[])}push(t,r,o){var n;let i=(n=t.get(r))!=null?n:[];i.push(o),t.set(r,i)}};function ye(e={}){let t=new M,r=new A;return t.subscribe(o=>{var i;r.apply(o),o.type==="night_recorded"&&((i=e.onNightRecord)==null||i.call(e,o.payload))}),{async appendNightRecord(o){t.append({type:"night_recorded",crewId:o.crewId,timestamp:o.timestamp,payload:o})},async writePersonaDelta(o){t.append({type:"persona_delta",crewId:o.crewId,timestamp:new Date().toISOString(),payload:o})},async declareOverride(o,i,n){t.append({type:"override_declared",crewId:o,timestamp:new Date().toISOString(),payload:{overrides:i,reason:n}})},async getLedgerSnapshot(o){return r.ledger(o)},async getPersonaState(o){return r.persona(o)},async getCrewTimeline(o){return r.timeline(o)}}}var we={troublemaker:"Sparky",momo:"Momo",pip:"Pip",lumi:"Lumi",boo:"Boo",dizzy:"Dizzy",koko:"Koko"};var J=["troublemaker","momo","pip","lumi","boo","dizzy","koko"],ot={troublemaker:`
<svg class="rig char-troublemaker" viewBox="0 0 240 250">
 <g class="breathe">
  <g class="sig-flame"><path d="M120 8 C133 30 128 44 120 52 C112 44 107 30 120 8 Z" fill="#FFC24B"/><circle cx="120" cy="40" r="5" fill="#FFF2C2"/></g>
  <g class="armL"><rect x="40" y="150" width="30" height="13" rx="6.5" fill="#E8533F" transform="rotate(12 55 156)"/></g>
  <g class="armR"><rect x="170" y="150" width="30" height="13" rx="6.5" fill="#E8533F" transform="rotate(-12 185 156)"/></g>
  <path d="M120 52 C176 52 196 96 196 142 C196 196 164 226 120 226 C76 226 44 196 44 142 C44 96 64 52 120 52 Z" fill="#FF6F61"/>
  <ellipse cx="84" cy="156" rx="13" ry="9" fill="#FF9E8A" opacity=".55"/><ellipse cx="156" cy="156" rx="13" ry="9" fill="#FF9E8A" opacity=".55"/>
  <rect x="78" y="104" width="26" height="7" rx="3.5" fill="#B23A2B" transform="rotate(-4 91 107)"/>
  <rect x="136" y="104" width="26" height="7" rx="3.5" fill="#B23A2B" transform="rotate(4 149 107)"/>
  <ellipse cx="91" cy="130" rx="15" ry="17" fill="#fff"/><ellipse cx="149" cy="130" rx="15" ry="17" fill="#fff"/>
  <g class="pupilL"><circle cx="93" cy="132" r="7" fill="#23163B"/><circle cx="96" cy="129" r="2.4" fill="#fff"/></g>
  <g class="pupilR"><circle cx="151" cy="132" r="7" fill="#23163B"/><circle cx="154" cy="129" r="2.4" fill="#fff"/></g>
  <ellipse class="lidL" cx="91" cy="130" rx="16" ry="18" fill="#FF6F61"/>
  <ellipse class="lidR" cx="149" cy="130" rx="16" ry="18" fill="#FF6F61"/>
  <path class="mouth-smile" d="M101 176 Q120 194 139 176" stroke="#7A1E12" stroke-width="6" fill="none" stroke-linecap="round"/>
  <ellipse class="mouth-open" cx="120" cy="182" rx="12" ry="14" fill="#7A1E12"/>
  <rect class="mouth-flat" x="106" y="178" width="28" height="6" rx="3" fill="#7A1E12"/>
 </g>
</svg>`,momo:`
<svg class="rig char-momo" viewBox="0 0 240 240">
 <defs><radialGradient id="rMomo" cx="42%" cy="32%" r="80%"><stop offset="0%" stop-color="#FF8A7B"/><stop offset="62%" stop-color="#FF6F61"/><stop offset="100%" stop-color="#EE5A49"/></radialGradient></defs>
 <g class="breathe">
  <path d="M126 66 C124 56 122 48 126 40" stroke="#E8533F" stroke-width="5" fill="none" stroke-linecap="round"/>
  <g class="sig-boing"><path d="M126 40 l5 11 11 5 -11 5 -5 11 -5 -11 -11 -5 11 -5 z" fill="#FFC24B"/></g>
  <ellipse cx="120" cy="146" rx="80" ry="74" fill="url(#rMomo)"/>
  <g class="armL"><ellipse cx="52" cy="158" rx="14" ry="11" fill="#FF8A7B"/></g>
  <g class="armR"><ellipse cx="188" cy="158" rx="14" ry="11" fill="#FF8A7B"/></g>
  <g class="pupilL"><circle cx="92" cy="142" r="11" fill="#2B1A3E"/><circle cx="96" cy="138" r="4" fill="#fff"/><circle cx="89" cy="145" r="1.8" fill="#fff" opacity=".8"/></g>
  <g class="pupilR"><circle cx="148" cy="142" r="11" fill="#2B1A3E"/><circle cx="152" cy="138" r="4" fill="#fff"/><circle cx="145" cy="145" r="1.8" fill="#fff" opacity=".8"/></g>
  <circle class="lidL" cx="92" cy="142" r="12.5" fill="#FF6F61"/><circle class="lidR" cx="148" cy="142" r="12.5" fill="#FF6F61"/>
  <ellipse cx="74" cy="164" rx="12" ry="7.5" fill="#FF9E8A" opacity=".85"/><ellipse cx="166" cy="164" rx="12" ry="7.5" fill="#FF9E8A" opacity=".85"/>
  <path class="mouth-smile" d="M112 162 Q120 170 128 162" stroke="#7A2A1C" stroke-width="5.5" fill="none" stroke-linecap="round"/>
  <ellipse class="mouth-open" cx="120" cy="167" rx="9" ry="10" fill="#7A2A1C"/>
  <rect class="mouth-flat" x="109" y="162" width="22" height="5" rx="2.5" fill="#7A2A1C"/>
  <ellipse cx="102" cy="219" rx="13" ry="7" fill="#EE5A49"/><ellipse cx="138" cy="219" rx="13" ry="7" fill="#EE5A49"/>
 </g>
</svg>`,pip:`
<svg class="rig char-pip" viewBox="0 0 240 240">
 <defs><radialGradient id="rPip" cx="45%" cy="30%" r="80%"><stop offset="0%" stop-color="#FF8A7B"/><stop offset="65%" stop-color="#FF6F61"/><stop offset="100%" stop-color="#E8533F"/></radialGradient></defs>
 <g class="breathe">
  <path d="M74 74 Q66 56 82 60 Q78 70 74 74 Z" fill="#E8533F"/><path d="M166 74 Q174 56 158 60 Q162 70 166 74 Z" fill="#E8533F"/>
  <ellipse cx="120" cy="140" rx="82" ry="78" fill="url(#rPip)"/>
  <ellipse cx="120" cy="176" rx="46" ry="34" fill="#F6ECD9" opacity=".92"/>
  <g class="armL"><ellipse cx="46" cy="150" rx="13" ry="24" fill="#E8533F" transform="rotate(14 46 150)"/></g>
  <g class="armR"><ellipse cx="194" cy="150" rx="13" ry="24" fill="#E8533F" transform="rotate(-14 194 150)"/></g>
  <circle cx="92" cy="118" r="27" fill="#F6ECD9"/><circle cx="148" cy="118" r="27" fill="#F6ECD9"/>
  <g class="pupilL"><circle cx="94" cy="121" r="12.5" fill="#2B1A3E"/><circle cx="99" cy="116" r="4.5" fill="#fff"/><circle cx="90" cy="125" r="2" fill="#fff" opacity=".8"/></g>
  <g class="pupilR"><circle cx="146" cy="121" r="12.5" fill="#2B1A3E"/><circle cx="151" cy="116" r="4.5" fill="#fff"/><circle cx="142" cy="125" r="2" fill="#fff" opacity=".8"/></g>
  <circle class="lidL" cx="92" cy="118" r="27.5" fill="#FF6F61"/><circle class="lidR" cx="148" cy="118" r="27.5" fill="#FF6F61"/>
  <path class="mouth-smile" d="M113 142 L127 142 L120 154 Z" fill="#FFC24B"/>
  <path class="mouth-open" d="M111 141 L129 141 L120 158 Z" fill="#FFC24B"/>
  <path class="mouth-flat" d="M113 144 L127 144 L120 152 Z" fill="#E8A23B"/>
  <ellipse cx="70" cy="152" rx="10" ry="6.5" fill="#FF9E8A" opacity=".9"/><ellipse cx="170" cy="152" rx="10" ry="6.5" fill="#FF9E8A" opacity=".9"/>
  <ellipse cx="104" cy="218" rx="10" ry="6" fill="#FFC24B"/><ellipse cx="136" cy="218" rx="10" ry="6" fill="#FFC24B"/>
 </g>
</svg>`,lumi:`
<svg class="rig char-lumi" viewBox="0 0 240 240">
 <defs>
  <radialGradient id="rLumi" cx="44%" cy="32%" r="78%"><stop offset="0%" stop-color="#FF8A7B"/><stop offset="62%" stop-color="#FF6F61"/><stop offset="100%" stop-color="#EE5A49"/></radialGradient>
  <radialGradient id="rTail" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#FFE08A"/><stop offset="55%" stop-color="#FFC24B"/><stop offset="100%" stop-color="#FFC24B" stop-opacity="0"/></radialGradient>
 </defs>
 <g class="breathe">
  <g class="sig-wingL"><ellipse cx="76" cy="88" rx="30" ry="18" fill="#F6ECD9" opacity=".5" transform="rotate(-24 76 88)"/></g>
  <g class="sig-wingR"><ellipse cx="164" cy="88" rx="30" ry="18" fill="#F6ECD9" opacity=".5" transform="rotate(24 164 88)"/></g>
  <path d="M106 66 Q98 46 88 42" stroke="#E8533F" stroke-width="4" fill="none" stroke-linecap="round"/>
  <path d="M134 66 Q142 46 152 42" stroke="#E8533F" stroke-width="4" fill="none" stroke-linecap="round"/>
  <circle cx="88" cy="40" r="6" fill="#FFC24B"/><circle cx="152" cy="40" r="6" fill="#FFC24B"/>
  <g class="sig-glow"><circle cx="120" cy="196" r="30" fill="url(#rTail)"/></g>
  <ellipse cx="120" cy="134" rx="66" ry="62" fill="url(#rLumi)"/>
  <ellipse cx="120" cy="182" rx="34" ry="22" fill="#FFC24B"/>
  <g class="pupilL"><circle cx="98" cy="130" r="10.5" fill="#2B1A3E"/><circle cx="102" cy="126" r="4" fill="#fff"/><circle cx="95" cy="133" r="1.7" fill="#fff" opacity=".8"/></g>
  <g class="pupilR"><circle cx="142" cy="130" r="10.5" fill="#2B1A3E"/><circle cx="146" cy="126" r="4" fill="#fff"/><circle cx="139" cy="133" r="1.7" fill="#fff" opacity=".8"/></g>
  <circle class="lidL" cx="98" cy="130" r="12" fill="#FF6F61"/><circle class="lidR" cx="142" cy="130" r="12" fill="#FF6F61"/>
  <ellipse cx="82" cy="150" rx="10.5" ry="6.5" fill="#FF9E8A" opacity=".9"/><ellipse cx="158" cy="150" rx="10.5" ry="6.5" fill="#FF9E8A" opacity=".9"/>
  <path class="mouth-smile" d="M113 150 Q120 157 127 150" stroke="#7A2A1C" stroke-width="5" fill="none" stroke-linecap="round"/>
  <ellipse class="mouth-open" cx="120" cy="154" rx="8" ry="9" fill="#7A2A1C"/>
  <rect class="mouth-flat" x="110" y="150" width="20" height="5" rx="2.5" fill="#7A2A1C"/>
 </g>
</svg>`,boo:`
<svg class="rig char-boo" viewBox="0 0 240 240">
 <defs><radialGradient id="rBoo" cx="45%" cy="28%" r="85%"><stop offset="0%" stop-color="#FFFDF6"/><stop offset="70%" stop-color="#F6ECD9"/><stop offset="100%" stop-color="#E9D9BC"/></radialGradient></defs>
 <g>
  <g class="sig-twinkle"><path d="M186 74 l4 9 9 4 -9 4 -4 9 -4 -9 -9 -4 9 -4 z" fill="#FFC24B"/><path d="M186 60 v8 M186 86 v8 M172 74 h8 M198 74 h8" stroke="#FFE08A" stroke-width="2.4" stroke-linecap="round"/></g>
  <path d="M176 96 L166 118" stroke="#C9A468" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M120 44 C168 44 186 84 186 128 L186 176 Q175 164 164 176 Q153 188 142 176 Q131 164 120 176 Q109 188 98 176 Q87 164 76 176 L54 176 L54 128 C54 84 72 44 120 44 Z" fill="url(#rBoo)"/>
  <g class="armL"><ellipse cx="60" cy="128" rx="13" ry="9" fill="#F6ECD9" transform="rotate(24 60 128)"/></g>
  <g class="armR"><ellipse cx="166" cy="120" rx="13" ry="9" fill="#F6ECD9" transform="rotate(-38 166 120)"/></g>
  <g class="pupilL"><circle cx="98" cy="112" r="11" fill="#2B1A3E"/><circle cx="102" cy="108" r="4" fill="#fff"/><circle cx="95" cy="115" r="1.8" fill="#fff" opacity=".8"/></g>
  <g class="pupilR"><circle cx="144" cy="112" r="11" fill="#2B1A3E"/><circle cx="148" cy="108" r="4" fill="#fff"/><circle cx="141" cy="115" r="1.8" fill="#fff" opacity=".8"/></g>
  <circle class="lidL" cx="98" cy="112" r="12.5" fill="#F6ECD9"/><circle class="lidR" cx="144" cy="112" r="12.5" fill="#F6ECD9"/>
  <ellipse cx="82" cy="132" rx="10" ry="6.5" fill="#FFB8A8" opacity=".95"/><ellipse cx="160" cy="132" rx="10" ry="6.5" fill="#FFB8A8" opacity=".95"/>
  <g class="mouth-smile"><ellipse cx="121" cy="134" rx="7" ry="8.5" fill="#7A4A3A"/><ellipse cx="121" cy="138" rx="4.5" ry="4" fill="#FF9E8A"/></g>
  <ellipse class="mouth-open" cx="121" cy="136" rx="9" ry="11" fill="#7A4A3A"/>
  <rect class="mouth-flat" x="111" y="132" width="20" height="5" rx="2.5" fill="#7A4A3A"/>
 </g>
</svg>`,dizzy:`
<svg class="rig char-dizzy" viewBox="0 0 240 240">
 <defs>
  <radialGradient id="rDiz" cx="40%" cy="30%" r="82%"><stop offset="0%" stop-color="#FFE08A"/><stop offset="60%" stop-color="#FFC24B"/><stop offset="100%" stop-color="#F2A93B"/></radialGradient>
  <clipPath id="rDizClip"><circle cx="120" cy="128" r="72"/></clipPath>
 </defs>
 <g class="sig-orbit">
  <path d="M120 30 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 z" fill="#FF8A7B"/>
  <path d="M206 150 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5 z" fill="#F6ECD9" opacity=".85"/>
  <path d="M36 160 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5 z" fill="#FF6F61" opacity=".9"/>
 </g>
 <g class="breathe">
  <path d="M120 40 L120 58" stroke="#B9A7C9" stroke-width="3.5"/>
  <circle cx="120" cy="128" r="72" fill="url(#rDiz)"/>
  <g clip-path="url(#rDizClip)" opacity=".22" stroke="#FFF6DC" stroke-width="2">
   <path d="M48 100 H192 M48 128 H192 M48 156 H192" fill="none"/><path d="M92 56 V200 M120 56 V200 M148 56 V200" fill="none"/>
  </g>
  <g class="armL"><ellipse cx="46" cy="150" rx="12" ry="9" fill="#FF6F61"/></g>
  <g class="armR"><ellipse cx="194" cy="150" rx="12" ry="9" fill="#FF6F61"/></g>
  <g class="pupilL"><circle cx="96" cy="126" r="11" fill="#2B1A3E"/><circle cx="100" cy="122" r="4" fill="#fff"/><circle cx="93" cy="129" r="1.8" fill="#fff" opacity=".8"/></g>
  <g class="pupilR"><circle cx="144" cy="126" r="11" fill="#2B1A3E"/><circle cx="148" cy="122" r="4" fill="#fff"/><circle cx="141" cy="129" r="1.8" fill="#fff" opacity=".8"/></g>
  <circle class="lidL" cx="96" cy="126" r="12.5" fill="#FFC24B"/><circle class="lidR" cx="144" cy="126" r="12.5" fill="#FFC24B"/>
  <ellipse cx="80" cy="146" rx="10.5" ry="6.5" fill="#FF9E8A" opacity=".95"/><ellipse cx="160" cy="146" rx="10.5" ry="6.5" fill="#FF9E8A" opacity=".95"/>
  <path class="mouth-smile" d="M111 148 Q120 156 129 148" stroke="#8A5A16" stroke-width="5" fill="none" stroke-linecap="round"/>
  <ellipse class="mouth-open" cx="120" cy="152" rx="8" ry="9" fill="#8A5A16"/>
  <rect class="mouth-flat" x="110" y="148" width="20" height="5" rx="2.5" fill="#8A5A16"/>
 </g>
</svg>`,koko:`
<svg class="rig char-koko" viewBox="0 0 240 240">
 <defs>
  <radialGradient id="rKoko" cx="43%" cy="30%" r="80%"><stop offset="0%" stop-color="#FF8A7B"/><stop offset="62%" stop-color="#FF6F61"/><stop offset="100%" stop-color="#E8533F"/></radialGradient>
  <radialGradient id="rKokoFace" cx="50%" cy="35%" r="75%"><stop offset="0%" stop-color="#FFFDF6"/><stop offset="100%" stop-color="#F6ECD9"/></radialGradient>
 </defs>
 <g class="breathe">
  <g class="sig-tail"><path d="M166 190 C 202 184 216 152 200 134 C 190 123 174 128 176 142 C 177 151 186 153 190 147" stroke="#E8533F" stroke-width="9" fill="none" stroke-linecap="round"/></g>
  <circle cx="40" cy="112" r="22" fill="url(#rKoko)"/><circle cx="42" cy="112" r="11" fill="#FFD9C4"/>
  <circle cx="200" cy="112" r="22" fill="url(#rKoko)"/><circle cx="198" cy="112" r="11" fill="#FFD9C4"/>
  <ellipse cx="120" cy="140" rx="80" ry="74" fill="url(#rKoko)"/>
  <path d="M112 70 C 112 58 124 56 128 62" stroke="#C9412F" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M78 118 a26 26 0 0 1 84 0 l0 26 a42 34 0 0 1 -84 0 Z" fill="url(#rKokoFace)"/>
  <g class="pupilL"><circle cx="98" cy="134" r="10.5" fill="#2B1A3E"/><circle cx="102" cy="130" r="4" fill="#fff"/><circle cx="95" cy="137" r="1.7" fill="#fff" opacity=".8"/></g>
  <g class="pupilR"><circle cx="142" cy="134" r="10.5" fill="#2B1A3E"/><circle cx="146" cy="130" r="4" fill="#fff"/><circle cx="139" cy="137" r="1.7" fill="#fff" opacity=".8"/></g>
  <circle class="lidL" cx="98" cy="134" r="12" fill="#F6ECD9"/><circle class="lidR" cx="142" cy="134" r="12" fill="#F6ECD9"/>
  <ellipse cx="82" cy="154" rx="10" ry="6.5" fill="#FFB8A8" opacity=".95"/><ellipse cx="158" cy="154" rx="10" ry="6.5" fill="#FFB8A8" opacity=".95"/>
  <circle cx="114" cy="153" r="2.6" fill="#8A4A3A"/><circle cx="126" cy="153" r="2.6" fill="#8A4A3A"/>
  <path class="mouth-smile" d="M112 164 Q120 172 128 164" stroke="#7A4A3A" stroke-width="5" fill="none" stroke-linecap="round"/>
  <ellipse class="mouth-open" cx="120" cy="168" rx="8" ry="9" fill="#7A4A3A"/>
  <rect class="mouth-flat" x="110" y="164" width="20" height="5" rx="2.5" fill="#7A4A3A"/>
  <g class="armL"><ellipse cx="50" cy="164" rx="14" ry="11" fill="#FF8A7B"/></g>
  <path d="M40 150 q-10 -12 2 -20 q12 -8 16 6 q-14 -4 -18 14 z" fill="#FFC24B" transform="rotate(-12 46 142)"/>
  <g class="armR"><ellipse cx="190" cy="164" rx="14" ry="11" fill="#FF8A7B"/></g>
  <ellipse cx="102" cy="212" rx="13" ry="7" fill="#EE5A49"/><ellipse cx="138" cy="212" rx="13" ry="7" fill="#EE5A49"/>
 </g>
</svg>`},it=`
.ft-mount{position:relative;display:inline-block}
.ft-mount .rig{display:none;width:100%;height:100%;overflow:visible}
.ft-mount .rig.show{display:block}
svg *{transform-box:fill-box}
  .sig-orbit{transform-box:view-box}

  /* fx overlay */
  .fx{position:absolute;inset:0;pointer-events:none;border-radius:28px;overflow:hidden}
  .confetti{position:absolute;width:9px;height:9px;border-radius:2px;opacity:0;top:38%}
  .m-tada .confetti,.m-cheer .confetti{animation:conf 1.15s ease-out infinite}
  .m-cheer .confetti{animation-duration:1.5s}
  @keyframes conf{
    0%{opacity:0;transform:translate(0,0) rotate(0)}
    12%{opacity:1}
    100%{opacity:0;transform:translate(var(--dx),140px) rotate(320deg)}
  }
  .dots{position:absolute;right:16%;top:14%;display:none;gap:6px}
  .m-thinking .dots{display:flex}
  .dots i{width:9px;height:9px;border-radius:50%;background:var(--muted);opacity:.35;animation:dot 1.2s infinite}
  .dots i:nth-child(2){width:12px;height:12px;animation-delay:.2s}
  .dots i:nth-child(3){width:16px;height:16px;animation-delay:.4s}
  @keyframes dot{0%,100%{opacity:.25}50%{opacity:.9}}

  /* caption: the service contract made visible */
  .caption{margin-top:16px;font-size:13px;color:var(--muted)}
  .caption code{background:var(--card);border-radius:8px;padding:3px 9px;color:var(--gold);font-size:12.5px}

  /* mood buttons */
  .moods{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:18px}
  .mood{background:var(--card);color:var(--cream);border:0;border-radius:999px;padding:9px 16px;
        font-family:'Fredoka';font-weight:600;font-size:13.5px;cursor:pointer;transition:background .15s,transform .12s}
  .mood:hover{transform:translateY(-2px)}
  .mood.on{background:var(--coral);color:var(--ink)}
  .controls{margin-top:16px}
  .play{background:var(--gold);color:var(--ink);border:0;border-radius:999px;padding:11px 22px;
        font-family:'Fredoka';font-weight:700;font-size:14.5px;cursor:pointer}
  .play:hover{filter:brightness(1.06)}
  .nightline{margin-top:10px;font-size:13.5px;color:var(--muted);min-height:20px;font-style:italic}

  /* ================= shared "alive" + mood grammar (drives every rig) ================= */
  .breathe{animation:breathe 3.1s ease-in-out infinite}
  @keyframes breathe{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}

  .lidL,.lidR{transform:scaleY(0);transform-origin:50% 0%;transition:transform .18s}
  .mouth-open,.mouth-flat{opacity:0}
  .mouth-smile{opacity:1}

  /* plotting: narrowed eyes, flat mouth, lean in */
  .m-plotting .lidL,.m-plotting .lidR{transform:scaleY(.42)}
  .m-plotting .mouth-smile{opacity:0}.m-plotting .mouth-flat{opacity:1}
  .m-plotting .rig.show{transform:rotate(-2.5deg)}

  /* thinking: pupils drift up, small o mouth */
  .m-thinking .pupilL,.m-thinking .pupilR{transform:translate(-4px,-6px)}
  .m-thinking .mouth-smile{opacity:0}
  .m-thinking .mouth-open{opacity:1;transform:scale(.62);transform-origin:center}

  /* wink: right lid loops closed */
  .m-wink .lidR{animation:winky 1.6s ease-in-out infinite}
  @keyframes winky{0%,25%,75%,100%{transform:scaleY(0)}40%,60%{transform:scaleY(1)}}
  .m-wink .char-pip .lidR{animation:winky 1.6s ease-in-out infinite}
  .m-wink .char-pip .lidL{animation:none}

  /* mischief: crescent eyes, wide grin, wiggle */
  .m-mischief .lidL,.m-mischief .lidR{transform:scaleY(.5)}
  .m-mischief .mouth-smile{transform:scaleX(1.3);transform-origin:center}
  .m-mischief .rig.show{animation:wiggle 1s ease-in-out infinite}
  @keyframes wiggle{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}

  /* smug: half lids, lean back */
  .m-smug .lidL,.m-smug .lidR{transform:scaleY(.58)}
  .m-smug .rig.show{transform:rotate(3.5deg) translateY(2px)}

  /* tada: jump + open mouth (+ confetti via .fx) */
  .m-tada .rig.show{animation:jump .8s cubic-bezier(.3,1.6,.5,1) infinite}
  @keyframes jump{0%,100%{transform:translateY(0)}45%{transform:translateY(-22px)}}
  .m-tada .mouth-smile{opacity:0}.m-tada .mouth-open{opacity:1}

  /* cheer: fast bounce, arms up, open mouth */
  .m-cheer .rig.show{animation:bounce .55s ease-in-out infinite}
  @keyframes bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}
  .m-cheer .armL{transform:rotate(-42deg)}
  .m-cheer .armR{transform:rotate(42deg)}
  .armL{transform-origin:80% 20%;transition:transform .2s}
  .armR{transform-origin:20% 20%;transition:transform .2s}
  .m-cheer .mouth-smile{opacity:0}.m-cheer .mouth-open{opacity:1}

  /* ================= character signatures (always alive) ================= */
  .sig-boing{animation:boing 2.6s ease-in-out infinite;transform-origin:50% 100%}
  @keyframes boing{0%,100%{transform:rotate(-9deg)}50%{transform:rotate(11deg)}}
  .m-plotting .char-momo .sig-boing{animation-duration:5.5s;opacity:.6}          /* star-charge (dims) */

  .sig-flame{animation:flick 1.5s ease-in-out infinite;transform-origin:50% 100%}
  @keyframes flick{0%,100%{transform:scale(1) rotate(-2deg)}50%{transform:scale(1.1,1.18) rotate(2deg)}}

  .char-pip .lidL,.char-pip .lidR{animation:slowblink 4.4s infinite}             /* slow-blink idle */
  @keyframes slowblink{0%,92%,100%{transform:scaleY(0)}95%,97%{transform:scaleY(1)}}
  .m-plotting .char-pip .lidL,.m-plotting .char-pip .lidR,
  .m-mischief .char-pip .lidL,.m-mischief .char-pip .lidR,
  .m-smug .char-pip .lidL,.m-smug .char-pip .lidR{animation:none}

  .sig-glow{animation:glow 2.2s ease-in-out infinite;transform-origin:center}
  @keyframes glow{0%,100%{opacity:.5;transform:scale(1)}50%{opacity:1;transform:scale(1.16)}}
  .m-tada .char-lumi .sig-glow{animation:shine .7s ease-in-out infinite}          /* full-shine */
  @keyframes shine{0%,100%{opacity:.9;transform:scale(1.25)}50%{opacity:1;transform:scale(1.6)}}
  .m-thinking .char-lumi .sig-glow{animation-duration:4.5s;opacity:.35}           /* dim-hover */

  .sig-wingL{animation:flapL 1.1s ease-in-out infinite;transform-origin:90% 80%}
  .sig-wingR{animation:flapR 1.1s ease-in-out infinite;transform-origin:10% 80%}
  @keyframes flapL{0%,100%{transform:rotate(6deg)}50%{transform:rotate(-14deg)}}
  @keyframes flapR{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(14deg)}}

  .char-boo.show{animation:floaty 3.6s ease-in-out infinite}                       /* float idle */
  @keyframes floaty{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}
  .m-mischief .char-boo.show{animation:vanish 1.6s ease-in-out infinite}           /* vanish-reappear */
  @keyframes vanish{0%,100%{opacity:1}50%{opacity:.25}}
  .sig-twinkle{animation:twinkle 1.4s ease-in-out infinite;transform-origin:center}
  @keyframes twinkle{0%,100%{opacity:.5;transform:scale(.8) rotate(0)}50%{opacity:1;transform:scale(1.25) rotate(24deg)}}

  .sig-orbit{animation:orbit 14s linear infinite;transform-origin:120px 128px}
  @keyframes orbit{to{transform:rotate(360deg)}}
  .m-tada .char-dizzy .sig-orbit{animation-duration:1.6s}                          /* strobe-burst */
  .m-cheer .char-dizzy .sig-orbit{animation-duration:3s}                           /* spin-up */

  .sig-tail{animation:sway 2.8s ease-in-out infinite;transform-origin:10% 90%}
  @keyframes sway{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(8deg)}}
  .m-plotting .char-koko .sig-tail{animation:none;transform:rotate(2deg)}          /* tail-question: holds the ? */

  @media (prefers-reduced-motion:reduce){
    .breathe,.rig.show,.lidL,.lidR,.sig-boing,.sig-flame,.sig-glow,.sig-wingL,.sig-wingR,
    .sig-twinkle,.sig-orbit,.sig-tail,.confetti,.dots i,.char-boo.show,.char-pip .lidL,.char-pip .lidR
    {animation:none !important}
  }
`,P=null,ke="troublemaker";function xe(e){if(!document.getElementById("ft-mascot-css")){let t=document.createElement("style");t.id="ft-mascot-css",t.textContent=it,document.head.appendChild(t)}e.classList.add("ft-mount","m-idle"),e.innerHTML=Object.values(ot).join(""),P=e,X(ke)}function X(e){ke=e,P&&P.querySelectorAll(".rig").forEach(t=>t.classList.toggle("show",t.classList.contains("char-"+e)))}function R(e){P&&(P.className=P.className.replace(/\bm-\w+\b/g,"").trim()+" m-"+e)}typeof globalThis.structuredClone!="function"&&(globalThis.structuredClone=e=>JSON.parse(JSON.stringify(e)));var nt=ye(),at=oe({venue:ce()}),Se=ue({memory:nt}),Pe,ee=(Pe=localStorage.getItem("funtog.crewId"))!=null?Pe:(()=>{let e="crew_web_"+Math.random().toString(36).slice(2,9);return localStorage.setItem("funtog.crewId",e),e})(),st=document.getElementById("form"),lt=document.getElementById("vibe"),ct=document.getElementById("area"),dt=document.getElementById("mode"),pt=document.getElementById("plans"),ve=document.getElementById("empty"),mt=document.getElementById("mascot"),Ce=document.getElementById("personas"),ft=document.getElementById("persona-tone"),be=document.getElementById("intro"),Fe=e=>we[e],Ee,I=(Ee=localStorage.getItem("funtog.persona"))!=null?Ee:"troublemaker";J.includes(I)||(I="troublemaker");async function Me(e,t){I=e,localStorage.setItem("funtog.persona",e),await Se.setPersona(ee,e),X(e),ft.textContent=N[e].tone,Ce.querySelectorAll("button").forEach(r=>r.classList.toggle("on",r.dataset.id===e)),t&&(R("wink"),setTimeout(()=>R("idle"),1400))}xe(mt);for(let e of J){let t=document.createElement("button");t.type="button",t.className="persona",t.dataset.id=e,t.textContent=Fe(e),t.onclick=()=>{Me(e,!0)},Ce.appendChild(t)}Me(I,!1);function gt(e){var n,a,s,c,l,p,m;let t=document.createElement("div");t.className="stop";let r=document.createElement("time");r.textContent=e.time;let o=document.createElement("span");o.className="what",o.textContent=(c=(s=(n=e.venue)==null?void 0:n.name)!=null?s:(a=e.slot)==null?void 0:a.venueType)!=null?c:"somewhere fun",t.append(r,o);let i=[e.venue?"":(p=(l=e.slot)==null?void 0:l.priceBand)!=null?p:"",...(m=e.satisfiedConstraints)!=null?m:[]].filter(Boolean);if(i.length){let k=document.createElement("span");k.className="tags",k.textContent=i.join(" \xB7 "),t.append(k)}return t}function ht(e,t){var i;let r=document.createElement("article");r.className="plan";let o=document.createElement("h3");if(o.textContent=(i=t==null?void 0:t.name)!=null?i:e.arc,r.append(o),t){let n=document.createElement("p");n.className="tagline",n.textContent=t.tagline;let a=document.createElement("p");a.className="pitch",a.textContent="\u201C"+t.pitch+"\u201D";let s=document.createElement("p");s.className="arc",s.textContent=e.arc,r.append(n,a,s)}return r.append(...e.stops.map(gt)),r}st.addEventListener("submit",async e=>{var i,n,a;e.preventDefault(),R("plotting"),be.textContent="",ve.textContent=Fe(I)+" is plotting\u2026";let t=await at.generatePlans({crewId:ee,vibe:lt.value.trim()||"chill birthday dinner",area:ct.value.trim()||"Indiranagar",crewConstraints:{},groundingMode:dt.value==="shapes"?"shapes":"grounded"}),r=null;try{r=await Se.render(ee,t)}catch{r=null}let o=new Map(((i=r==null?void 0:r.plans)!=null?i:[]).map(s=>[s.planId,s]));pt.replaceChildren(...t.map(s=>ht(s,o.get(s.id)))),be.textContent=(n=r==null?void 0:r.intro)!=null?n:"",ve.textContent="",R((a=r==null?void 0:r.mood)!=null?a:"tada")});
//# sourceMappingURL=main.js.map
