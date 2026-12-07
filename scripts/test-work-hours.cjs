// Isolated test fixtures only. Never invoked by the application.
const {DatabaseSync}=require("node:sqlite");
const {createApi}=require("../server/api.cjs");
function allowTestHours(db){
  const write=db.prepare("INSERT OR IGNORE INTO agreed_work_periods VALUES(?,?,?,?)");
  for(const {id} of require("../shared/catalog.json"))for(let day=0;day<7;day++)write.run(id,day,"08:00","16:00");
}
function fixtureApi(){
  const db=new DatabaseSync(":memory:"),api=createApi(db);
  allowTestHours(db);return api;
}
function fileFixture(filename){
  const db=new DatabaseSync(filename);
  try{createApi(db);allowTestHours(db)}finally{db.close()}
}
module.exports={fixtureApi,allowTestHours,fileFixture};
