const {DatabaseSync}=require("node:sqlite");
const {randomUUID,randomBytes,scryptSync}=require("node:crypto");
const {accounts}=require("../server/accounts.cjs");
const {localDatabasePath}=require("../server/api.cjs");
const catalog=require("../shared/catalog.json");

const profiles=[
 {doctor:"chau",email:"minhchau@example.test",password:"minhchau123"},
 {doctor:"anh",email:"ducanh@example.test",password:"ducanh123"}
];
function provisionDemoDoctors(db){
 accounts(db);
 db.exec("BEGIN IMMEDIATE");
 try{
   for(const profile of profiles){
     const existing=db.prepare("SELECT a.id,d.doctor FROM accounts a LEFT JOIN doctor_accounts d ON a.id=d.account WHERE a.email=?").get(profile.email);
     if(existing?.doctor===profile.doctor)continue;
     if(existing||db.prepare("SELECT 1 FROM doctor_accounts WHERE doctor=?").get(profile.doctor))throw new Error("Email hoặc hồ sơ bác sĩ đã được liên kết: "+profile.email);
     const id=randomUUID(),salt=randomBytes(16).toString("hex");
     const name=catalog.find(d=>d.id===profile.doctor).name;
     db.prepare("INSERT INTO accounts(id,name,email,salt,verifier) VALUES(?,?,?,?,?)").run(id,name,profile.email,salt,scryptSync(profile.password,salt,64).toString("hex"));
     db.prepare("INSERT INTO doctor_accounts(account,doctor) VALUES(?,?)").run(id,profile.doctor);
   }
   db.exec("COMMIT");
 }catch(e){db.exec("ROLLBACK");throw e}
}
if(require.main===module){
 const db=new DatabaseSync(localDatabasePath());
 try{provisionDemoDoctors(db);console.log("Đã kiểm tra tài khoản bác sĩ mẫu: "+profiles.map(d=>d.email).join(", "))}finally{db.close()}
}
module.exports={provisionDemoDoctors,profiles};
