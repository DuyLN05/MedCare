const {DatabaseSync}=require("node:sqlite");
const {localDatabasePath,createApi}=require("../server/api.cjs");
const {ensurePreviewAccounts}=require("./demo-doctors.cjs");

function preparePaymentDemo(){
  if(process.env.MEDCARE_PAYMENT_MODE!=="simulation")throw Error("Payment simulation mode required");
  ensurePreviewAccounts();
  const db=new DatabaseSync(localDatabasePath());
  const api=createApi(db);
  try{
    if(process.env.MEDCARE_SEED_DEMO_SHIFTS==="0")return;
    db.exec("BEGIN IMMEDIATE");
    const shift=db.prepare("INSERT OR IGNORE INTO agreed_work_periods VALUES('chau',?,'08:00','16:00')");
    for(let day=0;day<7;day++)shift.run(day);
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
