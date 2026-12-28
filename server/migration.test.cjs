const test=require("node:test");
const assert=require("node:assert/strict");
const {DatabaseSync}=require("node:sqlite");
const {mkdtempSync,rmSync}=require("node:fs");
const {tmpdir}=require("node:os");
const {join}=require("node:path");
const {createApi}=require("./api.cjs");
const {provisionDemoDoctors}=require("../scripts/demo-doctors.cjs");
const {seedVisits}=require("../scripts/workflow-demo.cjs");

test("upgrade preserves historical results, unexamined bookings and repeated demo setup",t=>{
  const dir=mkdtempSync(join(tmpdir(),"medcare-migrate-"));
  const filename=join(dir,"demo.sqlite"),db=new DatabaseSync(filename);
  t.after(()=>{db.close();rmSync(dir,{recursive:true})});
  db.exec(`CREATE TABLE appointments(id TEXT PRIMARY KEY,owner TEXT NOT NULL,doctor TEXT NOT NULL,date TEXT NOT NULL,
    time TEXT NOT NULL,member TEXT NOT NULL,status TEXT NOT NULL,request TEXT NOT NULL, UNIQUE(owner,request));
    CREATE UNIQUE INDEX active_doctor_slot ON appointments(doctor,date,time) WHERE status IN ('pending','confirmed');
    CREATE TABLE visit_results(appointment TEXT PRIMARY KEY,summary TEXT NOT NULL,prescription TEXT NOT NULL);
    INSERT INTO appointments VALUES('old','demo','chau','2025-10-01','08:00','self','confirmed','old');
    INSERT INTO appointments VALUES('arrival','demo','chau','2025-10-01','09:00','self','checked_in','arrival');
    INSERT INTO appointments VALUES('exam','demo','chau','2025-10-01','08:30','self','confirmed','exam');
    INSERT INTO visit_results VALUES('exam','Kết quả cũ','Đơn thuốc cũ');`);
  for(let i=0;i<2;i++){
    createApi(filename).close();
    const backup=new DatabaseSync(filename+".before-roster.sqlite",{readOnly:true});
    try{assert.equal(backup.prepare("SELECT prescription FROM visit_results WHERE appointment='exam'").get().prescription,"Đơn thuốc cũ")}finally{backup.close()}
    provisionDemoDoctors(db);
    db.prepare("INSERT OR IGNORE INTO accounts VALUES('demo','benhnhan@example.test','Bệnh nhân','','')").run();
    seedVisits(db);
    assert.deepEqual(db.prepare("SELECT status FROM clinic_visits WHERE id IN ('exam','old') ORDER BY id").all().map(v=>v.status),["completed","confirmed"]);
    assert.deepEqual(db.prepare("SELECT id,queueNumber FROM clinic_visits WHERE date='2025-10-01' ORDER BY queueNumber").all()
      .map(v=>[v.id,v.queueNumber]),[["old",1],["arrival",2],["exam",3]]);
    assert.equal(db.prepare("SELECT prescription FROM visit_results WHERE appointment='exam'").get().prescription,"Đơn thuốc cũ");
    assert.equal(db.prepare("SELECT status FROM appointments WHERE id=\'arrival\'").get().status,"confirmed");
    assert.equal(db.prepare("SELECT count(*) AS n FROM appointments").get().n,9);
    assert.deepEqual(db.prepare("SELECT email,specialty FROM assistant_specialties JOIN accounts ON accounts.id=account ORDER BY specialty").all().map(v=>[v.email,v.specialty]),[["trolytoan@xample.test","Nội tổng quát"],["troly@example.test","Tim mạch"]]);
  }
});

test("open legacy checkout returns to review; paid history and new deadlines survive restart",t=>{
  const dir=mkdtempSync(join(tmpdir(),"medcare-deposit-upgrade-")),file=join(dir,"legacy.sqlite");
  t.after(()=>rmSync(dir,{recursive:true}));
  const db=new DatabaseSync(file);
  try{
    db.exec(`CREATE TABLE appointments(id TEXT PRIMARY KEY,owner TEXT,doctor TEXT,date TEXT,time TEXT,member TEXT,status TEXT,request TEXT,UNIQUE(owner,request));
      CREATE TABLE payments(appointment TEXT PRIMARY KEY,ref TEXT UNIQUE NOT NULL,amount INTEGER NOT NULL,state TEXT NOT NULL,
        created INTEGER NOT NULL,expires INTEGER NOT NULL,gatewayNo TEXT UNIQUE,refundRequest TEXT,eligible INTEGER NOT NULL DEFAULT 0);
      INSERT INTO appointments VALUES('old-open','patient','chau','2099-01-01','08:00','self','awaiting_payment','a');
      INSERT INTO appointments VALUES('old-paid','patient','chau','2099-01-01','08:30','self','confirmed','b');
      INSERT INTO payments VALUES('old-open','demo-original-open',150000,'processing',1,2,NULL,NULL,0);
      INSERT INTO payments VALUES('old-paid','demo-original-paid',125000,'paid',1,2,NULL,NULL,0);`);
    createApi(file).close();
    assert.equal(db.prepare("SELECT status FROM appointments WHERE id='old-open'").get().status,"pending");
    assert.equal(db.prepare("SELECT state FROM payments WHERE ref='demo-original-open'").get().state,"cancelled");
    assert.equal(db.prepare("SELECT amount FROM deposit_orders WHERE appointment='old-paid'").get().amount,125000);
    const expires=Date.now()+900000;
    db.prepare("UPDATE deposit_orders SET expires=? WHERE appointment='old-open'").run(expires);
    db.exec("UPDATE appointments SET status='awaiting_payment' WHERE id='old-open'");
    createApi(file).close();
    assert.equal(db.prepare("SELECT status FROM appointments WHERE id='old-open'").get().status,"awaiting_payment");
    assert.equal(db.prepare("SELECT expires FROM deposit_orders WHERE appointment='old-open'").get().expires,expires);
    assert.equal(db.prepare("SELECT count(*) AS n FROM payments").get().n,2);
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
  }finally{db.close()}
});
