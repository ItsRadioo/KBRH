"use strict";
(()=>{
const $=s=>document.getElementById(s), authorized=new Set(["admin@kbrh.local","executivedirector@kbrh.local"]), ref=k=>db.collection("kbrhHRIS").doc(k);
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const iso=d=>d.toISOString().slice(0,10),today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Toronto"}).format(new Date()),add=(s,n)=>iso(new Date(Date.parse(s+"T12:00Z")+n*86400000));
function offset(day,anchor){return ((Date.parse(day)-Date.parse(anchor))/86400000%14+14)%14}
let first=add(today,-offset(today,"2026-12-27"));
const menus={home:"Overview",directory:"Employees",candidates:"Recruitment",compensation:"Compensation",schedule:"Scheduling",attendance:"Attendance",leave:"Leave requests",banks:"Leave balances",certs:"First Aid & CPR",training:"Training",reviews:"Performance",discipline:"Discipline",tasks:"Onboarding & exits",documents:"Documents",reports:"Reports",history:"Activity"};
// Field definitions: key, caption, type or options.
const requiredName=key=>key==="firstName"||key==="lastName";
const who=["person","Employee","person"],notes=["notes","Notes","textarea"],date=["date","Date","date"],due=["due","Due date","date"],hours=["hours","Hours","number"],type=["type","Leave type",["Vacation","Sick","Personal","Other"]],title=["title","Title"],state=["status","Status",["Open","In progress","Completed"]];
const names=[["firstName","First name"],["lastName","Last name"],["preferredName","Preferred name"]];
const named=k=>k==="directory"||k==="candidates";
const display=p=>p.preferredName&&p.lastName?p.preferredName+" "+p.lastName:p.full;
const schema={
 candidates:[...names,["role","Position"],["date","Application date","date"],["status","Stage",["Applied","Screening","Interview","Offer","Hired","Withdrawn","Closed"]],["email","Email","email"],["phone","Phone","tel"],["due","Next action date","date"],notes],
 compensation:[who,["date","Effective date","date"],["type","Pay basis",["Hourly","Annual salary"]],["rate","Rate (CAD)","money"],["reason","Reason"],notes],
 directory:[...names,["role","Position"],["status","Status",["Active","On leave","Inactive"]],["hours","Weekly contract hours","number"],["hire","Start date","date"],["employment","Employment",["Full-time","Part-time","Casual","Contract"]],["email","Work email","email"],["phone","Phone","tel"],["manager","Supervisor","text"],["term","Employment duration",[["","Choose duration"],"Ongoing","End date set"]],["end","End date","date"],["emergency","Emergency contact and phone","text"],["scheduleFormat","Staff schedule time format",[["","Compact (7~3)"],["ampm","Show AM/PM (7am~3pm)"]]],notes],
 attendance:[who,date,["type","Attendance",["Present","Late","Absent","Left early","Excused"]],["hours","Actual hours","number"],notes],
 leave:[who,["date","First day","date"],["end","Last day","date"],type,hours,["status","Decision",["Pending","Approved","Declined","Cancelled"]],notes],
 banks:[who,["year","Year","year"],type,["hours","Available allocation incl. carryover","number"],notes],
 training:[who,["cert","Certification",["First Aid","CPR","First Aid + CPR","Other"]],title,["date","Completed","date"],["due","Expiry","date"],["provider","Provider","text"],notes],
 reviews:[who,title,due,state,["goals","Goals and follow-up","textarea"],notes],
 discipline:[who,date,["type","Action",["Coaching","Verbal warning","Written warning","Suspension","Other"]],state,["due","Follow-up","date"],["summary","Record of discussion","textarea"],notes],
 tasks:[who,["type","Process",["Onboarding","Offboarding","Other"]],title,due,state,["assigned","Assigned to","text"],notes],
 documents:[who,title,["type","Category",["Agreement","Policy acknowledgement","Certificate","Other"]],["due","Expiry","date"],["link","Restricted HTTPS document link","url"],notes]
};
const keys=Object.keys(schema),data={},revs={},num=x=>+Number(x).toFixed(2),name=id=>data.directory.find(p=>p.id===id)?.full||"Unknown employee";
let page="home",uid="",epoch=0,busy=false,dirty=false,plan=[],version=0,filtered=[],audit=[];
// Template column order. Keep name labels out of the public source.
// Numeric keys are for matching only, not employee identifiers.
const templateOrder=new Map([[3076076,0],[3023030675,1],[2998658,2],[101932895,3],[100891058,4],[3181261,5],[106557964,6],[2286824138,7],[3089501,8],[34370860,9],[3433544,10],[94623726,11],[3492967,12],[3478738959,13]]);
function staffOrder(rows){
 const ranks=new Map(data.directory.map(p=>[p.id,rank(p)]));
 function rank(p){
  for(const label of [p.preferredName,p.firstName,p.full?.trim().split(/\s+/)[0]]){
   if(!label)continue;
   let key=0;
   for(const c of label.trim().toLowerCase())key=(31*key+c.codePointAt(0))>>>0;
   if(templateOrder.has(key))return templateOrder.get(key)
  }
  return templateOrder.size
 }
 const position=p=>p.shifts?(ranks.get(p.id)??rank(p)):rank(p);
 return [...rows].sort((a,b)=>position(a)-position(b))
}
const active=()=>data.directory.filter(p=>p.status==="Active");
function safe(){return uid&&auth.currentUser?.uid===uid&&authorized.has(auth.currentUser.email)}
function guard(){return !dirty||confirm("Discard unsaved changes?")}
function notify(s){$("alert").textContent=s}
function reset(){
 epoch++;rotation=null;neighbours=[];$("app").inert=false;$("dialog").inert=false;uid="";dirty=false;busy=false;plan=[];filtered=[];audit=[];page="home";
 for(const k of keys)data[k]=[];
 $("dialog").close();$("dialog").replaceChildren();$("view").replaceChildren();$("app").hidden=true;$("gate").hidden=false;$("fields").hidden=true;$("login").reset();notify("")
}
function read(k,s){let d=s.data()||{};revs[k]=d.rev||0;return d[k==="directory"?"staff":"items"]||[]}
async function fetchAll(user){
 reset();const token=epoch;
 if(!user){$("notice").textContent="Sign in with the authorized KBRH account.";$("fields").hidden=false;return}
 if(!authorized.has(user.email)){$("notice").textContent="Access denied. This account cannot open human resources.";return}
 $("notice").textContent="Loading private records…";
 try{
 const profile=(await db.collection("kbrh").doc("staffProfiles").get({source:"server"})).data()||{};
 const p=profile.profiles?.[user.uid]||profile[user.uid];
 if(p?.active===false||p?.mustChangePassword)throw Error();
 const ids=[...keys,"history"],snaps=await Promise.all(ids.map(k=>ref(k).get({source:"server"})));
 if(token!==epoch)return;
 uid=user.uid;if(!safe())return;
 keys.forEach((k,i)=>data[k]=read(k,snaps[i]));data.directory=staffOrder(data.directory);audit=read("history",snaps.at(-1));
 $("gate").hidden=true;$("app").hidden=false;go(location.hash==="#certs"?"certs":"home")
 }catch{if(token===epoch)$("notice").textContent="Access unavailable. Check your CMS account and connection, then reload."}
}
$("login").onsubmit=async e=>{
 e.preventDefault();const f=e.target.elements;
 const email=f.email.value.trim().toLowerCase();if(!authorized.has(email)){$("notice").textContent="Access denied.";return}
 try{await auth.signInWithEmailAndPassword(email,f.password.value)}catch{$("notice").textContent="Sign-in failed. Check your credentials."}finally{f.password.value=""}
};
$("logout").onclick=()=>{if(guard())auth.signOut()};
$("today").textContent=today;
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}};
addEventListener("pagehide",reset);addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
async function write(k,items,action,record){
 if(!safe()||busy)return;
 const token=epoch,expected=k===first?version:revs[k],r=ref(k),log=ref("history");
 const entry={time:new Date().toISOString(),actor:auth.currentUser.email,action,area:menus[k]||"Schedule "+k,record};
 busy=true;$("app").inert=true;$("dialog").inert=true;
 try{
 const updated=await db.runTransaction(async tx=>{
 const snap=await tx.get(r),past=await tx.get(log);
 if(token!==epoch||!safe()||(snap.data()?.rev||0)!==expected)throw Error("conflict");
 const history=[entry,...(past.data()?.items||[])].slice(0,500);
 const meta={updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:uid};
 tx.set(r,{[k===first?"plan":k==="directory"?"staff":"items"]:items,rev:expected+1,...meta},{merge:true});
 tx.set(log,{items:history,...meta});return history
 });
 if(token!==epoch||!safe())return;
 audit=updated;dirty=false;$("dialog").close();
 if(k===first){version++;plan=items;drawSchedule()}else{data[k]=k==="directory"?staffOrder(items):items;revs[k]++;certBadge();if(page==="certs")certificationPage();else records()}
 notify("Saved successfully.")
 }catch(err){if(token===epoch){const message=err.message==="conflict"?"Another session changed this record. Reload before trying again.":"Save failed. Check your connection and record size.";
 if($("dialog").open)$("error").textContent=message;else notify(message)}}
 finally{if(token===epoch){busy=false;$("app").inert=false;$("dialog").inert=false}}
}
const btn=(label,id,primary=false)=>'<button id="'+id+'" class="'+(primary?'primary':'')+'">'+esc(label)+'</button>';
function table(labels,rows){return '<div class="box"><table><thead><tr>'+labels.map(x=>'<th>'+esc(x)+'</th>').join("")+'</tr></thead><tbody class="recordRows">'+(rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join("")+'</tr>').join("")||'<tr><td colspan="'+labels.length+'">No matching records.</td></tr>')+'</tbody></table></div>'}
const stats=items=>'<div class="stats">'+items.map(([label,value])=>'<article>'+esc(label)+'<b>'+esc(value)+'</b></article>').join("")+'</div>';
const sum=(rows,k="hours")=>num(rows.reduce((s,x)=>s+Number(x[k]||0),0));
const certs=window.KBRHCerts;
function certRows(){return certs.list(data.directory,data.training)}
function certBadge(){
 const link=document.querySelector('[data-page="certs"]');
 const count=certs.alerts(certRows()).length;
 if(link)link.textContent=menus.certs+(count?" ("+count+")":"")
}
function certificationPage(){
 const rows=certRows().sort((a,b)=>(a.days??-Infinity)-(b.days??-Infinity));
 const alerts=certs.alerts(rows),missing=rows.filter(r=>!r.exempt&&r.days===null).length;
 $("view").innerHTML='<div class="row"><h1>First Aid &amp; CPR</h1>'+btn("Add certificate","newCert",true)+'</div>'+
 stats([["Expired certificates",alerts.filter(r=>r.days<0).length],["Due within 60 days",alerts.filter(r=>r.days>=0).length],["Missing or undated",missing],["Exempt",rows.filter(r=>r.exempt).length]])+
 '<p>Each employee has one combined First Aid and CPR renewal date. If dates differ, the earlier expiry is shown. Renewals preserve previous records in Training.</p>'+
 '<div class="tools"><input id="certFind" type="search" placeholder="Search staff" aria-label="Search staff"><select id="certFilter" aria-label="Certificate status"><option>All</option><option>Due or expired</option><option>Missing or undated</option><option>Current</option><option>Review dates</option><option>Exempt</option></select>'+btn("Calendar reminders","calendar")+btn("Export CSV","certCsv")+btn("Training history","allTraining")+'</div>'+
 '<p>Import the calendar file for reminders 60, 30 and 7 days before expiry and on the expiry date. Only upcoming dates are included. Events omit employee names. Replace old reminders after a renewal.</p><div id="certTable"></div>';
 const open=(item)=>edit(item,"training");
 $("newCert").onclick=()=>open({cert:certs.types[2],title:certs.types[2]});
 $("allTraining").onclick=()=>go("training");
 $("calendar").onclick=()=>certCalendar(rows);
 function refresh(){
 const filter=$("certFilter").selectedIndex,q=$("certFind").value.toLowerCase();
 const subset=rows.filter(r=>[true,r.warning,!r.exempt&&r.days===null,r.state==="Current",r.conflict,r.exempt][filter]&&[r.p.full,r.p.preferredName,r.type].join(" ").toLowerCase().includes(q));
 const labels=["Employee","Completed","Provider","Expiry","Status"];
 const lines=subset.map(r=>[r.p.full,r.record?.date||"—",r.record?.provider||"—",r.record?.due||"—",r.state]);
 $("certTable").innerHTML=table([...labels,""],lines.map((line,i)=>{
 const r=subset[i],actions=r.exempt?"":r.record?'<button data-editcert="'+i+'">Edit</button> <button data-renew="'+i+'">Renew</button>':'<button data-renew="'+i+'">Add</button>';
 return [...line.slice(0,4).map(esc),'<span class="'+(r.days!==null&&r.days<=7?"bad":r.warning||r.conflict?"warn":"pill")+'">'+esc(r.state)+'</span>',actions+' <button data-exempt="'+i+'">'+(r.exempt?'Remove exemption':'Mark exempt')+'</button>']
 }));
 document.querySelectorAll("[data-exempt]").forEach(b=>b.onclick=()=>{
 const {p,exempt}=subset[b.dataset.exempt];
 if(!confirm((exempt?"Resume First Aid and CPR tracking for ":"Mark exempt from First Aid and CPR tracking for ")+p.full+"?"))return;
 write("directory",data.directory.map(x=>x.id===p.id?{...x,firstAidCprExempt:!exempt}:x),exempt?"Removed First Aid and CPR exemption":"Marked exempt from First Aid and CPR",p.id)
 });
 document.querySelectorAll("[data-editcert]").forEach(b=>b.onclick=()=>open(subset[b.dataset.editcert].record));
 document.querySelectorAll("[data-renew]").forEach(b=>b.onclick=()=>{
 const r=subset[b.dataset.renew],x=r.record,cert=certs.types[2];
 open({person:r.p.id,cert,title:x&&certs.category(x)===cert?x.title||cert:cert,provider:x?.provider||""})
 });
 $("certCsv").onclick=()=>csv([labels,...lines])
 }
 $("certFilter").onchange=$("certFind").oninput=refresh;refresh()
}
function certCalendar(rows){
 const now=certs.date(),dates=new Set();
 for(const {record} of rows){
 if(!record?.due)continue;
 for(const n of [60,30,7,0]){
 const dt=add(record.due,-n);
 if(dt>=now)dates.add(dt)
 }}
 if(!dates.size)return notify("No upcoming reminder dates. Add a certificate expiry first.");
 const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//KBRH//Certifications//EN"];
 const stamp=new Date().toISOString().replace(/[-:]|\.\d{3}/g,"");
 for(const d of [...dates].sort()){
 const day=d.replaceAll("-","");
 lines.push("BEGIN:VEVENT","UID:cert-review-"+day+"@kbrh.local","DTSTAMP:"+stamp,"DTSTART;VALUE=DATE:"+day,"DTEND;VALUE=DATE:"+add(d,1).replaceAll("-",""),"SUMMARY:KBRH - Review First Aid and CPR renewals","CLASS:PRIVATE","TRANSP:TRANSPARENT","BEGIN:VALARM","ACTION:DISPLAY","TRIGGER:PT9H","DESCRIPTION:Check KBRH certification tracker","END:VALARM","END:VEVENT")
 }
 lines.push("END:VCALENDAR","");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([lines.join("\r\n")],{type:"text/calendar"}));a.download="KBRH-certification-reminders.ics";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}

