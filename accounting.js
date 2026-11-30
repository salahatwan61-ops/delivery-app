// Phase 2: payroll + double-entry accounting. All amounts in KWD (3 decimals).
const TYPES = ['أصول', 'خصوم', 'حقوق ملكية', 'إيرادات', 'مصروفات'];
const DEBIT_NORMAL = new Set(['أصول', 'مصروفات']);
const r3 = n => Math.round((Number(n) || 0) * 1000) / 1000;
const CHART = [
  ['1100', 'الصندوق', 'أصول'], ['1110', 'البنك', 'أصول'], ['1200', 'ذمم السائقين (نقد مستحق)', 'أصول'], ['1210', 'سلف السائقين', 'أصول'], ['1300', 'مستحقات المنصات', 'أصول'],
  ['2100', 'رواتب مستحقة الدفع', 'خصوم'], ['2200', 'ذمم دائنة', 'خصوم'],
  ['3100', 'رأس المال', 'حقوق ملكية'], ['3200', 'أرباح محتجزة', 'حقوق ملكية'],
  ['4100', 'إيرادات المنصات', 'إيرادات'], ['4200', 'إيرادات التوصيل المباشر', 'إيرادات'], ['4300', 'إيرادات الجزاءات والخصومات', 'إيرادات'], ['4900', 'إيرادات أخرى', 'إيرادات'],
  ['5100', 'الرواتب الأساسية', 'مصروفات'], ['5110', 'عمولات الطلبات', 'مصروفات'], ['5120', 'مكافآت وبدلات', 'مصروفات'], ['5200', 'وقود', 'مصروفات'], ['5300', 'صيانة', 'مصروفات'],
  ['5400', 'إيجار', 'مصروفات'], ['5500', 'تأمين', 'مصروفات'], ['5900', 'مصروفات أخرى', 'مصروفات']];

