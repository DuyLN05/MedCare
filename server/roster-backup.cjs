const fs=require("node:fs");
const {randomUUID}=require("node:crypto");

// VACUUM INTO includes committed WAL pages; publish the backup only once it is complete.
function backupBeforeRoster(db,filename){
  if(typeof filename!=="string" || filename===":memory:")return;
  const has=name=>db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  if(!has("appointments"))return;
  const hasRoster=has("roster_requests");
  if(hasRoster&&db.prepare("SELECT sql FROM sqlite_master WHERE name='roster_requests'").get().sql.includes("'evening'"))return;
  const backup=filename+(hasRoster?".before-duty-shifts.sqlite":".before-roster.sqlite");
  if(fs.existsSync(backup))return;
  const temp=backup+"."+randomUUID()+".tmp";
  try{
    db.prepare("VACUUM INTO ?").run(temp);
    fs.chmodSync(temp,0o600);
    try{fs.linkSync(temp,backup)}catch(e){if(e.code!=="EEXIST")throw e}
  }finally{if(fs.existsSync(temp))fs.unlinkSync(temp)}
}
module.exports={backupBeforeRoster};
