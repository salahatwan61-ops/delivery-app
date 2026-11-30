const express = require('express'), crypto = require('crypto'), path = require('path');
const R = require('./schema');
// Persistent mode: Turso (libSQL) embedded replica. Local mode: plain SQLite file.
let db;
if (process.env.TURSO_URL && process.env.TURSO_TOKEN) {
  const Database = require('libsql');
  db = new Database(process.env.DB_FILE || '/tmp/replica.db', { syncUrl: process.env.TURSO_URL, authToken: process.env.TURSO_TOKEN });
  db.sync();
  const prep = db.prepare.bind(db);
  db.prepare = sql => { const st = prep(sql), g = st.get.bind(st); st.get = (...a) => { const r = g(...a); if (r && r._metadata) delete r._metadata; return r; }; return st; };
  console.log('persistent storage: Turso');
} else {
  const Database = require('better-sqlite3');
  db = new Database(process.env.DB_FILE || 'data.db');
  db.pragma('journal_mode = WAL');
  console.log('local storage (not persistent on free hosting)');
}

// ---- schema ----
for (const [t, r] of Object.entries(R)) {
  const cols = r.fields.map(f => `${f[0]} ${f[2] === 'num' || f[2] === 'bool' || String(f[2]).startsWith('ref') ? 'REAL' : 'TEXT'}`);
  db.exec(`CREATE TABLE IF NOT EXISTS ${t} (id INTEGER PRIMARY KEY AUTOINCREMENT, ${cols.join(',')}, created_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT)`);
}
db.exec(`CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT DEFAULT CURRENT_TIMESTAMP, user TEXT, action TEXT, tbl TEXT, rec_id INTEGER, detail TEXT)`);

const hash = (p, salt = crypto.randomBytes(8).toString('hex')) => salt + ':' + crypto.scryptSync(p, salt, 32).toString('hex');
const verify = (p, h) => { const [s] = h.split(':'); return hash(p, s) === h; };

if (!db.prepare('SELECT 1 FROM users').get()) require('./seed')(db, hash);

// ---- auth ----
const sessions = new Map();
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.post('/api/login', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(req.body.username || '');
  if (!u || !verify(req.body.password || '', u.password)) return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { username: u.username, role: u.role, name: u.full_name });
  res.json({ token, user: { username: u.username, role: u.role, name: u.full_name } });
});
const auth = (req, res, next) => {
  const s = sessions.get((req.headers.authorization || '').replace('Bearer ', ''));
  if (!s) return res.status(401).json({ error: 'سجّل الدخول' });
  req.user = s; next();
};
const canWrite = u => u.role === 'admin' || u.role === 'accountant';
app.get('/api/meta', auth, (req, res) => res.json({ resources: Object.fromEntries(Object.entries(R).filter(([k, v]) => !v.admin || req.user.role === 'admin')), user: req.user }));

// ---- helpers ----
const refName = (t, id) => { if (id == null) return ''; const r = db.prepare(`SELECT name FROM ${t} WHERE id=?`).get(id); return r ? r.name : ''; };
function clean(t, body, forUpdate) {
  const out = {};
  for (const f of R[t].fields) {
    if (!(f[0] in body)) continue;
    let v = body[f[0]];
    if (f[2] === 'num' || f[2] === 'bool' || String(f[2]).startsWith('ref')) v = v === '' || v == null ? null : Number(v);
    if (f[2] === 'bool') v = v ? 1 : 0;
    if (t === 'users' && f[0] === 'password') { if (!v) continue; v = hash(String(v)); }
    out[f[0]] = v;
  }
  if (!forUpdate) for (const f of R[t].fields) if (f[3] && (out[f[0]] == null || out[f[0]] === '')) throw new Error(`الحقل مطلوب: ${f[1]}`);
  return out;
}
const audit = (u, a, t, id, d) => db.prepare('INSERT INTO audit(user,action,tbl,rec_id,detail) VALUES (?,?,?,?,?)').run(u.username, a, t, id, d || '');

