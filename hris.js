(()=>{
"use strict";
const $=id=>document.getElementById(id), msg=t=>$("message").textContent=t;
const form=$("person"), root=$("panel"), ref=id=>db.collection("kbrhHRIS").doc(id);
let staff=[],plan=[],day,owner,session=0,dirty=false,rev=0,version=0,editing=null,draft=false;
function duration(value){
 if(!value.trim())return 0;
 const m=value.trim().match(/^(\d{1,2})(?::([0-5]\d))?\s*[-–]\s*(\d{1,2})(?::([0-5]\d))?$/);
 if(!m||+m[1]>23||+m[3]>23)return NaN;
 const cycle=(+m[1]>12||+m[3]>12||!+m[1]||!+m[3])?1440:720;
 const delta=(m[3]-m[1])*60+(+m[4]||0)-(+m[2]||0);
 return (delta+cycle)%cycle||NaN;
}
const date=(s,i)=>new Date(Date.parse(s+"T12:00:00Z")+86400000*i);
const iso=d=>d.toISOString().slice(0,10),fmt=n=>Number.isFinite(n)?String(+n.toFixed(2)):"Check";
function change(){dirty=true;msg("Unsaved changes")}
function table(id,labels){
 const t=document.createElement("table");$(id).replaceChildren(t);
 const head=t.createTHead().insertRow();
 for(const label of labels){const th=document.createElement("th");th.textContent=label;head.append(th)}
 return t.createTBody();
}
function action(cell,title,fn){
 const b=document.createElement("button");b.textContent=title;b.onclick=fn;cell.append(b)
}
function fresh(){return staff.filter(p=>p.status==="Active").map(p=>({id:p.id,full:p.full,target:p.hours*2,shifts:Array(14).fill("")}))}
function render(){
 const body=table("people",["Name","Position","Start date","Hours / week","Status",""]);
 for(const p of staff){
  const row=body.insertRow();
  for(const k of ["full","role","hire","hours","status"])row.insertCell().textContent=p[k];
  action(row.insertCell(),"Edit",()=>{
   if(draft&&!confirm("Discard unfinished employee edits?"))return;
   editing=p.id;for(const k of ["full","role","hire","hours","status"])form.elements[k].value=p[k];
   $("apply").textContent="Update employee";form.elements.full.focus()
  })
 }
 $("planning").querySelector("h2").textContent=day+" to "+iso(date(day,13));
 if(!plan.length){$("grid").textContent="No employees in this period. Add active employees under Staff records before saving a new schedule.";return}
 const grid=table("grid",["Day",...plan.map(p=>p.full)]);
 const rows=[];
 for(let i=0;i<20;i++){
  const row=grid.insertRow();rows.push(row);
  const k=i>7?i-1:i;
  const title=({7:"Week 1 hours",15:"Week 2 hours",16:"Scheduled hours",17:"Scheduled shifts",18:"Contract hours",19:"Difference"})[i];
  if(title)row.className="total";
  row.insertCell().textContent=title||date(day,k).toLocaleDateString("en-CA",{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"})
 }
 for(const p of plan){
  const cells=rows.map(row=>row.insertCell());
  function totals(){
   const mins=p.shifts.map(duration),sum=a=>a.reduce((a,b)=>a+b,0)/60;
   [sum(mins.slice(0,7)),sum(mins.slice(7)),sum(mins),mins.filter(Boolean).length,p.target,sum(mins)-p.target].forEach((v,i)=>cells[[7,15,16,17,18,19][i]].textContent=fmt(v))
  }
  p.shifts.forEach((value,i)=>{
   const input=document.createElement("input"),j=i+(i>=7?1:0);
   input.value=value;input.maxLength=15;input.autocomplete="off";
   input.setAttribute("aria-label",p.full+" "+rows[j].cells[0].textContent);
   function mark(){const m=duration(input.value);input.className=isNaN(m)?"bad":m&&m!==480?"adjusted":""}
   input.oninput=()=>{p.shifts[i]=input.value;mark();totals();change()};
   cells[j].append(input);mark()
  });totals()
 }
}
$("sync").onclick=()=>{
 if(draft){tab(true);msg("Apply or cancel your employee edits first.");return}
 const next=fresh();
 if(!confirm("Update names and contract targets for this period? Active employees will be added. Inactive employees with shifts will remain."))return;
 for(const a of next)a.shifts=plan.find(b=>b.id===a.id)?.shifts||a.shifts;
 if(!next.length&&version&&!plan.some(a=>a.shifts.some(Boolean))){msg("Keep at least one employee on a saved schedule.");return}
 plan=next.concat(plan.filter(a=>a.shifts.some(Boolean)&&!next.some(b=>b.id===a.id)));
 change();render()
};
function tab(records){
 $("records").hidden=!records;$("planning").hidden=records;
 $("directory").setAttribute("aria-pressed",String(records));$("schedule").setAttribute("aria-pressed",String(!records))
}
$("directory").onclick=()=>tab(true);$("schedule").onclick=()=>tab(false);
form.oninput=()=>{draft=true;msg("Apply employee edits before saving.")};
form.onreset=()=>{editing=null;draft=false;$("apply").textContent="Add employee";msg(dirty?"Unsaved changes":"Ready")};
form.onsubmit=e=>{
 e.preventDefault();
 const p=Object.fromEntries(new FormData(form));p.hours=Number(p.hours);p.full=p.full.trim();p.id=editing||crypto.randomUUID();
 if(editing)staff[staff.findIndex(a=>a.id===editing)]=p;else staff.push(p);
 if(!version){
  const next=fresh();
  if(plan.some(a=>!next.some(b=>a.id===b.id)&&a.shifts.some(Boolean))&&!confirm("Remove this employee’s shifts from this unsaved schedule?")){
   p.status="Active";form.elements.status.value="Active";change();render();return
  }
  for(const a of next)a.shifts=plan.find(b=>b.id===a.id)?.shifts||a.shifts;
  plan=next
 }
 form.reset();change();render()
};
function active(n){return session===n&&owner&&auth.currentUser?.uid===owner&&auth.currentUser.email==="admin@kbrh.local"}
async function load(key){
 if(!key||((dirty||draft)&&!confirm("Discard unsaved changes?"))){$("start").value=day;return}
 const n=session;root.disabled=true;msg("Loading records…");
 try{
  const [a,b]=await Promise.all([ref("directory"),ref(key)].map(r=>r.get({source:"server"})));
  if(!active(n))return;
  staff=a.data()?.staff||[];rev=a.data()?.rev||0;version=b.data()?.rev||0;
  plan=b.data()?.plan||fresh();day=key;$("start").value=day;
  dirty=false;form.reset();render();root.hidden=false;tab(!staff.length&&!plan.length);
  msg(version?"Saved schedule":"New period • Check the first day before saving.")
 }catch{if(active(n)){$("start").value=day||key;msg("Unable to open this period. Check your connection and HRIS permissions.")}}
 finally{if(active(n))root.disabled=false}
}
$("save").onclick=async()=>{
 const n=session;if(!active(n))return;
 if(draft){tab(true);msg("Apply or cancel the employee edits first.");return}
 if(plan.some(p=>p.shifts.some(v=>isNaN(duration(v))))){tab(false);msg("Correct the red shifts before saving. Use different start and end times.");return}
 root.disabled=true;msg("Saving…");
 const a=ref("directory"),b=ref(day);
 try{
  await db.runTransaction(async tx=>{
   const x=await tx.get(a),y=await tx.get(b);
   if(!active(n)||rev!==(x.data()?.rev||0)||version!==(y.data()?.rev||0))throw Error("conflict");
   const meta={updatedBy:owner,updatedAt:firebase.firestore.FieldValue.serverTimestamp()};
   tx.set(a,{staff,rev:rev+1,...meta});
   if(plan.length)tx.set(b,{plan,rev:version+1,...meta})
  });
  if(active(n)){rev++;if(plan.length)version++;dirty=false;msg("Saved • "+day)}
 }catch(e){if(active(n))msg(e.message==="conflict"?"Another session saved changes. Copy your edits before reloading.":"Save failed. Your edits are still here. Please retry.")}
 finally{if(active(n))root.disabled=false}
};
$("start").onchange=e=>load(e.target.value);
$("prev").onclick=()=>load(iso(date(day,-14)));$("next").onclick=()=>load(iso(date(day,14)));
$("print").onclick=()=>window.print();
window.clearHR=()=>{
 session++;owner=null;root.hidden=true;staff=[];plan=[];dirty=false;form.reset();$("grid").replaceChildren();$("people").replaceChildren();msg("Checking account access…")
};
window.startHR=user=>{
 if(user.email!=="admin@kbrh.local")return;
 owner=user.uid;const now=new Date();now.setMinutes(now.getMinutes()-now.getTimezoneOffset());
 load(iso(date(iso(now),-((now.getUTCDay()+6)%7))))
};
addEventListener("beforeunload",e=>{if(dirty||draft){e.preventDefault();e.returnValue=true}});
addEventListener("pagehide",window.clearHR);
addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
auth.onAuthStateChanged(u=>{if(!u||u.uid!==owner||u.email!=="admin@kbrh.local")window.clearHR()});
requireLogin();
})();
