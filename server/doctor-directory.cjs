const { randomUUID } = require("node:crypto");
const catalog = require("../shared/catalog.json");
const defaults = new Map(catalog.map(d => [d.id,d]));
const specialties = [...new Set(catalog.map(d => d.specialty))];
const titles = [...new Set(catalog.map(d => d.title))];

function doctorDirectory(db, practice) {
  db.exec(`CREATE TABLE IF NOT EXISTS directory_entries(
    doctor TEXT PRIMARY KEY, specialty TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS doctor_portraits(doctor TEXT PRIMARY KEY, image BLOB NOT NULL);`);
  function active(id) {
    if (typeof id !== "string") return false;
    const entry = db.prepare("SELECT deleted FROM directory_entries WHERE doctor=?").get(id);
    return entry ? !entry.deleted : defaults.has(id);
  }
  function list() {
    const entries = new Map(db.prepare("SELECT * FROM directory_entries").all().map(r=>[r.doctor,r]));
    const profiles = new Map(db.prepare(`SELECT doctor AS id,name,title,years,bio,version,
      EXISTS(SELECT 1 FROM doctor_portraits i WHERE i.doctor=p.doctor) AS portrait FROM doctor_profiles p`).all().map(r=>[r.id,r]));
    return [...new Set([...defaults.keys(),...entries.keys()])].filter(id=>!entries.get(id)?.deleted).map(id=>{
      const row = profiles.get(id);
      return {photo:0,reviews:0,rating:0,bio:"",version:0,...defaults.get(id),...row,
        specialty:entries.get(id)?.specialty ?? defaults.get(id)?.specialty,
        imagePath:row?.portrait ? "/api/doctor-images/"+id+"?v="+row.version : ""};
    });
  }
  function photo(req,res,id) {
    const portrait=db.prepare("SELECT image FROM doctor_portraits WHERE doctor=?").get(id);
    if (!portrait) return res.writeHead(404).end();
    res.writeHead(200,{"Content-Type":"image/jpeg","X-Content-Type-Options":"nosniff","Cache-Control":"no-cache"});
    res.end(portrait.image);
  }
  async function mutate(req,id,reply) {
    const create=req.method==="POST";
    let data;
    try {
      const chunks=[]; let size=0;
      for await (const chunk of req) {
        size+=chunk.length;
        if (size>1450000) return reply(413,{error:"Ảnh vượt quá 1 MB."});
        chunks.push(chunk);
      }
      data=JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {return reply(400,{error:"Dữ liệu không hợp lệ."});}
    if (!data || typeof data!=="object") return reply(400,{error:"Thiếu dữ liệu bác sĩ."});
    if (!create && !active(id)) return reply(404,{error:"Bác sĩ không còn trong danh sách."});
    if (req.method==="DELETE") {
      db.exec("BEGIN IMMEDIATE");
      try {
        const version=db.prepare("SELECT version FROM doctor_profiles WHERE doctor=?").get(id)?.version ?? 0;
        if (data.version!==version || db.prepare("SELECT 1 FROM appointments WHERE doctor=? UNION ALL SELECT 1 FROM doctor_accounts WHERE doctor=? LIMIT 1").get(id,id)) {
          db.exec("ROLLBACK"); return reply(409,{error:"Hồ sơ đã thay đổi hoặc bác sĩ đang có lịch khám hay tài khoản liên kết."});
        }
        db.prepare("INSERT INTO directory_entries VALUES(?,'',1) ON CONFLICT(doctor) DO UPDATE SET deleted=1").run(id);
        for (const table of ["doctor_portraits","doctor_profiles","closed_hours"]) db.prepare("DELETE FROM "+table+" WHERE doctor=?").run(id);
        db.exec("COMMIT");
      } catch(error){ db.exec("ROLLBACK"); throw error; }
      return reply(200,{ok:true});
    }
    if (!specialties.includes(data.specialty)) return reply(400,{error:"Chọn chuyên khoa hợp lệ."});
    let image;
    if (data.image !== undefined && data.image !== null) {
      if (typeof data.image!=="string" || !/^[A-Za-z0-9+/]+=*$/.test(data.image)) return reply(400,{error:"Ảnh không hợp lệ."});
      image=Buffer.from(data.image,"base64");
      if (image.length>1048576 || image.length<4 || image.readUIntBE(0,3)!==0xffd8ff || image.readUInt16BE(image.length-2)!==0xffd9)
        return reply(400,{error:"Cần ảnh JPEG tối đa 1 MB."});
    }
    const doctor=create ? randomUUID() : id;
    return practice.writeProfile(data,doctor,reply,()=>{
      db.prepare("INSERT INTO directory_entries VALUES(?,?,0) ON CONFLICT(doctor) DO UPDATE SET specialty=excluded.specialty").run(doctor,data.specialty);
      if (image) db.prepare("INSERT OR REPLACE INTO doctor_portraits VALUES(?,?)").run(doctor,image);
      if (data.image===null) db.prepare("DELETE FROM doctor_portraits WHERE doctor=?").run(doctor);
    });
  }
  const assigned=db.prepare("SELECT specialty FROM assistant_specialties WHERE account=?");
  function assistantDoctors(account,doctors=list()){
    const departments=new Set(assigned.all(account).map(row=>row.specialty));
    return doctors.filter(d=>departments.has(d.specialty)).map(d=>d.id);
  }
  return {active,list,photo,mutate,specialties,titles,assistantDoctors};
}
module.exports={doctorDirectory};