function overview(){
 const upcoming=["candidates","tasks","reviews","training","documents","discipline"].flatMap(k=>data[k].filter(x=>x.due&&(k!=="training"||!certs.types.includes(certs.category(x)))&&!["Completed","Hired","Withdrawn","Closed"].includes(x.status)&&x.due<=add(today,30)).map(x=>[x.due,x.full||name(x.person),menus[k],x.title||x.type||x.role,x.due<today?"Past due":"Due soon",k,x.id])).sort((a,b)=>a[0].localeCompare(b[0]));
 const pending=data.leave.filter(x=>x.status==="Pending");
 $("view").innerHTML='<div class="row"><h1>Workforce overview</h1>'+btn("Open schedule","open",true)+'</div>'+stats([["Active staff",active().length],["Weekly contract hours",sum(active())],["Pending requests",pending.length],["Due or overdue",upcoming.length]])+'<h2>Due within 30 days and overdue</h2>'+table(["Date","Employee","Area","Item","Status",""],upcoming.map(a=>[...a.slice(0,5).map(esc),'<button data-open="'+a[5]+'" data-id="'+esc(a[6])+'">View</button>']))+'<h2>Leave awaiting a decision</h2>'+table(["Employee","Type","Start","End","Hours",""],pending.map(x=>[...[name(x.person),x.type,x.date,x.end,x.hours].map(esc),'<button data-open="leave" data-id="'+esc(x.id)+'">Review</button>']));
 const due=certs.alerts(certRows()),expired=due.filter(r=>r.days<0).length;
 if(due.length){
 $("view").querySelector(".stats").insertAdjacentHTML("afterend",'<article class="warn"><h2>First Aid &amp; CPR renewals</h2><p>'+expired+' expired · '+(due.length-expired)+' due within 60 days</p>'+btn("Review certificates","reviewCert",true)+'</article>');
 $("reviewCert").onclick=()=>go("certs")
 }
 $("open").onclick=()=>go("schedule");
 document.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>{go(b.dataset.open);edit(data[page].find(x=>x.id===b.dataset.id))})
}
function options(list,val){return list.map(x=>{let [v,l]=Array.isArray(x)?x:[x,x];return '<option value="'+esc(v)+'" '+(v===val?'selected':'')+'>'+esc(l)+'</option>'}).join("")}
const people=()=>data.directory.map(p=>[p.id,display(p)+(p.role?" · "+p.role:"")]);
function balance(p,y,type,rows=data.leave){
 const match=x=>x.person===p&&x.type===type;
 const allocated=sum(data.banks.filter(x=>match(x)&&x.year==y));
 const used=sum(rows.filter(x=>match(x)&&x.date.startsWith(y)&&x.status==="Approved"));
 return [allocated,used,num(allocated-used)]
}
function records(){
 const k=page,fields=schema[k].filter(f=>!["textarea","url"].includes(f[2])).slice(0,named(k)?7:k==="leave"?6:5)
  .filter(([key])=>k!=="directory"||key!=="hours");
 const labels=fields.map(f=>f[1]);if(k==="banks")labels.push("Approved","Remaining");
 $("view").innerHTML='<div class="row"><h1>'+menus[k]+'</h1>'+btn(k==="directory"?"Add employee":"Add record","add",true)+'</div><div class="tools"><input type="search" id="find" placeholder="Search records" aria-label="Search records">'+btn("Export CSV","export")+btn("Print","print")+'</div><div id="list"></div>';
 function refresh(){
 const q=$("find").value.toLowerCase();
 filtered=data[k].map(x=>({x,row:fields.map(([key])=>key==="person"?(x.person?name(x.person):""):key==="firstName"&&!x.firstName&&x.full?x.full+" (legacy)":x[key]??"").concat(k==="banks"?balance(x.person,x.year,x.type).slice(1):[])})).filter(a=>a.row.join(" ").toLowerCase().includes(q));
 $("list").innerHTML=table([...labels,""],filtered.map(({row,x},i)=>[...row.map(esc),(k==="directory"?'<button data-file="'+i+'">File</button> ':"")+'<button data-edit="'+i+'">View / edit</button>']));
 document.querySelectorAll("[data-file]").forEach(b=>b.onclick=()=>employeeFile(filtered[b.dataset.file].x));
 document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>edit(filtered[b.dataset.edit].x))
 }
 $("find").oninput=refresh;$("add").onclick=()=>edit();$("export").onclick=()=>csv([labels,...filtered.map(a=>a.row)]);$("print").onclick=()=>print();refresh()
}
function employeeFile(p){
 const d=$("dialog");
 const sections=keys.filter(k=>schema[k].includes(who)).map(k=>{
 const entries=data[k].filter(x=>x.person===p.id);
 if(!entries.length)return "";
 return "<h2>"+menus[k]+"</h2>"+entries.map(x=>'<article>'+schema[k].slice(1).filter(([key])=>x[key]!==""&&x[key]!=null).map(([key,label])=>'<div><b>'+esc(label)+'</b> '+esc(x[key])+'</div>').join("")+'</article>').join("")
 }).join("");
 d.innerHTML='<div class="row"><h2>'+esc(p.full)+'</h2>'+btn("Close","closeFile")+'</div><article>'+schema.directory.filter(([key])=>p[key]!==""&&p[key]!=null).map(([key,label])=>'<div><b>'+esc(label)+'</b> '+esc(p[key])+'</div>').join("")+'</article>'+sections;
 d.oncancel=null;$("closeFile").onclick=()=>d.close();d.showModal();d.scrollTop=0
}
function edit(x={},k=page){
 const d=$("dialog");

 d.innerHTML='<form id="editor"><h2>'+menus[k]+' · '+(x.id?"Edit":"New")+'</h2><div class="form">'+schema[k].map(([key,label,t="text"])=>{
 const value=key==="cert"?certs.category(x):key==="term"&&x.end?"End date set":x[key]??(key==="status"&&k==="directory"?"Active":""),attr=' name="'+key+'" '+(requiredName(key)?'required ':''),opts=t==="person"?[["","Choose employee"],...people()]:Array.isArray(t)&&!Array.isArray(t[0])?[["","—"],...t]:t;
 let input=Array.isArray(opts)?'<select '+attr+'>'+options(opts,value)+'</select>':t==="textarea"?'<textarea rows="3" maxlength="2000" '+attr+'>'+esc(value)+'</textarea>':'<input '+attr+' type="'+(["year","money"].includes(t)?"number":t)+'" '+(t==="year"?'min="1900" max="2200"':t==="money"?'min="0.01" step="0.01"':t==="number"?'step="0.01" min="0" max="'+(k==="directory"?168:k==="attendance"?24:8784)+'"':'maxlength="400"')+' value="'+esc(value)+'">';
 if(t==="url"&&/^https:\/\//i.test(value))input+='<a href="'+esc(value)+'" target="_blank" rel="noopener noreferrer">Open document</a>';
 return '<label class="'+(["textarea","url"].includes(t)?"wide":"")+'">'+label+(requiredName(key)?' *':'')+input+'</label>'
 }).join("")+'</div><p id="error" class="error" role="alert"></p><footer><button type="button" id="cancel">Cancel</button><button class="primary">Save record</button></footer></form>';
 const form=$("editor");
 if(k==="training"){
 if(page==="certs"&&!x.id)form.elements.cert.parentElement.hidden=true;
 const field=form.elements.cert,caption=form.elements.title;
 field.onchange=()=>{if(!caption.value||certs.types.includes(caption.value))caption.value=field.value==="Other"?"":field.value}
 }
 if(named(k)){
 const hint=document.createElement("p");
 hint.textContent=(x.full&&!x.firstName?"Existing name: "+x.full+". ":"")+"Only first and last names are required. Leave preferred name blank to use the first name.";
 form.querySelector(".form").before(hint)
 }
 if(k==="directory"){
 const term=form.elements.term,end=form.elements.end;
 const toggle=()=>{end.disabled=term.value==="Ongoing";end.parentElement.hidden=end.disabled};
 term.onchange=toggle;toggle()
 }
 d.showModal();$("editor").oninput=()=>dirty=true;
 $("cancel").onclick=()=>{if(guard()){dirty=false;d.close()}};
 d.oncancel=e=>{if(busy||!guard())e.preventDefault();else dirty=false};
 $("editor").onsubmit=e=>{
 e.preventDefault();const item={...x,id:x.id||crypto.randomUUID()};
 for(const [key,,t] of schema[k]){
 if(k==="directory"&&key==="end"&&item.term==="Ongoing"){item.end="";continue}
 const v=e.target.elements[key].value.trim();
 if(!v&&requiredName(key))return fail("Enter a first and last name.");
 item[key]=v!==""&&["number","money"].includes(t)?Number(v):v
 }
 if(named(k))item.full=item.firstName+" "+item.lastName;
 function fail(m){$("error").textContent=m}
 const others=data[k].filter(a=>a.id!==item.id&&a.person===item.person);
 if(item.end&&item.end<(item.date||item.hire))return fail("End date must follow the start date.");
 if(item.link&&!/^https:\/\//i.test(item.link))return fail("Use an HTTPS link.");
 if(k==="training"&&item.due&&item.due<item.date)return fail("Expiry precedes completion.");
 if(k==="compensation"&&item.person&&item.date&&others.some(a=>a.date===item.date))return fail("Edit the existing rate for this effective date.");
 if(k==="attendance"&&item.person&&item.date&&others.some(a=>a.date===item.date))return fail("Edit the existing attendance entry for this day.");
 if(k==="banks"&&item.person&&item.year&&item.type&&others.some(a=>a.year===item.year&&a.type===item.type))return fail("Edit the existing allocation for this year and leave type.");
 if(k==="leave"){
 const y=item.date.slice(0,4);
 if(y&&item.end&&!item.end.startsWith(y))return fail("Split requests at year-end.");
 if(item.status==="Approved"&&item.person&&item.date&&item.end&&item.type&&item.hours){
 if(others.some(a=>a.status==="Approved"&&a.date<=item.end&&a.end>=item.date)&&!confirm("Approved leave already overlaps these dates. Continue?"))return;
 if(balance(item.person,y,item.type,[...others,item])[2]<0&&!confirm("This exceeds the recorded allocation. Approve anyway?"))return
 }}
 write(k,x.id?data[k].map(a=>a.id===x.id?item:a):[item,...data[k]],x.id?"Updated":"Created",item.id)
 }
}
function csv(rows){
 const content=rows.map(row=>row.map(v=>{let s=String(v??"");if(typeof v!=="number"&&/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(",")).join("\r\n");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",content],{type:"text/csv;charset=utf-8"}));a.download="KBRH-"+page+"-"+today+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function reports(){
 $("view").innerHTML='<h1>Workforce reports</h1><div class="tools"><label>From<input type="date" id="from" value="'+today.slice(0,8)+'01"></label><label>Through<input type="date" id="through" value="'+today+'"></label>'+btn("Export CSV","export")+btn("Print","print")+'</div><p>Attendance and approved leave are grouped by entry start date. Contract targets are current.</p><div id="results"></div>';
 function run(){
 const a=$("from").value,b=$("through").value,labels=["Employee","Weekly target","Actual hours","Late days","Absent days","Approved leave hours"];
 if(!a||!b||a>b){$("results").textContent="Choose a valid date range.";$("export").disabled=true;return}
 $("export").disabled=false;
 const rows=data.directory.map(p=>{
 const matches=x=>x.person===p.id&&x.date>=a&&x.date<=b,entries=data.attendance.filter(matches);
 return [p.full,p.hours,sum(entries),entries.filter(x=>x.type==="Late").length,entries.filter(x=>x.type==="Absent").length,sum(data.leave.filter(x=>matches(x)&&x.status==="Approved"))]
 });
 rows.push(["Total",...labels.slice(1).map((_,i)=>sum(rows,i+1))]);
 $("results").innerHTML=table(labels,rows.map(r=>r.map(esc)));$("export").onclick=()=>csv([labels,...rows])
 }
 $("from").onchange=$("through").onchange=run;$("print").onclick=()=>print();run()
}
// Unpadded legacy entries follow KBRH's three shifts. Padded HHMM is explicit.
function parseDay(value){
 const manual=value.trim().match(/^(\d{1,2}(?:\.\d{1,2})?)h$/i);
 if(manual)return +manual[1]>0&&+manual[1]<=24?[{hours:+manual[1]}]:null;
 const marker=/\s+k$/i.test(value.trim());
 if(marker)value=value.trim().slice(0,-1).trim();

 if(!value.trim()||/^(off|stat|vac)$/i.test(value.trim()))return [];
 const segments=[];
 for(const raw of value.split("/")){
 const m=raw.trim().match(/^(\d{1,2})(?::?([0-5]\d))?\s*([ap]m?)?\s*[-–—]\s*(\d{1,2})(?::?([0-5]\d))?\s*([ap]m?)?$/i);
 if(!m)return null;
 const h=+m[1],k=+m[4],a=m[3],b=m[6];
 if(h>23||k>23||!!a!==!!b||a&&(!h||!k||h>12||k>12))return null;
 const clock=(n,tag)=>tag?n%12+(/^p/i.test(tag)?12:0):n;
 let start=clock(h,a)*60+Number(m[2]||0),end=clock(k,b)*60+Number(m[5]||0);
 const legacy=!a&&h&&k&&h<=12&&k<=12&&!/\d{3}/.test(raw)&&!/^0/.test(m[1])&&!/^0/.test(m[4]);
 if(legacy){
 const minutes=(end-start+720)%720;
 if(!minutes)return null;
 if(h<6||h===11&&k>=6&&k<=10)start+=720;
 end=start+minutes
 }else{
 if(start===end)return null;
 if(end<start)end+=1440
 }
 segments.push({start,end,explicit:Boolean(a)})
 }
 if(marker)segments.at(-1).marker=" K";return segments.sort((x,y)=>x.start-y.start)
}
function clockLabel(minutes){
 const h=Math.floor(minutes/60)%24,m=minutes%60;
 return (h%12||12)+(m?":"+String(m).padStart(2,"0"):"")+(h<12?" AM":" PM")
}
function shiftText(parts){
 if(!parts)return "Check entry";
 return parts.map(s=>s.hours?s.hours+"h":clockLabel(s.start)+" – "+clockLabel(s.end)+(s.end>=1440?" (+1)":"")).join(" / ")||"OFF"
}
function staffTime(parts,personId){
 const show=data.directory.find(p=>p.id===personId)?.scheduleFormat==="ampm";
 return parts.map(part=>{
 const label=m=>{
 const [time,period]=clockLabel(m).split(" ");
 return time+(show||part.explicit?period.toLowerCase():"")
 };
 return part.hours?part.hours+"h":label(part.start)+"~"+label(part.end)+(part.marker||"")
 }).join(" / ")
}
let neighbours=[];
function inspectPerson(p){
 const days=p.shifts.map(parseDay),issues=days.map(()=>new Set()),segments=[];
 let invalid=false;
 function flag(i,msg,block=false){if(issues[i]){issues[i].add(msg);if(block)invalid=true}}
 function append(parts,i){
 if(!parts){flag(i,"Invalid shift",true);return}
 for(const s of parts){
 if(s.hours){
 flag(i,"Hours only. Check timing manually.");
 const day=add(first,i);
 if(data.leave.some(x=>x.person===p.id&&x.status==="Approved"&&x.date&&x.date<=day&&(x.end||x.date)>=day))flag(i,"Approved leave");
 continue
 }
 const start=i*1440+s.start,end=i*1440+s.end;
 segments.push({start,end,i});
 if(i>=0&&i<14){
 const from=add(first,i),through=add(first,Math.floor((end-1)/1440));
 if(data.leave.some(x=>x.person===p.id&&x.status==="Approved"&&x.date&&x.date<=through&&(x.end||x.date)>=from))flag(i,"Approved leave")
 }
 }
 }
 days.forEach(append);
 neighbours.forEach((rows,n)=>{
 const other=rows.find(x=>x.id===p.id);
 if(other)append(parseDay(other.shifts[n?0:13]),n?14:-1)
 });
 segments.sort((a,b)=>a.start-b.start);
 for(let j=1;j<segments.length;j++){
 const a=segments[j-1],b=segments[j],gap=b.start-a.end;
 if(gap<0){
 const reason=a.start===b.start&&a.end===b.end?"Duplicate shift":"Overlapping shifts";
 flag(a.i,reason,true);flag(b.i,reason,true)
 }else if(a.i!==b.i&&gap<660){
 const reason="Less than 11 hours between days ("+num(gap/60)+" h)";
 flag(a.i,reason);flag(b.i,reason)
 }
 }
 const mins=days.map(parts=>parts?parts.reduce((v,s)=>v+(s.hours?s.hours*60:s.end-s.start),0):NaN);
 const total=xs=>xs.reduce((a,b)=>a+b,0)/60,hours=total(mins);
 const totals=[total(mins.slice(0,7)),total(mins.slice(7)),hours,days.reduce((n,x)=>n+(x?.length||0),0),p.target,p.target==null?null:hours-p.target];
 return {days,issues,mins,invalid,totals}
}
let rotation=null;
function readRotation(doc){
 try{
 const parsed=JSON.parse(doc.data()?.template);
 if(!Number.isFinite(Date.parse(parsed.anchor))||!Array.isArray(parsed.rows))return null;
 return parsed
 }catch{return null}
}
function fillRotation(rows){
 if(!rotation)return 0;
 let filled=0;
 const staffIds=new Set(active().map(p=>p.id));
 for(const p of rows){
 const source=rotation.rows.find(r=>r.id===p.id);
 if(!source||!staffIds.has(p.id))continue;
 for(let i=0;i<14;i++){
 if(p.shifts[i].trim())continue;
 const date=add(first,i),index=offset(date,rotation.anchor);
 const original=date===add(rotation.anchor,index);
 const entry=(original?source.exceptions?.[index]:undefined)??source.shifts[index];
 if(!entry)continue;
 const pieces=parseDay(entry);
 const through=pieces?.some(x=>x.end>1440)?add(date,1):date;
 if(data.leave.some(x=>x.person===p.id&&x.status==="Approved"&&x.date&&x.date<=through&&(x.end||x.date)>=date))continue;
 p.shifts[i]=entry;filled++
 }
 }
 return filled
}
function fresh(){return active().map(p=>({id:p.id,full:display(p),target:p.hours===""||p.hours==null?null:p.hours*2,shifts:Array(14).fill("")}))}
async function schedule(day){
 if(!day||!guard())return;
 const token=epoch;dirty=false;busy=true;$("view").textContent="Loading schedule…";
 try{
 const [snap,previous,next,pattern]=await Promise.all([day,add(day,-14),add(day,14),"rotation14"].map(d=>ref(d).get({source:"server"})));
 if(token!==epoch||!safe())return;
 neighbours=[previous.data()?.plan||[],next.data()?.plan||[]];first=day;plan=snap.data()?.plan||fresh();version=snap.data()?.rev||0;
 rotation=readRotation(pattern);
 const filled=snap.data()?.plan?0:fillRotation(plan);
 drawSchedule();
 notify(!rotation?"Rotation unavailable. Saved schedules remain accessible.":filled?filled+" entries filled from the rotation. Review and save this draft.":"")
 }catch{if(token===epoch)$("view").textContent="Schedule unavailable. Check your connection and reopen Scheduling."}
 finally{if(token===epoch)busy=false}
}
function scheduleName(row){
 const person=data.directory.find(p=>p.id===row.id);
 return person?.preferredName?.trim()||person?.firstName?.trim()||(person?.full||row.full||"").trim().split(/\s+/)[0]||"Staff"
}
function drawSchedule(){
 plan=staffOrder(plan);
 const dates=Array.from({length:14},(_,i)=>add(first,i)),fmt=d=>new Date(d+"T12:00Z").toLocaleDateString("en-CA",{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"});
 $("view").innerHTML='<div class="row"><h1>Two-week schedule</h1>'+btn("Save schedule","save",true)+'</div><div class="tools">'+btn("Previous","prev")+'<input aria-label="First day" type="date" id="first" value="'+first+'">'+btn("Next","next")+btn("Sync employees","sync")+btn("Fill blank shifts","fillRotation")+btn("Generate staff schedule","preview")+btn("Print","print")+btn("Export CSV","export")+'</div><h2>'+first+' — '+dates[13]+(version?" · Saved period":" · New period")+'</h2><p>Use 0700-1500 or 0700-1100/1500-1900 for split shifts. Leave days off blank or enter OFF, VAC or STAT. These codes add no scheduled hours. Check the AM/PM preview under shorthand entries. Type 11a-3p to show AM/PM for a shift. Set the default in Employees. (+1) in the editor means next day. Amber indicates a day other than 8 hours.</p><div id="warnings" role="status"></div><div id="sheet" class="shift"></div><div id="staff" hidden></div>';
 $("prev").onclick=()=>schedule(add(first,-14));$("next").onclick=()=>schedule(add(first,14));$("first").onchange=e=>{let d=e.target.value;e.target.value=first;schedule(d)};

 $("fillRotation").disabled=!rotation||!plan.length;
 $("fillRotation").onclick=()=>{
 const filled=fillRotation(plan);
 if(filled){dirty=true;drawSchedule()}
 notify(filled?filled+" blank entries filled. Review and save changes.":"No eligible blanks to fill.")
 };
 $("sync").onclick=()=>{
 if(!confirm("Refresh names and contract hours for this period? Inactive staff with shifts will remain."))return;
 const next=fresh();
 fillRotation(next);next.forEach(p=>p.shifts=plan.find(x=>x.id===p.id)?.shifts||p.shifts);
 plan=next.concat(plan.filter(p=>p.shifts.some(Boolean)&&!next.some(x=>x.id===p.id)));dirty=true;drawSchedule();notify("Unsaved changes.")
 };
 $("save").onclick=()=>{
 if(!plan.length)return notify("Add active employees and sync first.");
 if(checks.some(x=>x.invalid))return notify("Correct invalid shifts before saving.");
 if($("warnings").textContent&&!confirm("Review the scheduling warnings. Save anyway?"))return;
 write(first,plan,version?"Updated":"Created",first)
 };
 if(!plan.length){$("sheet").textContent="Add an active employee in Employees to begin.";for(const id of ["save","print","export","preview"])$(id).disabled=true;return}
 const labels=["Day",...plan.map(scheduleName)],datesAndTotals=[...dates.slice(0,7),"Week 1 hours",...dates.slice(7),"Week 2 hours","Scheduled hours","Shifts","Contract hours","Difference"];
 const rows=datesAndTotals.map((d,j)=>[dates.includes(d)?fmt(d):d,...plan.map((p,c)=>{
 const i=dates.indexOf(d);
 return i<0?"":'<input maxlength="180" data-i="'+i+'" data-c="'+c+'" autocomplete="off" aria-label="'+esc(labels[c+1]+" "+d)+'" value="'+esc(p.shifts[i])+'"><small></small>'
 })]);
 $("sheet").innerHTML=table(labels,rows);
 const cells=$("sheet").querySelector("tbody").rows;
 const checks=[];
 function calc(c){
 const p=plan[c],check=checks[c]=inspectPerson(p);
 check.totals.forEach((v,i)=>{
 const tr=cells[[7,15,16,17,18,19][i]];tr.className="sum";tr.cells[c+1].textContent=v==null?"—":check.invalid&&i!==4?"Check":num(v)
 });
 check.days.forEach((parts,i)=>{
 const el=cells[i+(i>=7?1:0)].cells[c+1].querySelector("input");
 const m=check.mins[i],problems=[...check.issues[i]];
 el.className=problems.length?"bad":m&&m!==480?"warn":"";
 el.title=[shiftText(parts),...problems].join("\n");
 el.nextElementSibling.textContent=parts?.length?shiftText(parts):""
 })
 }
 function update(){
 const warnings=[];
 checks.forEach(({issues,totals,invalid},c)=>{
 const who=labels[c+1];
 issues.forEach((set,i)=>{if(set.size)warnings.push(who+" · "+fmt(dates[i])+" · "+[...set].join(", "))});
 if(!invalid&&totals[5]>0)warnings.push(who+" · "+num(totals[5])+" hours over contract")
 });
 $("warnings").textContent=warnings.join("\n");
 $("staff").hidden=true;$("staff").replaceChildren();$("preview").textContent="Generate staff schedule";
 $("sheet").hidden=false;
 const invalid=checks.some(x=>x.invalid);
 for(const id of ["print","export","preview","save"])$(id).disabled=invalid;
 if(invalid)return;
 const dayDate=dates.map(d=>{
 const dt=new Date(d+"T12:00Z");
 return [["SUN","MON","TUE","WED","THU","FRI","SAT"][dt.getUTCDay()],dt.getUTCDate()+"-"+["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][dt.getUTCMonth()]]
 });
 const title=[0,13].map(i=>dayDate[i][1].split("-").reverse().join(" ").toUpperCase()).join(" - ");
 const notice="*This Schedule is Subject to Change";
 const header=["","",...labels.slice(1)];
 const weeks=[0,1].map(w=>{
 const rows=Array.from({length:7},(_,j)=>{
 const i=w*7+j;
 return [...dayDate[i],...checks.map((check,c)=>{
 const entry=plan[c].shifts[i].trim();
 return check.days[i].length?staffTime(check.days[i],plan[c].id):entry.toUpperCase()
 })]
 });
 return rows
 });
 $("export").onclick=()=>csv([[title],header,...weeks[0],[],header,...weeks[1],[],[notice]]);
 function generate(){
 const pages=[];
 for(let start=2;start<header.length;start+=14){
 const group=row=>[...row.slice(0,2),...row.slice(start,start+14)];
 const cell=v=>{
 const text=String(v);
 if(!text.includes("~"))return esc(text);
 if(text.includes(" / "))return '<span class="splitShift"><span style="--chars:'+text.length+'">'+esc(text)+'</span></span>';
 return '<span class="segment">'+esc(text).replace("~","~<wbr>")+'</span>'
 };
 const render=rows=>'<table><thead><tr>'+group(header).map(v=>'<th scope="col">'+esc(v)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+group(row).map(v=>'<td>'+cell(v)+'</td>').join("")+'</tr>').join("")+'</tbody></table>';
 pages.push('<section><h2>'+title+'</h2>'+weeks.map(render).join("")+'<p>'+notice+'</p></section>')
 }
 $("staff").innerHTML=pages.join("")
 }
 $("preview").onclick=()=>{
 const show=$("staff").hidden;

 $("staff").hidden=!show;$("sheet").hidden=show;
 $("preview").textContent=show?"Return to editor":"Generate staff schedule"
 };
 generate();$("print").onclick=()=>print();
 }
 $("sheet").querySelectorAll("input").forEach(el=>{
 const i=+el.dataset.i,c=+el.dataset.c;
 el.oninput=()=>{plan[c].shifts[i]=el.value;calc(c);update();dirty=true;notify("Unsaved schedule changes.")}
 });
 plan.forEach((_,i)=>calc(i));update()
}
function go(k){
 if(!safe()||busy||!guard())return;
 dirty=false;page=k;notify("");
 $("nav").innerHTML=Object.entries(menus).map(([id,title])=>'<button data-page="'+id+'" class="'+(id===k?"on":"")+'">'+title+'</button>').join("");
 $("nav").querySelectorAll("button").forEach(b=>b.onclick=()=>go(b.dataset.page));
 certBadge();
 if(k==="home")overview();
 else if(k==="certs")certificationPage();
 else if(k==="schedule")schedule(first);
 else if(k==="reports")reports();
 else if(k==="history")$("view").innerHTML='<h1>Recent activity</h1><p>Latest 500 saved changes by authorized HR users. Times shown in Toronto.</p>'+table(["Time","Account","Area","Action","Record"],audit.map(a=>[new Date(a.time).toLocaleString("en-CA",{timeZone:"America/Toronto"}),a.actor||"—",a.area,a.action,data.directory.find(p=>p.id===a.record)?.full||a.record].map(esc)));
 else records()
}
auth.setPersistence(firebase.auth.Auth.Persistence.SESSION).then(()=>auth.onAuthStateChanged(fetchAll)).catch(()=>$("notice").textContent="Session unavailable. Enable browser storage and reload.");
})();
