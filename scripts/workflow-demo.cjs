const {DatabaseSync}=require("node:sqlite");
const {createApi,dateKey,localDatabasePath}=require("../server/api.cjs");
const {ensurePreviewAccounts}=require("./demo-doctors.cjs");
const {times}=require("../server/working-hours.cjs");

function seedVisits(db) {
  const patient=db.prepare("SELECT id FROM accounts WHERE email='benhnhan@example.test'").get();
  if(!patient)throw new Error("Chưa tạo bệnh nhân thử.");
  const samples=[
    ["pending","chau",1],["confirmed","chau",0],["in_progress","chau",0],
    ["absent","chau",-1],["completed","chau",-2],["pending","anh",1],
  ];
  db.exec("BEGIN IMMEDIATE");
  try {
    for(const [status,doctor,offset] of samples){
      const id="workflow-"+doctor+"-"+status;
      if(db.prepare("SELECT 1 FROM appointments WHERE id=?").get(id))continue;
      const date=dateKey(offset);
      const time=times.find(hour=>!db.prepare(`SELECT 1 FROM appointments WHERE date=? AND time=?
        AND (doctor=? OR (owner=? AND member='self')) AND status IN ('pending','confirmed','in_progress')`).get(date,hour,doctor,patient.id)
        && !db.prepare("SELECT 1 FROM closed_hours WHERE doctor=? AND date=? AND time=?").get(doctor,date,hour));
      if(!time)throw new Error("Không đủ giờ trống để tạo lịch mẫu.");
      db.prepare("INSERT INTO appointments VALUES(?,?,?,?,?,'self',?,?)")
        .run(id,patient.id,doctor,date,time,status==="completed"?"in_progress":status,id);
      if(status==="completed")db.prepare("INSERT INTO visit_results VALUES(?,?,?)").run(id,"Kết quả khám minh họa.","Đơn thuốc minh họa.");
    }
    db.exec("COMMIT");
  } catch(e){db.exec("ROLLBACK");throw e;}
}
if(require.main===module){
  if(!process.env.MEDCARE_DATA_DIR)throw new Error("Đặt MEDCARE_DATA_DIR tới thư mục demo riêng.");
  ensurePreviewAccounts();
  const filename=localDatabasePath();
  createApi(filename).close();
  const db=new DatabaseSync(filename);
  try{seedVisits(db);console.log("Đã chuẩn bị lịch mẫu trong "+filename)}finally{db.close()}
}
module.exports={seedVisits};
