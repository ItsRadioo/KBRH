"use strict";
window.KBRHCerts=(()=>{
 const types=["First Aid","CPR","First Aid + CPR"];
 const date=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Toronto"}).format(new Date());
 function category(x){
  if(x.cert)return x.cert;
  const aid=/\bfirst[ -]?aid\b/i.test(x.title),cpr=/\bcpr\b/i.test(x.title);
  return aid&&cpr?types[2]:aid?types[0]:cpr?types[1]:""
 }
 function list(staff,training,now=date()){
  return staff.filter(p=>p.status!=="Inactive").map(p=>{
   if(p.firstAidCprExempt===true)return {p,type:types[2],days:null,state:"Exempt",exempt:true,warning:false};
   const latest=types.slice(0,2).map(type=>{
   const records=training.filter(x=>x.person===p.id&&[type,types[2]].includes(category(x))&&(!x.date||x.date<=now));
   return records.sort((a,b)=>(b.due||"").localeCompare(a.due||"")||(b.date||"").localeCompare(a.date||""))[0];
   }).filter(Boolean);
   const conflict=latest.length===2&&latest[0].due!==latest[1].due;
   const record=latest.sort((a,b)=>(a.due||"9999").localeCompare(b.due||"9999"))[0];
   const days=record?.due?(Date.parse(record.due)-Date.parse(now))/86400000:null;
   const state=!record?"Missing":days===null?"Expiry unknown":days<0?"Expired":days===0?"Due today":days<=60?"Due in "+days+(days===1?" day":" days"):"Current";
   return {p,type:types[2],record,days,state:conflict?state+" · Review dates":state,conflict,warning:days!==null&&days<=60}
  })
 }
 function alerts(rows){return [...new Map(rows.filter(r=>r.warning).map(r=>[r.record.id,r])).values()]}
 return {types,date,category,list,alerts}
})();
