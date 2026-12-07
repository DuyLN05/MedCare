function appointmentChat(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, appointment TEXT NOT NULL, sender TEXT NOT NULL,
    request TEXT NOT NULL, text TEXT NOT NULL, createdAt TEXT NOT NULL,
    UNIQUE(appointment,sender,request));
    CREATE INDEX IF NOT EXISTS chat_history ON chat_messages(appointment,id);
    CREATE TABLE IF NOT EXISTS chat_reads (
      appointment TEXT NOT NULL, reader TEXT NOT NULL, last_id INTEGER NOT NULL,
      PRIMARY KEY(appointment,reader));`);
  if (!db.prepare("PRAGMA table_info(chat_messages)").all().some(column=>column.name==="image"))
    db.exec("ALTER TABLE chat_messages ADD COLUMN image TEXT");
  const fields = "id,sender,text,createdAt,image IS NOT NULL AS hasImage";
  return async function chat(req,url,id,owner,doctor,reply) {
    const reader = doctor ? "doctor" : "patient";
    if (id === null) {
      if (req.method !== "GET") return reply(405,{error:"Thao tác không hợp lệ."});
      if (url.pathname === "/api/chat/inbox") {
        if (!doctor) return reply(403,{error:"Cần tài khoản bác sĩ."});
        const rows=db.prepare(`SELECT t.threadId, v.id,v.doctor,v.patientName,v.date,v.time,
          MAX(m.id>COALESCE(r.last_id,0)) AS unread
          FROM chat_threads t JOIN chat_messages m ON m.appointment=t.id AND m.sender='patient'
          JOIN appointment_chat_access a ON a.id=t.id AND a.canChat
          JOIN clinic_visits v ON v.id=t.threadId
          LEFT JOIN chat_reads r ON r.appointment=t.id AND r.reader='doctor'
          WHERE t.doctor=? GROUP BY t.threadId ORDER BY MAX(m.id) DESC`).all(doctor);
        return reply(200,rows);
      }
      const unread = db.prepare(`SELECT DISTINCT t.threadId AS id FROM appointment_chat_access a JOIN chat_threads t ON t.id=a.id
        LEFT JOIN chat_reads r ON r.appointment=a.id AND r.reader=?
        WHERE a.${doctor ? "doctor" : "owner"}=? AND a.canChat AND EXISTS (
          SELECT 1 FROM chat_messages m WHERE m.appointment=a.id
          AND m.sender<>? AND m.id>COALESCE(r.last_id,0))`).all(reader,doctor || owner,reader);
      return reply(200,unread.map(row=>row.id));
    }
    const visit = db.prepare("SELECT t.*,a.canChat FROM chat_threads t JOIN appointment_chat_access a ON a.id=t.id WHERE t.id=?").get(id);
    if (!visit || (doctor ? visit.doctor !== doctor : visit.owner !== owner))
      return reply(404,{error:"Không tìm thấy cuộc trò chuyện."});
    if (!visit.canChat) return reply(403,{error:"Cuộc trò chuyện chưa có lịch chờ xác nhận, đã xác nhận hoặc đã khám."});
    const participants = [visit.owner,visit.member,visit.doctor];
    const history = "appointment IN (SELECT id FROM appointments WHERE owner=? AND member=? AND doctor=?)";
    if (req.method === "PUT") {
      const through = Number(url.searchParams.get("readThrough"));
      if (!Number.isSafeInteger(through) || through < 1 ||
          !db.prepare(`SELECT 1 FROM chat_messages WHERE ${history} AND id=?`).get(...participants,through))
        return reply(400,{error:"Tin nhắn cần đánh dấu không hợp lệ."});
      db.prepare(`INSERT INTO chat_reads(appointment,reader,last_id)
        SELECT appointment,?,MAX(id) FROM chat_messages WHERE ${history} AND id<=? GROUP BY appointment
        ON CONFLICT(appointment,reader) DO UPDATE SET last_id=MAX(last_id,excluded.last_id)`).run(reader,...participants,through);
      return reply(200,{ok:true});
    }
    if (req.method === "GET") {
      if (url.searchParams.has("image")) {
        const message = db.prepare(`SELECT image FROM chat_messages WHERE id=? AND ${history} AND image IS NOT NULL`)
          .get(Number(url.searchParams.get("image")),...participants);
        return message ? reply(200,message) : reply(404,{error:"Không tìm thấy ảnh."});
      }
      const newer = url.searchParams.has("after");
      const cursor = Number(url.searchParams.get(newer ? "after" : "before") ?? Number.MAX_SAFE_INTEGER);
      if (!Number.isSafeInteger(cursor) || cursor < 0) return reply(400,{error:"Vị trí tin nhắn không hợp lệ."});
      const rows = db.prepare(`SELECT ${fields} FROM chat_messages WHERE ${history} AND id ${newer ? ">" : "<"} ?
        ORDER BY id ${newer ? "ASC" : "DESC"} LIMIT 51`).all(...participants,cursor);
      const messages = rows.slice(0,50);
      return reply(200,{messages:newer ? messages : messages.reverse(), more:rows.length > 50});
    }
    if (req.method !== "POST") return reply(405,{error:"Thao tác không hợp lệ."});
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 4*1024*1024+16000) return reply(413,{error:"Ảnh vượt quá 3 MB."});
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
    catch { return reply(400,{error:"Tin nhắn không hợp lệ."}); }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const image = body?.image ?? null;
    if (image !== null && !validImage(image)) return reply(400,{error:"Chọn ảnh JPEG hoặc PNG tối đa 3 MB."});
    if ((!text && !image) || text.length > 2000 || typeof body?.request !== "string" || !/^[a-zA-Z0-9_-]{8,80}$/.test(body.request))
      return reply(400,{error:"Hãy chọn ảnh hoặc nhập tin nhắn tối đa 2000 ký tự."});
    const sender = doctor ? "doctor" : "patient";
    db.prepare(`INSERT INTO chat_messages(appointment,sender,request,text,image,createdAt)
      SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM chat_messages WHERE ${history} AND sender=? AND request=?)
      ON CONFLICT(appointment,sender,request) DO NOTHING`).run(visit.threadId,sender,body.request,text,image,new Date().toISOString(),...participants,sender,body.request);
    const message = db.prepare(`SELECT ${fields},image IS ? AS sameImage FROM chat_messages WHERE ${history} AND sender=? AND request=? ORDER BY id LIMIT 1`).get(image,...participants,sender,body.request);
    if (message.text !== text || !message.sameImage) return reply(409,{error:"Mã gửi đã dùng cho tin nhắn khác."});
    delete message.sameImage;
    return reply(200,message);
  };
}
function validImage(uri) {
  if (typeof uri !== "string") return false;
  const header = /^data:image\/(jpeg|png);base64,/.exec(uri);
  if (!header) return false;
  const data = uri.slice(header[0].length);
  if (!data.length || data.length > 4*1024*1024 || data.length % 4 || !/^[A-Za-z0-9+/]+=*$/.test(data)) return false;
  const bytes = Buffer.from(data,"base64");
  const magic = Buffer.from(header[1]==="png" ? "89504e470d0a1a0a" : "ffd8ff","hex");
  return bytes.subarray(0,magic.length).equals(magic) && bytes.toString("base64")===data;
}
module.exports = { appointmentChat };
