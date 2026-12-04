window.KBRH_WAITLIST_DEMO = true;
const demoUser = {uid:"demo-staff",email:"intake@kbrh.local",displayName:"Demo Staff"};
const auth = {currentUser:demoUser,onAuthStateChanged(callback){queueMicrotask(() => callback(demoUser));}};
const currentStaffName = () => demoUser.displayName;
const getCurrentStaffIdentity = async () => ({uid:demoUser.uid,email:demoUser.email,name:demoUser.displayName});
const isKbrhAccountManager = () => true;
const isKbrhAdmin = () => true;
const firebase = {firestore:{Timestamp:{fromDate:date => date}}};
const db = {collection:() => ({
  add:async () => {},
  doc:() => ({get:async () => ({exists:false,data:() => ({})})})
})};

const demoToday = KBRHDates.today();
const demoApplicants = [
  ["Alex","Sample","N/A","Call In"],
  ["Jordan","Demo","Offer Given","Call In"],
  ["Morgan","Example","Incarcerated",""],
  ["Taylor","Sample","N/A","Late Call"],
  ["Casey","Demo","N/A","No Call"],
  ["Riley","Example","N/A",""]
];
let demoState = normalizeAppState({
  waitlist: demoApplicants.map(([firstName,lastName,status,call],index) => ({
    id:"demo-"+index, firstName,lastName,status,dob:"1990-05-16",contact:"705-555-01"+String(index).padStart(2,"0"),
    city:"Sault Ste. Marie",dateApplied:demoToday,waitlistPosition:index+1,
    archived:index===5,archivedAt:index===5 ? new Date().toISOString() : "",
    archiveReason:index===5 ? "Applicant withdrew" : "",
    notes:[],callInHistory:call ? [{id:"call-"+index,status:call,createdAt:new Date().toISOString()}] : []
  })),
  roster:[{id:"demo-roster",firstName:"Taylor",lastName:"Sample",dob:"1990-05-16",entryDate:demoToday,archived:true}],
  transferHistory:[]
});
const demoListeners = new Set();
function kbrhStateRef() {
  return {get:async () => ({exists:true,data:() => structuredClone(demoState)})};
}
loadAppState = async () => structuredClone(demoState);
listenToAppState = callback => {
  demoListeners.add(callback);
  queueMicrotask(() => { if (demoListeners.has(callback)) callback(structuredClone(demoState)); });
  return () => demoListeners.delete(callback);
};
saveAppState = async patch => {
  demoState = {...demoState,...structuredClone(patch)};
  for (const callback of demoListeners) queueMicrotask(() => callback(structuredClone(demoState)));
  return true;
};
async function kbrhEditAppState(edit) {
  const patch = await edit(structuredClone(demoState));
  if (patch) await saveAppState(patch);
}
async function kbrhPermanentlyDeleteApplicant(id) {
  await saveAppState({waitlist:demoState.waitlist.filter(item => item.id !== id)});
}
async function kbrhReviewWeeklyNoCalls() { return {entries:[]}; }
window.kbrhRunRecentResidentEligibilityCheck = async () => ({expired:0});
