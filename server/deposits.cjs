const fail = message => { throw Object.assign(new Error(message), {status:409}); };

function deposits(db) {
  db.exec("BEGIN IMMEDIATE");
  try {
    // Preserve the original references (including outstanding checkouts) on upgrade.
    if (!db.prepare("PRAGMA table_info(payments)").all().some(c => c.name === "current")) {
      db.exec(`ALTER TABLE payments RENAME TO previous_payments;
        CREATE TABLE payments(
          ref TEXT PRIMARY KEY, appointment TEXT NOT NULL REFERENCES appointments(id),
          amount INTEGER NOT NULL,state TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL,
          gatewayNo TEXT UNIQUE,refundRequest TEXT,eligible INTEGER NOT NULL DEFAULT 0,
          current INTEGER NOT NULL DEFAULT 1,refundAmount INTEGER NOT NULL DEFAULT 0,nextCheck INTEGER NOT NULL DEFAULT 0);
        INSERT INTO payments(ref,appointment,amount,state,created,expires,gatewayNo,refundRequest,eligible,refundAmount)
          SELECT ref,appointment,amount,state,created,expires,gatewayNo,refundRequest,eligible,
            CASE WHEN eligible=1 OR state='refunded' THEN amount ELSE 0 END FROM previous_payments;
        DROP TABLE previous_payments;
        CREATE UNIQUE INDEX current_payment ON payments(appointment) WHERE current=1;
        CREATE INDEX payment_expiry ON payments(state,expires);
        CREATE INDEX payment_by_visit ON payments(appointment);`);
    }
    db.exec(`CREATE TABLE IF NOT EXISTS deposit_policy(id INTEGER PRIMARY KEY CHECK(id=1),amount INTEGER NOT NULL);
      INSERT OR IGNORE INTO deposit_policy(id,amount) VALUES(1,150000);
      CREATE TABLE IF NOT EXISTS deposit_orders(appointment TEXT PRIMARY KEY REFERENCES appointments(id),
        amount INTEGER NOT NULL,insured INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS visit_bills(appointment TEXT PRIMARY KEY REFERENCES appointments(id),
        total INTEGER NOT NULL,covered INTEGER NOT NULL,verification TEXT NOT NULL,
        applied INTEGER NOT NULL,balance INTEGER NOT NULL,excess INTEGER NOT NULL,actor TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS mock_attempts(ref TEXT PRIMARY KEY REFERENCES payments(ref),
        method TEXT NOT NULL DEFAULT 'Mock Payment', ticket TEXT NOT NULL, outcome TEXT, finished INTEGER);
      CREATE UNIQUE INDEX IF NOT EXISTS mock_paid_once ON payments(appointment)
        WHERE ref LIKE 'demo-%' AND state IN ('paid','refund_pending','refunded');`);
    const addColumn = (table,name,definition) => {
      if (!db.prepare("PRAGMA table_info("+table+")").all().some(c=>c.name===name))
        db.exec("ALTER TABLE "+table+" ADD COLUMN "+name+" "+definition);
    };
    addColumn("deposit_policy","reviewHours","INTEGER NOT NULL DEFAULT 24");
    addColumn("deposit_orders","reviewHours","INTEGER NOT NULL DEFAULT 24");
    addColumn("deposit_orders","expires","INTEGER");
    addColumn("deposit_orders","cancelRequested","INTEGER NOT NULL DEFAULT 0");
    // Outstanding pre-approval checkouts must go through scheduling review on upgrade.
    db.exec(`INSERT OR IGNORE INTO deposit_orders(appointment,amount,insured)
        SELECT a.id,p.amount,0 FROM appointments a JOIN payments p ON p.appointment=a.id AND p.current=1
        WHERE a.status='awaiting_payment' OR (p.ref LIKE 'demo-%' AND p.state IN ('paid','refund_pending','refunded'));
      UPDATE appointments SET status='pending' WHERE status='awaiting_payment' AND id IN
        (SELECT appointment FROM deposit_orders WHERE expires IS NULL);
      UPDATE payments SET current=0,state='cancelled' WHERE current=1 AND state IN ('processing','due')
        AND appointment IN (SELECT appointment FROM deposit_orders WHERE expires IS NULL);
      COMMIT`);
  } catch (error) { db.exec("ROLLBACK"); throw error; }

  const policy = () => db.prepare("SELECT amount,reviewHours FROM deposit_policy WHERE id=1").get();
  const order = id => db.prepare("SELECT * FROM deposit_orders WHERE appointment=?").get(id);
  const bill = id => db.prepare("SELECT total,covered,applied,balance,excess FROM visit_bills WHERE appointment=?").get(id);
  // Caller holds the write transaction until both bill and refund request are durable.
  function settle(p, data, actor, log) {
    if (!p || !order(p.appointment) || !db.prepare("SELECT 1 FROM visit_results WHERE appointment=?").get(p.appointment))
      fail("Chỉ quyết toán tiền cọc sau khi hoàn tất buổi khám.");
    const {total,covered,verification=""} = data;
    if (![total,covered].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 999999999) || covered > total ||
        typeof verification !== "string" || verification.length > 160) fail("Kiểm tra tổng chi phí và quyền lợi BHYT.");
    if ((order(p.appointment).insured || covered > 0) && !verification.trim())
      fail("Nhập mã đối chiếu kết quả xác minh quyền lợi BHYT.");
    const existing = db.prepare("SELECT * FROM visit_bills WHERE appointment=?").get(p.appointment);
    if (existing) {
      if (existing.total !== total || existing.covered !== covered || existing.verification !== verification.trim())
        fail("Lịch này đã được quyết toán với số liệu khác.");
      return;
    }
    if (!p.current || p.state !== "paid") fail("Chưa có khoản cọc đã xác minh.");
    const liability = total - covered, applied = Math.min(liability,p.amount), excess = p.amount - applied;
    db.prepare("INSERT INTO visit_bills VALUES(?,?,?,?,?,?,?,?)").run(p.appointment,total,covered,verification.trim(),applied,liability-applied,excess,actor);
    log(p.ref,actor,"settled");
    if (excess) {
      db.prepare("UPDATE payments SET state='refund_pending',eligible=1,refundAmount=? WHERE ref=?").run(excess,p.ref);
      log(p.ref,actor,"refund_pending");
    }
  }
  return {policy,order,bill,settle};
}

module.exports = {deposits};
