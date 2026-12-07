const {DatabaseSync}=require("node:sqlite");
const {localDatabasePath,createApi}=require("../server/api.cjs");
const {ensurePreviewAccounts}=require("./demo-doctors.cjs");

function preparePaymentDemo(){
  if(process.env.MEDCARE_PAYMENT_MODE!=="simulation")throw Error("Payment simulation mode required");
  ensurePreviewAccounts();
  const db=new DatabaseSync(localDatabasePath());
  const api=createApi(db);
  try{
    db.exec("BEGIN IMMEDIATE");
    db.prepare("INSERT OR IGNORE INTO visit_fees(doctor,amount) VALUES('chau',150000)").run();
    const shift=db.prepare("INSERT OR IGNORE INTO agreed_work_periods VALUES('chau',?,'08:00','16:00')");
    for(let day=0;day<7;day++)shift.run(day);
    // Recover future demo bookings auto-confirmed by the old payment flow.
    db.prepare(`UPDATE appointments AS a SET status='pending' WHERE a.status='confirmed'
      AND unixepoch(a.date||'T'||a.time||':00+07:00')*1000>?
      AND EXISTS(SELECT 1 FROM payments p WHERE p.appointment=a.id AND p.ref LIKE 'demo-%' AND p.state='paid')
      AND NOT EXISTS(SELECT 1 FROM scheduling_events e WHERE e.target=a.id AND e.action IN ('confirm','start','propose'))
      AND NOT EXISTS(SELECT 1 FROM visit_results r WHERE r.appointment=a.id)`).run(Date.now());
    db.exec("COMMIT");
  }finally{api.close()}
}

function startPaymentDemo(){
  process.env.MEDCARE_PAYMENT_MODE="simulation";
  process.env.PORT=process.env.PORT || "3002";
  process.env.MEDCARE_BIND_HOST=process.env.MEDCARE_BIND_HOST || "127.0.0.1";
  preparePaymentDemo();
  require("../server/start.cjs");
}
if(require.main===module)startPaymentDemo();
module.exports={preparePaymentDemo,startPaymentDemo};
