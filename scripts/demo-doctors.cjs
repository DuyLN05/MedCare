const {DatabaseSync}=require("node:sqlite");
const {randomUUID,randomBytes,scryptSync}=require("node:crypto");
const {accounts,rotateDoctorPassword}=require("../server/accounts.cjs");
const {localDatabasePath}=require("../server/api.cjs");
const catalog=require("../shared/catalog.json");

const profiles=[
 {doctor:"chau",email:"hoanggia@example.test",password:"medcare-local-demo"},
 {doctor:"anh",email:"ducanh@example.test",password:"ducanh123"}
];
const assistant = {name:"Trợ lý lịch khám", email:"troly@example.test", password:"troly1234", doctor:null, assistantFor:"chau"};
const patient = { name: "Bệnh nhân thử nghiệm", email: "benhnhan@example.test", password: "benhnhan123", doctor: null };

function provisionProfiles(db, selected, keepExisting = false){
 accounts(db);
 db.exec("BEGIN IMMEDIATE");
 try{
   for(const profile of selected){
     const existing=db.prepare("SELECT a.id,d.doctor FROM accounts a LEFT JOIN doctor_accounts d ON a.id=d.account WHERE a.email=?").get(profile.email);
     if(existing && (keepExisting || existing.doctor===profile.doctor))continue;
     if(existing||db.prepare("SELECT 1 FROM doctor_accounts WHERE doctor=?").get(profile.doctor)){
       if(keepExisting)continue;
       throw new Error("Email hoặc hồ sơ bác sĩ đã được liên kết: "+profile.email);
     }
     const id=randomUUID(),salt=randomBytes(16).toString("hex");
     const name=profile.name ?? catalog.find(d=>d.id===profile.doctor).name;
     db.prepare("INSERT INTO accounts(id,name,email,salt,verifier) VALUES(?,?,?,?,?)").run(id,name,profile.email,salt,scryptSync(profile.password,salt,64).toString("hex"));
     if(profile.assistantFor){
       db.prepare("INSERT INTO assistant_accounts VALUES(?)").run(id);
       db.prepare("INSERT INTO assistant_assignments VALUES(?,?,1)").run(id,profile.assistantFor);
     }
     if(profile.doctor) db.prepare("INSERT INTO doctor_accounts(account,doctor) VALUES(?,?)").run(id,profile.doctor);
   }
   db.exec("COMMIT");
 }catch(e){db.exec("ROLLBACK");throw e}
 rotateDoctorPassword(db,process.env.MEDCARE_CHAU_PASSWORD_ROTATION);
}
function ensurePreviewAccounts(){
 const db=new DatabaseSync(localDatabasePath());
 try{
   provisionProfiles(db, [patient, assistant, ...profiles], true);
 }finally{db.close()}
}
function provisionDemoDoctors(db){
 provisionProfiles(db, [assistant, ...profiles]);
}
if(require.main===module){
 const db=new DatabaseSync(localDatabasePath());
 const selected = process.argv.includes("--patient") ? [patient, assistant, ...profiles] : profiles;
 try{provisionProfiles(db, selected);console.log("Tài khoản thử: "+selected.map(d=>d.email).join(", "))}finally{db.close()}
}
module.exports={ensurePreviewAccounts,provisionDemoDoctors,profiles,assistant};