// ---- dashboard ----
app.get('/api/dashboard', auth, (req, res) => {
  const from = req.query.from || '2000-01-01', to = req.query.to || '2999-12-31';
  const q = (s, ...a) => db.prepare(s).all(...a);
  const one = (s, ...a) => db.prepare(s).get(...a);
  const po = one(`SELECT COALESCE(SUM(orders),0) orders, COALESCE(SUM(cancels),0) cancels, COALESCE(SUM(double_orders),0) dbl, COALESCE(SUM(amount),0) amount, COALESCE(SUM(hours),0) hours FROM platform_orders WHERE day BETWEEN ? AND ?`, from, to);
  const dl = one(`SELECT COUNT(*) n, COALESCE(SUM(amount+COALESCE(delivery_fee,0)),0) amount FROM deliveries WHERE day BETWEEN ? AND ? AND status!='ملغي'`, from, to);
  const led = q(`SELECT kind, COALESCE(SUM(amount),0) s FROM ledger WHERE day BETWEEN ? AND ? GROUP BY kind`, from, to);
  const rev = (led.find(x => x.kind === 'إيراد') || { s: 0 }).s, exp = (led.find(x => x.kind === 'مصروف') || { s: 0 }).s;
  const coll = one(`SELECT COALESCE(SUM(amount),0) s FROM collections WHERE day BETWEEN ? AND ?`, from, to).s;
  const cashDue = one(`SELECT COALESCE(SUM(cash),0) s FROM platform_orders WHERE day BETWEEN ? AND ?`, from, to).s;
  const pen = one(`SELECT COALESCE(SUM(CASE WHEN kind!='مكافأة' THEN amount ELSE 0 END),0) s FROM penalties WHERE day BETWEEN ? AND ?`, from, to).s;
  const loansOpen = one(`SELECT COALESCE(SUM(amount-COALESCE(paid,0)),0) s FROM loans`).s;
  const today = new Date().toISOString().slice(0, 10), soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const expiring = [
    ...q(`SELECT 'سائق' who, name label, 'الإقامة' doc, residency_end d FROM drivers WHERE residency_end IS NOT NULL AND residency_end<=? AND status!='متوقف'`, soon),
    ...q(`SELECT 'سائق' who, name label, 'الجواز' doc, passport_end d FROM drivers WHERE passport_end IS NOT NULL AND passport_end<=? AND status!='متوقف'`, soon),
    ...q(`SELECT 'مركبة' who, plate label, 'التأمين' doc, insurance_end d FROM cars WHERE insurance_end IS NOT NULL AND insurance_end<=? AND active=1`, soon),
    ...q(`SELECT 'مركبة' who, plate label, 'الرخصة' doc, license_end d FROM cars WHERE license_end IS NOT NULL AND license_end<=? AND active=1`, soon)]
    .sort((a, b) => a.d.localeCompare(b.d)).map(x => ({ ...x, expired: x.d < today }));
  res.json({
    kpi: { orders: po.orders + dl.n, platformOrders: po.orders, directOrders: dl.n, sales: po.amount + dl.amount, revenue: rev, expenses: exp, net: rev - exp - pen,
      cancelRate: po.orders + po.cancels ? po.cancels / (po.orders + po.cancels) : 0, doubleRate: po.orders ? po.dbl / po.orders : 0, ordersPerHour: po.hours ? po.orders / po.hours : 0,
      collections: coll, cashDue, cashOutstanding: cashDue - coll, penalties: pen, loansOpen,
      activeDrivers: one(`SELECT COUNT(*) n FROM drivers WHERE status='نشط'`).n, activeCars: one(`SELECT COUNT(*) n FROM cars WHERE active=1`).n },
    daily: q(`SELECT day, SUM(CASE WHEN platform='طلبات' THEN orders ELSE 0 END) talabat, SUM(CASE WHEN platform='كيتا' THEN orders ELSE 0 END) keeta, SUM(CASE WHEN platform='ديليفرو' THEN orders ELSE 0 END) deliveroo FROM platform_orders WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day`, from, to),
    byPlatform: q(`SELECT platform, SUM(orders) orders, SUM(amount) amount FROM platform_orders WHERE day BETWEEN ? AND ? GROUP BY platform`, from, to),
    topDrivers: q(`SELECT d.name, SUM(p.orders) orders, SUM(p.amount) amount FROM platform_orders p JOIN drivers d ON d.id=p.driver_id WHERE p.day BETWEEN ? AND ? GROUP BY d.id ORDER BY orders DESC LIMIT 10`, from, to),
    bottomDrivers: q(`SELECT d.name, SUM(p.orders) orders FROM platform_orders p JOIN drivers d ON d.id=p.driver_id WHERE p.day BETWEEN ? AND ? GROUP BY d.id ORDER BY orders ASC LIMIT 5`, from, to),
    monthly: q(`SELECT substr(day,1,7) m, SUM(CASE WHEN kind='إيراد' THEN amount ELSE 0 END) revenue, SUM(CASE WHEN kind='مصروف' THEN amount ELSE 0 END) expenses FROM ledger WHERE day BETWEEN ? AND ? GROUP BY m ORDER BY m`, from, to),
    expenseByCat: q(`SELECT category, SUM(amount) s FROM ledger WHERE kind='مصروف' AND day BETWEEN ? AND ? GROUP BY category ORDER BY s DESC`, from, to),
    directStatus: q(`SELECT status, COUNT(*) n FROM deliveries WHERE day BETWEEN ? AND ? GROUP BY status`, from, to),
    expiring,
    hoursHeat: q(`SELECT cast(strftime('%w', day) as int) dow, SUM(orders) o FROM platform_orders WHERE day BETWEEN ? AND ? GROUP BY dow`, from, to),
  });
});