module.exports = function (app, db, auth, audit) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, type TEXT, active REAL DEFAULT 1);
  CREATE TABLE IF NOT EXISTS journal (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, ref TEXT, memo TEXT, source TEXT DEFAULT 'manual', source_id INTEGER, created_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS journal_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id INTEGER, account_id INTEGER, debit REAL DEFAULT 0, credit REAL DEFAULT 0, memo TEXT);
  CREATE INDEX IF NOT EXISTS jl_e ON journal_lines(entry_id); CREATE INDEX IF NOT EXISTS jl_a ON journal_lines(account_id);
  CREATE TABLE IF NOT EXISTS payroll_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT UNIQUE, status TEXT DEFAULT 'draft', created_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, approved_at TEXT, paid_at TEXT, pay_method TEXT, journal_id INTEGER, pay_journal_id INTEGER, ledger_id INTEGER);
  CREATE TABLE IF NOT EXISTS payroll_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, driver_id INTEGER, driver_name TEXT, orders REAL DEFAULT 0, basic REAL DEFAULT 0, commission REAL DEFAULT 0, bonus REAL DEFAULT 0, other_allow REAL DEFAULT 0, penalties REAL DEFAULT 0, loan_ded REAL DEFAULT 0, other_ded REAL DEFAULT 0, net REAL DEFAULT 0, loan_detail TEXT, notes TEXT);`);
  if (!db.prepare('SELECT 1 FROM accounts').get()) { const i = db.prepare('INSERT INTO accounts(code,name,type) VALUES (?,?,?)'); CHART.forEach(c => i.run(...c)); }
  const acc = code => db.prepare('SELECT id FROM accounts WHERE code=?').get(code).id;
  const canW = u => u.role === 'admin' || u.role === 'accountant';
  const W = (req, res, next) => canW(req.user) ? next() : res.status(403).json({ error: 'صلاحيتك للعرض فقط' });
  const A = (req, res, next) => req.user.role === 'admin' ? next() : res.status(403).json({ error: 'للمدير فقط' });
  const wrap = f => (req, res) => { try { f(req, res); } catch (e) { res.status(400).json({ error: e.message }); } };
  const validDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');

  function post(day, ref, memo, source, sid, lines, user) {
    lines = lines.map(l => ({ ...l, debit: r3(l.debit), credit: r3(l.credit) })).filter(l => l.debit || l.credit);
    const d = r3(lines.reduce((s, l) => s + l.debit, 0)), c = r3(lines.reduce((s, l) => s + l.credit, 0));
    if (lines.length < 2) throw new Error('القيد يحتاج سطرين على الأقل');
    if (d !== c) throw new Error(`القيد غير متوازن: مدين ${d} / دائن ${c}`);
    if (lines.some(l => l.debit < 0 || l.credit < 0 || (l.debit && l.credit))) throw new Error('كل سطر إما مدين أو دائن بقيمة موجبة');
    const id = db.prepare('INSERT INTO journal(day,ref,memo,source,source_id,created_by) VALUES (?,?,?,?,?,?)').run(day, ref || '', memo || '', source, sid || null, user).lastInsertRowid;
    const ins = db.prepare('INSERT INTO journal_lines(entry_id,account_id,debit,credit,memo) VALUES (?,?,?,?,?)');
    for (const l of lines) { if (!db.prepare('SELECT 1 FROM accounts WHERE id=?').get(l.account_id)) throw new Error('حساب غير موجود'); ins.run(id, l.account_id, l.debit, l.credit, l.memo || ''); }
    return id;
  }
  const tx = f => db.transaction(f);

  // ---------- chart of accounts ----------
  app.get('/api/accounts', auth, (req, res) => res.json({ types: TYPES, rows: db.prepare(`SELECT a.*, COALESCE(SUM(l.debit),0) debit, COALESCE(SUM(l.credit),0) credit FROM accounts a LEFT JOIN journal_lines l ON l.account_id=a.id GROUP BY a.id ORDER BY a.code`).all() }));
  app.post('/api/accounts', auth, W, wrap((req, res) => {
    const { code, name, type } = req.body; if (!code || !name || !TYPES.includes(type)) throw new Error('الرمز والاسم والنوع مطلوبة');
    if (db.prepare('SELECT 1 FROM accounts WHERE code=?').get(String(code))) throw new Error('الرمز مستخدم');
    const id = db.prepare('INSERT INTO accounts(code,name,type) VALUES (?,?,?)').run(String(code), name, type).lastInsertRowid; audit(req.user, 'add', 'accounts', id); res.json({ id });
  }));
  app.put('/api/accounts/:id', auth, W, wrap((req, res) => {
    const { name, active } = req.body; db.prepare('UPDATE accounts SET name=COALESCE(?,name), active=COALESCE(?,active) WHERE id=?').run(name ?? null, active == null ? null : (active ? 1 : 0), req.params.id); audit(req.user, 'edit', 'accounts', req.params.id); res.json({ ok: 1 });
  }));

  // ---------- journal ----------
  app.get('/api/journal', auth, (req, res) => {
    const from = req.query.from || '2000-01-01', to = req.query.to || '2999-12-31';
    const es = db.prepare('SELECT * FROM journal WHERE day BETWEEN ? AND ? ORDER BY day DESC, id DESC LIMIT 500').all(from, to);
    const ls = db.prepare('SELECT l.*, a.code, a.name FROM journal_lines l JOIN accounts a ON a.id=l.account_id WHERE entry_id=?');
    es.forEach(e => { e.lines = ls.all(e.id); e.total = r3(e.lines.reduce((s, l) => s + l.debit, 0)); });
    res.json(es);
  });
  app.post('/api/journal', auth, W, wrap((req, res) => {
    const b = req.body; if (!validDay(b.day)) throw new Error('التاريخ مطلوب');
    const id = tx(() => post(b.day, b.ref, b.memo, 'manual', null, (b.lines || []).map(l => ({ account_id: Number(l.account_id), debit: l.debit, credit: l.credit, memo: l.memo })), req.user.username))();
    audit(req.user, 'add', 'journal', id); res.json({ id });
  }));
  app.delete('/api/journal/:id', auth, A, wrap((req, res) => {
    const e = db.prepare('SELECT * FROM journal WHERE id=?').get(req.params.id); if (!e) throw new Error('غير موجود');
    if (e.source !== 'manual') throw new Error('قيد تلقائي: يُلغى من شاشة الرواتب');
    tx(() => { db.prepare('DELETE FROM journal_lines WHERE entry_id=?').run(e.id); db.prepare('DELETE FROM journal WHERE id=?').run(e.id); })(); audit(req.user, 'delete', 'journal', e.id); res.json({ ok: 1 });
  }));

  // ---------- reports ----------
  const balances = (from, to) => db.prepare(`SELECT a.id, a.code, a.name, a.type, COALESCE(SUM(l.debit),0) debit, COALESCE(SUM(l.credit),0) credit FROM accounts a LEFT JOIN (SELECT l.* FROM journal_lines l JOIN journal j ON j.id=l.entry_id WHERE j.day BETWEEN ? AND ?) l ON l.account_id=a.id GROUP BY a.id ORDER BY a.code`).all(from, to)
    .map(a => ({ ...a, debit: r3(a.debit), credit: r3(a.credit), balance: r3(DEBIT_NORMAL.has(a.type) ? a.debit - a.credit : a.credit - a.debit) }));
  app.get('/api/reports/trial', auth, (req, res) => {
    const rows = balances('2000-01-01', req.query.to || '2999-12-31').filter(a => a.debit || a.credit);
    const t = rows.map(a => { const n = r3(a.debit - a.credit); return { ...a, dr: n > 0 ? n : 0, cr: n < 0 ? -n : 0 }; });
    res.json({ rows: t, totalDr: r3(t.reduce((s, x) => s + x.dr, 0)), totalCr: r3(t.reduce((s, x) => s + x.cr, 0)) });
  });
  app.get('/api/reports/income', auth, (req, res) => {
    const rows = balances(req.query.from || '2000-01-01', req.query.to || '2999-12-31').filter(a => a.balance && (a.type === 'إيرادات' || a.type === 'مصروفات'));
    const rev = rows.filter(a => a.type === 'إيرادات'), exp = rows.filter(a => a.type === 'مصروفات');
    const tr = r3(rev.reduce((s, a) => s + a.balance, 0)), te = r3(exp.reduce((s, a) => s + a.balance, 0));
    res.json({ revenue: rev, expenses: exp, totalRevenue: tr, totalExpenses: te, net: r3(tr - te) });
  });
  app.get('/api/reports/balance', auth, (req, res) => {
    const rows = balances('2000-01-01', req.query.to || '2999-12-31').filter(a => a.balance);
    const g = t => rows.filter(a => a.type === t), s = l => r3(l.reduce((x, a) => x + a.balance, 0));
    const net = r3(s(g('إيرادات')) - s(g('مصروفات'))), eq = g('حقوق ملكية');
    res.json({ assets: g('أصول'), liabilities: g('خصوم'), equity: eq, currentEarnings: net, totalAssets: s(g('أصول')), totalLiabilities: s(g('خصوم')), totalEquity: r3(s(eq) + net), balanced: r3(s(g('أصول')) - s(g('خصوم')) - s(eq) - net) === 0 });
  });
  app.get('/api/reports/ledger', auth, (req, res) => {
    const a = db.prepare('SELECT * FROM accounts WHERE id=?').get(req.query.account_id); if (!a) return res.status(404).json({ error: 'اختر حساباً' });
    const from = req.query.from || '2000-01-01', to = req.query.to || '2999-12-31', sign = DEBIT_NORMAL.has(a.type) ? 1 : -1;
    const op = db.prepare('SELECT COALESCE(SUM(l.debit),0) d, COALESCE(SUM(l.credit),0) c FROM journal_lines l JOIN journal j ON j.id=l.entry_id WHERE l.account_id=? AND j.day<?').get(a.id, from);
    let bal = r3(sign * (op.d - op.c)); const opening = bal;
    const rows = db.prepare('SELECT j.id, j.day, j.ref, j.memo, l.debit, l.credit, l.memo lmemo FROM journal_lines l JOIN journal j ON j.id=l.entry_id WHERE l.account_id=? AND j.day BETWEEN ? AND ? ORDER BY j.day, j.id').all(a.id, from, to)
      .map(r => ({ ...r, balance: (bal = r3(bal + sign * (r.debit - r.credit))) }));
    res.json({ account: a, opening, rows, closing: bal });
  });

  // ---------- payroll ----------
  const calcNet = l => r3(l.basic + l.commission + l.bonus + l.other_allow - l.penalties - l.loan_ded - l.other_ded);
  const totals = id => db.prepare('SELECT COUNT(*) n, COALESCE(SUM(basic),0) basic, COALESCE(SUM(commission),0) commission, COALESCE(SUM(bonus+other_allow),0) bonus, COALESCE(SUM(penalties+other_ded),0) deductions, COALESCE(SUM(loan_ded),0) loans, COALESCE(SUM(net),0) net FROM payroll_lines WHERE run_id=?').get(id);
  app.get('/api/payroll', auth, (req, res) => res.json(db.prepare('SELECT * FROM payroll_runs ORDER BY month DESC').all().map(r => ({ ...r, ...totals(r.id), status_ar: { draft: 'مسودة', approved: 'معتمد', paid: 'مدفوع' }[r.status] }))));
  app.get('/api/payroll/:id', auth, (req, res) => {
    const run = db.prepare('SELECT * FROM payroll_runs WHERE id=?').get(req.params.id); if (!run) return res.status(404).json({ error: 'غير موجود' });
    res.json({ run: { ...run, ...totals(run.id) }, lines: db.prepare('SELECT * FROM payroll_lines WHERE run_id=? ORDER BY driver_name').all(run.id) });
  });
  app.post('/api/payroll/generate', auth, W, wrap((req, res) => {
    const month = String(req.body.month || ''); if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('اختر الشهر');
    const ex = db.prepare('SELECT * FROM payroll_runs WHERE month=?').get(month);
    if (ex && ex.status !== 'draft') throw new Error('كشف هذا الشهر معتمد. أعد فتحه أولاً (المدير)');
    const from = month + '-01', to = month + '-31';
    const id = tx(() => {
      let runId; if (ex) { runId = ex.id; db.prepare('DELETE FROM payroll_lines WHERE run_id=?').run(runId); } else runId = db.prepare('INSERT INTO payroll_runs(month,created_by) VALUES (?,?)').run(month, req.user.username).lastInsertRowid;
      const ins = db.prepare('INSERT INTO payroll_lines(run_id,driver_id,driver_name,orders,basic,commission,bonus,penalties,loan_ded,net,loan_detail) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
      for (const d of db.prepare("SELECT * FROM drivers WHERE status='نشط' ORDER BY name").all()) {
        const orders = db.prepare('SELECT COALESCE(SUM(orders),0) s FROM platform_orders WHERE driver_id=? AND day BETWEEN ? AND ?').get(d.id, from, to).s;
        const pen = db.prepare("SELECT COALESCE(SUM(CASE WHEN kind!='مكافأة' THEN amount ELSE 0 END),0) p, COALESCE(SUM(CASE WHEN kind='مكافأة' THEN amount ELSE 0 END),0) b FROM penalties WHERE driver_id=? AND day BETWEEN ? AND ?").get(d.id, from, to);
        const loanDet = []; let loanTot = 0;
        for (const l of db.prepare('SELECT * FROM loans WHERE driver_id=? AND day<=?').all(d.id, to)) {
          const rem = r3((l.amount || 0) - (l.paid || 0)); if (rem <= 0) continue;
          const inst = Math.min(rem, r3((l.amount || 0) / Math.max(1, l.installments || 1))); loanDet.push({ id: l.id, amt: inst }); loanTot = r3(loanTot + inst);
        }
        const L = { basic: r3(d.salary), commission: r3(orders * (d.com_order || 0)), bonus: r3(pen.b), other_allow: 0, penalties: r3(pen.p), loan_ded: loanTot, other_ded: 0 };
        ins.run(runId, d.id, d.name, orders, L.basic, L.commission, L.bonus, L.penalties, L.loan_ded, calcNet(L), JSON.stringify(loanDet));
      }
      return runId;
    })();
    audit(req.user, 'payroll-generate', 'payroll_runs', id, month); res.json({ id });
  }));
  app.put('/api/payroll/line/:id', auth, W, wrap((req, res) => {
    const l = db.prepare('SELECT l.*, r.status FROM payroll_lines l JOIN payroll_runs r ON r.id=l.run_id WHERE l.id=?').get(req.params.id);
    if (!l) throw new Error('غير موجود'); if (l.status !== 'draft') throw new Error('الكشف معتمد ولا يمكن تعديله');
    for (const k of ['basic', 'commission', 'bonus', 'other_allow', 'penalties', 'loan_ded', 'other_ded']) if (k in req.body) { const v = Number(req.body[k]); if (!isFinite(v) || v < 0) throw new Error('قيمة غير صحيحة'); l[k] = r3(v); }
    if ('notes' in req.body) l.notes = String(req.body.notes || '');
    if (l.loan_ded !== db.prepare('SELECT loan_ded FROM payroll_lines WHERE id=?').get(l.id).loan_ded) { // manual change of loan deduction: spread on loans in order
      let left = l.loan_ded; const det = [];
      for (const ln of db.prepare('SELECT * FROM loans WHERE driver_id=? ORDER BY day,id').all(l.driver_id)) { const rem = r3((ln.amount || 0) - (ln.paid || 0)); if (rem <= 0 || left <= 0) continue; const a = Math.min(rem, left); det.push({ id: ln.id, amt: a }); left = r3(left - a); }
      if (left > 0) throw new Error('الخصم أكبر من رصيد السلف المفتوح'); l.loan_detail = JSON.stringify(det);
    }
    db.prepare('UPDATE payroll_lines SET basic=?,commission=?,bonus=?,other_allow=?,penalties=?,loan_ded=?,other_ded=?,net=?,notes=?,loan_detail=? WHERE id=?').run(l.basic, l.commission, l.bonus, l.other_allow, l.penalties, l.loan_ded, l.other_ded, calcNet(l), l.notes, l.loan_detail, l.id);
    audit(req.user, 'edit', 'payroll_lines', l.id); res.json({ net: calcNet(l) });
  }));
  app.post('/api/payroll/:id/approve', auth, A, wrap((req, res) => {
    const run = db.prepare('SELECT * FROM payroll_runs WHERE id=?').get(req.params.id); if (!run || run.status !== 'draft') throw new Error('الكشف ليس مسودة');
    const ls = db.prepare('SELECT * FROM payroll_lines WHERE run_id=?').all(run.id); if (!ls.length) throw new Error('الكشف فارغ');
    if (ls.some(l => l.net < 0)) throw new Error('يوجد سائق صافي راتبه بالسالب. عدّل الخصومات أولاً');
    const t = totals(run.id), day = run.month + '-28';
    tx(() => {
      const jid = post(day, 'PAY-' + run.month, 'رواتب شهر ' + run.month, 'payroll', run.id, [
        { account_id: acc('5100'), debit: t.basic }, { account_id: acc('5110'), debit: t.commission }, { account_id: acc('5120'), debit: t.bonus },
        { account_id: acc('2100'), credit: t.net }, { account_id: acc('1210'), credit: t.loans }, { account_id: acc('4300'), credit: t.deductions }], req.user.username);
      for (const l of ls) for (const d of JSON.parse(l.loan_detail || '[]')) db.prepare('UPDATE loans SET paid=COALESCE(paid,0)+? WHERE id=?').run(d.amt, d.id);
      const lid = db.prepare("INSERT INTO ledger(day,kind,category,amount,statement,created_by) VALUES (?,?,?,?,?,?)").run(day, 'مصروف', 'رواتب', r3(t.basic + t.commission + t.bonus), 'رواتب شهر ' + run.month + ' (تلقائي)', req.user.username).lastInsertRowid;
      db.prepare("UPDATE payroll_runs SET status='approved', approved_at=CURRENT_TIMESTAMP, journal_id=?, ledger_id=? WHERE id=?").run(jid, lid, run.id);
    })(); audit(req.user, 'payroll-approve', 'payroll_runs', run.id, run.month); res.json({ ok: 1 });
  }));
  app.post('/api/payroll/:id/pay', auth, A, wrap((req, res) => {
    const run = db.prepare('SELECT * FROM payroll_runs WHERE id=?').get(req.params.id); if (!run || run.status !== 'approved') throw new Error('اعتمد الكشف أولاً');
    const method = req.body.method === 'بنك' ? 'بنك' : 'صندوق', t = totals(run.id), day = validDay(req.body.day) ? req.body.day : new Date().toISOString().slice(0, 10);
    tx(() => {
      const jid = post(day, 'PAYOUT-' + run.month, 'صرف رواتب شهر ' + run.month + ' (' + method + ')', 'payroll-pay', run.id, [{ account_id: acc('2100'), debit: t.net }, { account_id: acc(method === 'بنك' ? '1110' : '1100'), credit: t.net }], req.user.username);
      db.prepare("UPDATE payroll_runs SET status='paid', paid_at=CURRENT_TIMESTAMP, pay_method=?, pay_journal_id=? WHERE id=?").run(method, jid, run.id);
    })(); audit(req.user, 'payroll-pay', 'payroll_runs', run.id, run.month); res.json({ ok: 1 });
  }));
  app.post('/api/payroll/:id/reopen', auth, A, wrap((req, res) => {
    const run = db.prepare('SELECT * FROM payroll_runs WHERE id=?').get(req.params.id); if (!run || run.status === 'draft') throw new Error('الكشف مسودة بالفعل');
    tx(() => {
      for (const jid of [run.pay_journal_id, run.journal_id]) if (jid) { db.prepare('DELETE FROM journal_lines WHERE entry_id=?').run(jid); db.prepare('DELETE FROM journal WHERE id=?').run(jid); }
      for (const l of db.prepare('SELECT * FROM payroll_lines WHERE run_id=?').all(run.id)) for (const d of JSON.parse(l.loan_detail || '[]')) db.prepare('UPDATE loans SET paid=MAX(0,COALESCE(paid,0)-?) WHERE id=?').run(d.amt, d.id);
      if (run.ledger_id) db.prepare('DELETE FROM ledger WHERE id=?').run(run.ledger_id);
      db.prepare("UPDATE payroll_runs SET status='draft', approved_at=NULL, paid_at=NULL, journal_id=NULL, pay_journal_id=NULL, ledger_id=NULL, pay_method=NULL WHERE id=?").run(run.id);
    })(); audit(req.user, 'payroll-reopen', 'payroll_runs', run.id, run.month); res.json({ ok: 1 });
  }));
  app.delete('/api/payroll/:id', auth, A, wrap((req, res) => {
    const run = db.prepare('SELECT * FROM payroll_runs WHERE id=?').get(req.params.id); if (!run || run.status !== 'draft') throw new Error('يُحذف المسودة فقط');
    db.prepare('DELETE FROM payroll_lines WHERE run_id=?').run(run.id); db.prepare('DELETE FROM payroll_runs WHERE id=?').run(run.id); audit(req.user, 'delete', 'payroll_runs', run.id); res.json({ ok: 1 });
  }));
};
