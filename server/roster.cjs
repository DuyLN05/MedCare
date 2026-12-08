const {times}=require("./working-hours.cjs");
const wards={evening:{start:"17:00",end:"22:00"},night:{start:"22:00",end:"06:00"}};
const shifts=["am","pm",...Object.keys(wards)];
const ward=shift=>Object.hasOwn(wards,shift);
const hoursOf=shift=>ward(shift)?[wards[shift].start]:times.filter(t=>(t<"12:00"?"am":"pm")===shift);
const shiftOf=time=>time==="17:00"?"evening":time==="22:00"?"night":time<"12:00"?"am":"pm";
const shiftEnd=(date,shift)=>Date.parse(date+"T"+(ward(shift)?wards[shift].end:shift==="am"?"11:00":"16:30")+":00+07:00")+(shift==="night"?86400000:0);
const weekday=date=>new Date(date+"T12:00:00Z").getUTCDay();
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
async function read(req){
  let size=0;const chunks=[];
  for await(const chunk of req){size+=chunk.length;if(size>16384)fail(413,"Dữ liệu quá dài.");chunks.push(chunk)}
  try{return JSON.parse(Buffer.concat(chunks).toString())||{}}catch{fail(400,"Dữ liệu không hợp lệ.")}
}
function roster(db,{directory,periods,dateKey,validDate}){
  db.exec(`PRAGMA busy_timeout=5000;
    BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS staffing_rules(specialty TEXT NOT NULL, weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
      shift TEXT NOT NULL CHECK(shift IN ('am','pm','evening','night')),minimum INTEGER NOT NULL CHECK(minimum>=1),target INTEGER,active INTEGER NOT NULL CHECK(active IN (0,1)),PRIMARY KEY(specialty,weekday,shift));
    CREATE TABLE IF NOT EXISTS roster_requests(id INTEGER PRIMARY KEY,doctor TEXT NOT NULL,date TEXT NOT NULL,shift TEXT NOT NULL CHECK(shift IN ('am','pm','evening','night')),
      kind TEXT NOT NULL CHECK(kind IN ('work','leave','swap','urgent')),reason TEXT NOT NULL,status TEXT NOT NULL,
      actor TEXT,decided TEXT,feedback TEXT NOT NULL DEFAULT '',created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      replacement TEXT,consent TEXT,token TEXT NOT NULL, UNIQUE(doctor,token,date,shift));
    CREATE UNIQUE INDEX IF NOT EXISTS pending_roster_cell ON roster_requests(doctor,date,shift) WHERE status IN ('pending','ready','coordination');
    CREATE INDEX IF NOT EXISTS roster_range ON roster_requests(date,shift,doctor);
    CREATE TABLE IF NOT EXISTS roster_overrides(doctor TEXT NOT NULL,date TEXT NOT NULL,shift TEXT NOT NULL,working INTEGER NOT NULL CHECK(working IN (0,1)),
      request INTEGER NOT NULL REFERENCES roster_requests(id),PRIMARY KEY(doctor,date,shift));
    CREATE INDEX IF NOT EXISTS roster_override_day ON roster_overrides(date,shift);
    COMMIT;`);
  transaction(()=>{
    const fields=new Set(db.prepare("PRAGMA table_info(roster_requests)").all().map(c=>c.name));
    for(const column of ["returnDate","returnShift","coverActor","sourceConsent"])if(!fields.has(column))db.exec("ALTER TABLE roster_requests ADD COLUMN "+column+" TEXT");
  });
  transaction(()=>{
    const old=db.prepare("SELECT sql FROM sqlite_master WHERE name='roster_requests'").get().sql;
    if(old.includes("'evening'"))return;
    // Rebuild the referencing table in the same transaction, keeping row IDs and indexes.
    const tables=["staffing_rules","roster_requests","roster_overrides"];
    const definitions=tables.map(name=>db.prepare("SELECT sql FROM sqlite_master WHERE name=?").get(name).sql);
    const indexes=db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name IN ('staffing_rules','roster_requests','roster_overrides') AND sql IS NOT NULL").all();
    for(const name of tables)db.exec("CREATE TEMP TABLE copy_"+name+" AS SELECT * FROM "+name);
    for(const name of [...tables].reverse())db.exec("DROP TABLE "+name);
    tables.forEach((name,i)=>{
      db.exec(definitions[i].replace("shift IN ('am','pm')","shift IN ('am','pm','evening','night')"));
      db.exec("INSERT INTO "+name+" SELECT * FROM copy_"+name+"; DROP TABLE temp.copy_"+name);
    });
    for(const index of indexes)db.exec(index.sql);
  });
  const stmt=new Map();
  function sql(q){if(!stmt.has(q))stmt.set(q,db.prepare(q));return stmt.get(q)}
  function transaction(fn,write=true){db.exec(write?"BEGIN IMMEDIATE":"BEGIN");try{const value=fn();db.exec("COMMIT");return value}catch(e){db.exec("ROLLBACK");throw e}}
  function event(actor,action,target){sql("INSERT INTO scheduling_events(actor,action,target) VALUES(?,?,?)").run(actor,"roster-"+action,String(target))}
  function agreed(id,date,time){return !!sql("SELECT 1 FROM agreed_work_periods WHERE doctor=? AND weekday=? AND first_slot<=? AND last_slot>=?").get(id,weekday(date),time,time)}
  function official(id,date,time){
    const shift=shiftOf(time);
    const override=sql("SELECT working FROM roster_overrides WHERE doctor=? AND date=? AND shift=?").get(id,date,shift);
    return override?!!override.working:!ward(shift)&&agreed(id,date,time);
  }
  function free(id,date,time){
    const shift=shiftOf(time);
    if(ward(shift)){
      if(sql("SELECT 1 FROM roster_requests WHERE doctor=? AND date=? AND shift=? AND kind='urgent' AND status IN ('pending','coordination','ready')").get(id,date,shift))return false;
      const endDate=shift==="night"?new Date(Date.parse(date)+86400000).toISOString().slice(0,10):date;
      return !sql("SELECT 1 FROM busy_periods WHERE doctor=? AND withdrawn=0 AND date BETWEEN ? AND ? AND date||startTime < ? AND date||endTime > ?").get(id,date,endDate,endDate+wards[shift].end,date+time);
    }
    return !periods.blocks(id,date)(time) && !sql("SELECT 1 FROM closed_hours WHERE doctor=? AND date=? AND time=?").get(id,date,time)}
  function minimum(spec,date,shift){return sql("SELECT minimum FROM staffing_rules WHERE specialty=? AND weekday=? AND shift=? AND active=1").get(spec,weekday(date),shift)?.minimum??1}
  function staffing(spec,date,shift,doctors,exclude,include=[]){
    const team=doctors.filter(d=>d.specialty===spec && d.id!==exclude);
    return Math.min(...hoursOf(shift).map(time=>team.filter(d=>(include.includes(d.id)||official(d.id,date,time)) && free(d.id,date,time)).length));
  }
  function coverage(id,date){
    const doctors=directory.list(),spec=doctors.find(d=>d.id===id)?.specialty;
    if(!spec)return ()=>false;
    const eligible=new Map(["am","pm"].map(shift=>{
      const rule=sql("SELECT minimum FROM staffing_rules WHERE specialty=? AND weekday=? AND shift=? AND active=1").get(spec,weekday(date),shift);
      return [shift,!rule||staffing(spec,date,shift,doctors)>=rule.minimum];
    }));
    return time=>times.includes(time) && eligible.get(time<"12:00"?"am":"pm") && official(id,date,time) && doctors.filter(d=>d.specialty===spec && official(d.id,date,time) && free(d.id,date,time)).length>=minimum(spec,date,time<"12:00"?"am":"pm");
  }
  const open=["pending","coordination","ready"];
  function future(date,shift,ongoing=false){
    return (validDate(date)||(ongoing&&shift==="night"&&date===dateKey(-1))) && shifts.includes(shift) && Date.now()<(ongoing?shiftEnd(date,shift):Date.parse(date+"T"+hoursOf(shift)[0]+":00+07:00"));
  }
  function candidates(r,doctors){
    const spec=doctors.find(d=>d.id===r.doctor)?.specialty;
    const hours=hoursOf(r.shift);
    return doctors.filter(d=>d.id!==r.doctor && d.specialty===spec &&
      sql("SELECT 1 FROM doctor_accounts WHERE doctor=?").get(d.id) &&
      !sql("SELECT 1 FROM roster_requests WHERE doctor=? AND date=? AND shift=? AND (status IN ('pending','coordination','ready') OR (kind<>'work' AND status='approved'))").get(d.id,r.date,r.shift) &&
      hours.every(t=>!official(d.id,r.date,t) && free(d.id,r.date,t)) &&
      !sql("SELECT 1 FROM appointments WHERE doctor=? AND date=? AND time BETWEEN ? AND ? AND status IN ('awaiting_payment','pending','confirmed','in_progress')").get(d.id,r.date,hours[0],hours.at(-1)));
  }
  function mark(r,status,actor,feedback){
    sql("UPDATE roster_requests SET status=?,actor=?,decided=CURRENT_TIMESTAMP,feedback=? WHERE id=?").run(status,actor,feedback,r.id);
    event(actor,status,r.id);
  }
  function publish(id,r,working){sql("INSERT INTO roster_overrides VALUES(?,?,?,?,?) ON CONFLICT(doctor,date,shift) DO UPDATE SET working=excluded.working,request=excluded.request").run(id,r.date,r.shift,working,r.id)}
  function canExchange(r,who){
    if(!who || !future(r.returnDate,r.returnShift) || (r.date===r.returnDate&&r.shift===r.returnShift))return false;
    const hours=hoursOf(r.returnShift);
    return hours.every(t=>official(who,r.returnDate,t)&&!official(r.doctor,r.returnDate,t)&&free(r.doctor,r.returnDate,t))
      && !sql("SELECT 1 FROM appointments WHERE doctor=? AND date=? AND time BETWEEN ? AND ? AND status IN ('awaiting_payment','pending','confirmed','in_progress')").get(r.doctor,r.returnDate,hours[0],hours.at(-1))
      && !sql("SELECT 1 FROM roster_requests WHERE doctor IN (?,?) AND date=? AND shift=? AND status IN ('pending','coordination','ready')").get(who,r.doctor,r.returnDate,r.returnShift);
  }
  function urgentPreview(id,date,shift){
    if(!future(date,shift,true)||!hoursOf(shift).some(t=>official(id,date,t)))fail(409,"Chọn ca chính thức chưa kết thúc.");
    if(ward(shift))return {date,shift,pending:0,confirmed:0,nearest:null,version:"duty-"+date+"-"+shift};
    const interval={date,startTime:hoursOf(shift)[0],endTime:shift==="am"?"11:00":"16:30"};
    const {summary}=periods.preview(id,interval,{workTimes:()=>hoursOf(shift)},Date.now());
    return {date,shift,pending:summary.pending,confirmed:summary.confirmed,nearest:summary.nearest?.time??null,version:summary.version};
  }
  function submit(id,b,actor){
    if(!["work","swap","urgent"].includes(b.kind)||!Array.isArray(b.cells)||!b.cells.length||b.cells.length>124||
       typeof b.token!=="string"||!/^[-\w]{8,80}$/.test(b.token)||typeof b.reason!=="string"||b.reason.length>500||(b.kind!=="work"&&!b.reason.trim()))fail(400,"Kiểm tra ca làm và lý do yêu cầu.");
    if(new Set(b.cells.map(c=>c?.date+"|"+c?.shift)).size!==b.cells.length)fail(409,"Danh sách có ca trùng.");
    const sameBatch=sql("SELECT date,shift FROM roster_requests WHERE doctor=? AND token=?").all(id,b.token);
    if(sameBatch.length && (sameBatch.length!==b.cells.length||sameBatch.some(c=>!b.cells.some(x=>x?.date===c.date&&x.shift===c.shift))))fail(409,"Mã yêu cầu đã dùng cho nhóm ca khác.");
    for(const cell of b.cells){
      const {date,shift}=cell||{};
      if(!future(date,shift,b.kind==="urgent"))fail(400,"Ca đã bắt đầu hoặc ngoài thời hạn đăng ký 30 ngày.");
      const old=sql("SELECT * FROM roster_requests WHERE doctor=? AND token=? AND date=? AND shift=?").get(id,b.token,date,shift);
      if(old){if(old.kind!==b.kind||old.reason!==b.reason.trim()||(b.kind==="swap"&&(old.returnDate!==b.returnDate||old.returnShift!==b.returnShift)))fail(409,"Mã yêu cầu đã sử dụng.");continue}
      const outstanding=sql("SELECT * FROM roster_requests WHERE doctor=? AND date=? AND shift=? AND status IN ('pending','ready','coordination')").get(id,date,shift);
      if(outstanding){
        if(b.kind==="urgent"&&["leave","swap"].includes(outstanding.kind))mark(outstanding,"cancelled",actor,"Đã thay bằng yêu cầu bận đột xuất.");
        else fail(409,"Đã có yêu cầu chờ xử lý trong ca này.");
      }
      if(b.kind==="work"&&hoursOf(shift).some(t=>!free(id,date,t)))fail(409,"Ca có giờ bận hoặc đã bị khóa.");
      const working=hoursOf(shift).some(t=>official(id,date,t));
      if(working===(b.kind==="work"))fail(409,working?"Ca đã có lịch chính thức.":"Ca chưa có lịch làm việc chính thức.");
      const r={doctor:id,date,shift,returnDate:b.returnDate,returnShift:b.returnShift};
      if(b.kind==="swap"&&(b.cells.length!==1||!canExchange(r,b.replacement)))fail(409,"Chọn một ca muốn đổi và một ca chính thức của đồng nghiệp để làm bù.");
      if(b.kind==="swap"&&!candidates(r,directory.list()).some(d=>d.id===b.replacement))fail(409,"Bác sĩ thay thế không phù hợp hoặc đang có lịch.");
      const result=sql("INSERT INTO roster_requests(doctor,date,shift,kind,reason,status,token,replacement,consent) VALUES(?,?,?,?,?,'pending',?,?,?)").run(id,date,shift,b.kind,b.reason.trim(),b.token,b.kind==="swap"?b.replacement:null,b.kind==="swap"?"pending":null);
      if(b.kind==="swap")sql("UPDATE roster_requests SET returnDate=?,returnShift=? WHERE id=?").run(b.returnDate,b.returnShift,result.lastInsertRowid);
      event(actor,"submit",result.lastInsertRowid);
      if(b.kind==="urgent"){
        const startTime=hoursOf(shift)[0],endTime=shift==="am"?"11:00":"16:30";
        const interval={date,startTime,endTime,reason:b.reason,request:"roster-urgent-"+result.lastInsertRowid};
        const practice={workTimes:()=>hoursOf(shift)};
        const impact=Array.isArray(b.impacts)&&b.impacts.find(c=>c?.date===date&&c.shift===shift);
        if(!impact||impact.version!==urgentPreview(id,date,shift).version)fail(409,"Lịch hẹn đã thay đổi. Hãy xem lại tác động trước khi báo khẩn.");
        if(!ward(shift))periods.save(id,{...interval,version:impact.version,confirmUrgent:true},practice,actor,sql("INSERT INTO scheduling_events(actor,action,target) VALUES(?,?,?)"));
      }
    }
  }
  function decide(r,b,scope,actor){
    if(!open.includes(r.status)||!future(r.date,r.shift,true))fail(409,"Yêu cầu đã xử lý hoặc ca đã kết thúc.");
    const note=b.feedback??"";
    if(typeof note!=="string"||note.length>500)fail(400,"Lý do tối đa 500 ký tự.");
    if(["rejected","adjust"].includes(b.action)){if(!note.trim())fail(400,"Vui lòng ghi lý do.");mark(r,b.action,actor,note.trim());return}
    const doctors=directory.list(),spec=doctors.find(d=>d.id===r.doctor)?.specialty;
    if(!spec)fail(409,"Bác sĩ không còn hoạt động.");
    if(b.action==="inviteSwap"){
      if(r.kind!=="leave"||!candidates(r,doctors).some(d=>d.id===b.replacement)||!canExchange({...r,returnDate:b.returnDate,returnShift:b.returnShift},b.replacement))fail(409,"Ca đổi lại không còn phù hợp.");
      sql("UPDATE roster_requests SET replacement=?,returnDate=?,returnShift=?,consent='pending',sourceConsent='pending',coverActor=NULL WHERE id=?").run(b.replacement,b.returnDate,b.returnShift,r.id);
      event(actor,"offer-exchange",r.id);return;
    }
    if(b.action==="invite"){
      if(r.kind==="work"||(r.kind==="swap"&&!canExchange(r,b.replacement))||!candidates(r,doctors).some(d=>d.id===b.replacement))fail(409,"Người thay ca không còn trống.");
      if(r.kind==="leave")sql("UPDATE roster_requests SET returnDate=NULL,returnShift=NULL,sourceConsent=NULL WHERE id=?").run(r.id);
      sql("UPDATE roster_requests SET replacement=?,coverActor=NULL,consent='pending' WHERE id=?").run(b.replacement,r.id);event(actor,"invite",r.id);return;
    }
    if(b.action!=="approve")fail(400,"Thao tác không hợp lệ.");
    const min=minimum(spec,r.date,r.shift);
    if(r.kind==="work"){
      if(hoursOf(r.shift).some(t=>!free(r.doctor,r.date,t)))fail(409,"Bác sĩ có giờ bận trong ca. Cần điều chỉnh trước khi duyệt.");
      if(hoursOf(r.shift).some(t=>official(r.doctor,r.date,t)))fail(409,"Ca đã được phân công. Hãy xem lại yêu cầu.");
      mark(r,"ready",actor,"Chờ đủ nhân lực để công bố.");
      const ready=sql("SELECT * FROM roster_requests WHERE date=? AND shift=? AND status='ready' AND kind='work'").all(r.date,r.shift).filter(x=>doctors.some(d=>d.id===x.doctor&&d.specialty===spec) && hoursOf(x.shift).every(t=>free(x.doctor,x.date,t)&&!official(x.doctor,x.date,t)) && directory.assistantDoctors(x.actor,doctors).includes(x.doctor));
      if(staffing(spec,r.date,r.shift,doctors,null,ready.map(x=>x.doctor))>=min){
        for(const x of ready){publish(x.doctor,x,1);mark(x,"approved",x.actor,"Đã công bố lịch làm việc.")}
      }
      return;
    }
    const permitted=scope.includes(r.replacement)||!!(r.coverActor && directory.assistantDoctors(r.coverActor,doctors).includes(r.replacement));
    if(!hoursOf(r.shift).some(t=>official(r.doctor,r.date,t)))fail(409,"Lịch chính thức đã thay đổi. Kiểm tra lại ca trước khi duyệt.");
    const substitute=permitted && r.consent==="accepted" && candidates(r,doctors).some(d=>d.id===r.replacement)?r.replacement:null;
    if((r.replacement&&!substitute)||staffing(spec,r.date,r.shift,doctors,r.doctor,substitute?[substitute]:[])<min){
      mark(r,"coordination",actor,"Chưa đủ nhân lực hoặc đang chờ bác sĩ thay thế xác nhận.");return;
    }
    if(r.returnDate){
      if(r.kind==="leave"&&r.sourceConsent!=="accepted"){mark(r,"coordination",actor,"Chờ bác sĩ xin nghỉ đồng ý ca đổi lại.");return}
      if(!canExchange(r,substitute)||staffing(spec,r.returnDate,r.returnShift,doctors,substitute,[r.doctor])<minimum(spec,r.returnDate,r.returnShift)){
        mark(r,"coordination",actor,"Ca làm bù đã thay đổi hoặc chưa đủ nhân lực.");return;
      }
      const back={...r,date:r.returnDate,shift:r.returnShift};
      publish(substitute,back,0);publish(r.doctor,back,1);
    }
    if(substitute)publish(substitute,r,1);
    publish(r.doctor,r,0);mark(r,"approved",actor,"Đã công bố thay đổi lịch.");
  }
  function view(scope,date,days,doctor){
    const doctors=directory.list(),team=doctors.filter(d=>scope.includes(d.id));
    const end=new Date(Date.parse(date)+86400000*(days-1)).toISOString().slice(0,10);
    const rows=sql("SELECT * FROM roster_requests WHERE date BETWEEN ? AND ? ORDER BY date,shift,id").all(date,end);
    const teamById=new Map(doctors.map(d=>[d.id,d]));
    const requests=rows.filter(r=>scope.includes(r.doctor)).map(r=>({...r,
      remaining:staffing(teamById.get(r.doctor)?.specialty,r.date,r.shift,doctors,r.doctor,r.consent==="accepted"&&candidates(r,doctors).some(d=>d.id===r.replacement)?[r.replacement]:[]),
      minimum:minimum(teamById.get(r.doctor)?.specialty??"",r.date,r.shift),
      replacementName:teamById.get(r.replacement)?.name,
      candidates:r.kind!=="work"&&open.includes(r.status)?candidates(r,doctors).map(d=>({id:d.id,name:d.name})):[]}));
    const cells=[];
    for(let i=0;i<days;i++){
      const day=new Date(Date.parse(date)+i*86400000).toISOString().slice(0,10);
      for(const spec of new Set(team.map(d=>d.specialty)))for(const shift of shifts){
        const members=doctors.filter(d=>d.specialty===spec&&hoursOf(shift).some(t=>official(d.id,day,t))).map(d=>d.id);
        const overrides=sql("SELECT doctor,request FROM roster_overrides WHERE date=? AND shift=?").all(day,shift)
          .filter(x=>team.some(d=>d.specialty===spec&&d.id===x.doctor));
        const versions=Object.fromEntries(overrides.filter(x=>members.includes(x.doctor)).map(x=>[x.doctor,x.request]));
        cells.push({changed:overrides.map(x=>x.doctor),versions,removable:future(day,shift),ended:Date.now()>=shiftEnd(day,shift),date:day,shift,specialty:spec,members,count:staffing(spec,day,shift,doctors),minimum:minimum(spec,day,shift)});
      }
    }
    return {today:dateKey(),team:team.map(({id,name,specialty})=>({id,name,specialty})),requests,cells,
      invitations:rows.filter(r=>scope.includes(r.replacement)&&(open.includes(r.status)||r.status==="approved")).map(r=>({id:r.id,date:r.date,shift:r.shift,consent:r.consent,returnDate:r.returnDate,returnShift:r.returnShift,status:r.status,coverActor:!!r.coverActor,from:doctors.find(d=>d.id===r.doctor)?.name})),
      exchange:doctors.filter(d=>d.id!==doctor&&team.some(m=>m.specialty===d.specialty)).flatMap(d=>cells.filter(c=>hoursOf(c.shift).every(t=>official(d.id,c.date,t))).filter(c=>c.specialty===d.specialty).map(c=>({doctor:d.id,date:c.date,shift:c.shift}))),
      colleagues:doctor?doctors.filter(d=>d.id!==doctor&&d.specialty===team[0]?.specialty).map(({id,name})=>({id,name})):[]};
  }
  async function route(req,url,role,actor,doctor,reply){
    const b=req.method==="GET"?{}:await read(req);
    const result=transaction(()=>{
      if(role==="admin"&&url.pathname==="/api/admin/staffing"){
        if(req.method==="PUT"){
          const {specialty,weekday,shift,minimum,target,active}=b;
          if(!directory.specialties.includes(specialty)||!Number.isInteger(weekday)||weekday<0||weekday>6||!shifts.includes(shift)||!Number.isInteger(minimum)||minimum<1||minimum>100||
            (target!==null&&(!Number.isInteger(target)||target<minimum||target>100))||typeof active!=="boolean")fail(400,"Kiểm tra định mức nhân lực.");
          sql("INSERT INTO staffing_rules VALUES(?,?,?,?,?,?) ON CONFLICT(specialty,weekday,shift) DO UPDATE SET minimum=excluded.minimum,target=excluded.target,active=excluded.active").run(specialty,weekday,shift,minimum,target,+active);
          event(actor,"rule",JSON.stringify(b));
        }else if(req.method!=="GET")fail(405,"Phương thức không hợp lệ.");
        return sql("SELECT * FROM staffing_rules ORDER BY specialty,weekday,shift").all();
      }
      const scope=role==="admin"?directory.list().map(d=>d.id):role==="doctor"?[doctor]:directory.assistantDoctors(actor);
      if(url.pathname.endsWith("/preview")){
        if(role!=="doctor"||req.method!=="POST"||!Array.isArray(b.cells)||!b.cells.length||b.cells.length>124)fail(400,"Chọn các ca cần báo khẩn.");
        return b.cells.map(c=>urgentPreview(doctor,c?.date,c?.shift));
      }
      if(url.pathname.endsWith("/alerts")){
        if(req.method!=="GET")fail(405,"Phương thức không hợp lệ.");
        const week=view(scope,dateKey(),7,doctor);
        const upcoming=sql("SELECT doctor,replacement,consent,status FROM roster_requests WHERE date>=? AND date<=?").all(dateKey(),dateKey(30));
        return {short:week.cells.filter(c=>c.count<c.minimum).length,pending:upcoming.filter(r=>scope.includes(r.doctor)&&open.includes(r.status)).length,
          updated:upcoming.filter(r=>scope.includes(r.doctor)&&!open.includes(r.status)).length,
          invitations:upcoming.filter(r=>scope.includes(r.replacement)&&r.consent==="pending"&&open.includes(r.status)).length};
      }
      if(req.method==="GET"){
        const date=url.searchParams.get("date")||dateKey(),days=Number(url.searchParams.get("days")||7);
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||![1,7,28,29,30,31].includes(days))fail(400,"Khoảng xem không hợp lệ.");
        return view(scope,date,days,doctor);
      }
      if(req.method==="POST"&&role==="doctor"&&directory.active(doctor))submit(doctor,b,actor);
      else if(req.method==="PUT"){
        if(b.action==="remove"){
          const {doctor:id,date,shift,version}=b;
          if(role!=="assistant"||!scope.includes(id))fail(403,"Ngoài phạm vi phụ trách.");
          if(!future(date,shift)||!hoursOf(shift).some(t=>official(id,date,t)))fail(409,"Ca đã bắt đầu hoặc không còn phân công cho bác sĩ.");
          const current=sql("SELECT request FROM roster_overrides WHERE doctor=? AND date=? AND shift=?").get(id,date,shift);
          if(version!==(current?.request??0))fail(409,"Phân công đã thay đổi. Vui lòng tải lại lịch.");
          const result=sql("INSERT INTO roster_requests(doctor,date,shift,kind,reason,status,token,actor,decided) VALUES(?,?,?,'leave','','removed',?,?,CURRENT_TIMESTAMP)")
            .run(id,date,shift,require("node:crypto").randomUUID(),actor);
          const removal=Number(result.lastInsertRowid);
          publish(id,{id:removal,date,shift},0);
          for(const prior of sql("SELECT id FROM roster_requests WHERE doctor=? AND date=? AND shift=? AND status IN ('pending','coordination','ready')").all(id,date,shift))
            mark(prior,"cancelled",actor,"Trợ lý đã gỡ phân công ca này.");
          event(actor,"remove",removal);
          return {ok:true};
        }
        const r=Number.isSafeInteger(b.id)&&sql("SELECT * FROM roster_requests WHERE id=?").get(b.id);
        if(!r)fail(404,"Không tìm thấy yêu cầu.");
        if(role==="assistant"&&b.action==="cover"&&scope.includes(r.replacement)&&open.includes(r.status)){
          sql("UPDATE roster_requests SET coverActor=? WHERE id=?").run(actor,r.id);event(actor,"authorize-cover",r.id);
        }else if(role==="assistant"&&scope.includes(r.doctor))decide(r,b,scope,actor);
        else if(role==="doctor"&&r.doctor===doctor&&r.sourceConsent==="pending"&&open.includes(r.status)&&["accept-exchange","decline-exchange"].includes(b.action)){
          sql("UPDATE roster_requests SET sourceConsent=? WHERE id=?").run(b.action==="accept-exchange"?"accepted":"declined",r.id);
          event(actor,b.action,r.id);
        }else if(role==="doctor"&&r.doctor===doctor&&b.action==="cancel"&&open.includes(r.status))mark(r,"cancelled",actor,"");
        else if(role==="doctor"&&r.replacement===doctor&&open.includes(r.status)&&r.consent==="pending"&&["accepted","declined"].includes(b.action)){
          sql("UPDATE roster_requests SET consent=? WHERE id=?").run(b.action,r.id);event(actor,b.action,r.id);
        }else fail(403,"Ngoài phạm vi xử lý.");
      }else fail(403,"Không có quyền thực hiện.");
      return {ok:true};
    },req.method!=="GET");
    return reply(200,result);
  }
  return {coverage,official:(id,date,time)=>times.includes(time)&&official(id,date,time),route};
}
module.exports={roster};