// ---- CRUD ----
app.get('/api/audit', auth, (req, res) => req.user.role === 'admin' ? res.json(db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 200').all()) : res.status(403).json({ error: 'غير مصرح' }));
const res_ = (req, res, next) => { req.t = req.params.t; if (!R[req.t] || (R[req.t].admin && req.user.role !== 'admin')) return res.status(404).json({ error: 'غير موجود' }); next(); };
app.get('/api/r/:t', auth, res_, (req, res) => {
  const t = req.t, q = (req.query.q || '').toLowerCase();
  let rows = db.prepare(`SELECT * FROM ${t} ORDER BY id DESC LIMIT 2000`).all();
  const refs = R[t].fields.filter(f => String(f[2]).startsWith('ref'));
  rows.forEach(r => { delete r.password; refs.forEach(f => r[f[0] + '_name'] = refName(f[2].split(':')[1], r[f[0]])); });
  if (q) rows = rows.filter(r => JSON.stringify(r).toLowerCase().includes(q));
  if (req.query.csv) {
    const cols = R[t].fields.filter(f => f[0] !== 'password');
    const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const csv = '\ufeff' + cols.map(f => esc(f[1])).join(',') + '\n' + rows.map(r => cols.map(f => esc(String(f[2]).startsWith('ref') ? r[f[0] + '_name'] : r[f[0]])).join(',')).join('\n');
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename=${t}.csv`); return res.send(csv);
  }
  res.json(rows);
});
const writeGuard = (req, res, next) => canWrite(req.user) ? next() : res.status(403).json({ error: 'صلاحيتك للعرض فقط' });
app.post('/api/r/:t', auth, res_, writeGuard, (req, res) => {
  try {
    const d = clean(req.t, req.body); d.created_by = req.user.username;
    const k = Object.keys(d);
    const info = db.prepare(`INSERT INTO ${req.t} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => d[x]));
    audit(req.user, 'add', req.t, info.lastInsertRowid); res.json({ id: info.lastInsertRowid });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.put('/api/r/:t/:id', auth, res_, writeGuard, (req, res) => {
  try {
    const d = clean(req.t, req.body, true); d.updated_at = new Date().toISOString();
    const k = Object.keys(d);
    db.prepare(`UPDATE ${req.t} SET ${k.map(x => x + '=?').join(',')} WHERE id=?`).run(...k.map(x => d[x]), req.params.id);
    audit(req.user, 'edit', req.t, req.params.id); res.json({ ok: 1 });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.delete('/api/r/:t/:id', auth, res_, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'الحذف للمدير فقط' });
  db.prepare(`DELETE FROM ${req.t} WHERE id=?`).run(req.params.id); audit(req.user, 'delete', req.t, req.params.id); res.json({ ok: 1 });
});
require('./accounting')(app, db, auth, audit);
app.listen(process.env.PORT || 3000, () => console.log('running'));
