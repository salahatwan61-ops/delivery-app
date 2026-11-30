// Phase 2 pages: payroll, chart of accounts, journal, accounting reports.
const k3 = n => Number(n || 0).toLocaleString('en', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const canW = () => META.user.role !== 'viewer', isAdm = () => META.user.role === 'admin';
const today = () => new Date().toISOString().slice(0, 10), curMonth = () => today().slice(0, 7);
const modal = html => { $('#mf').innerHTML = html; $('#mf').onsubmit = null; $('#modal').hidden = false; };
const wait = async (fn, errBox) => { try { await fn(); } catch (e) { if (errBox) errBox.textContent = e.message; else alert(e.message); } };
window.PAGES = {};

// ---------- payroll ----------
PAGES.payroll = async () => {
  $('#ttl').textContent = '💰 الرواتب';
  $('#tools').innerHTML = canW() ? `<input type="month" id="pm" value="${curMonth()}"><button id="pg">إنشاء / تحديث كشف الشهر</button>` : '';
  if (canW()) $('#pg').onclick = () => wait(async () => { const j = await api('payroll/generate', { method: 'POST', body: { month: $('#pm').value } }); payRun(j.id); });
  const rows = await api('payroll');
  $('#view').innerHTML = `<div class="wrap"><table><tr><th>الشهر</th><th>الحالة</th><th>سائقون</th><th>الأساسي</th><th>العمولات</th><th>مكافآت</th><th>خصومات</th><th>سلف</th><th>الصافي</th><th></th></tr>
  ${rows.map(r => `<tr><td>${r.month}</td><td><span class="badge ${r.status === 'paid' ? 'paid' : r.status === 'draft' ? 'draft' : 'ok'}">${r.status_ar}</span></td><td>${r.n}</td><td class="num">${k3(r.basic)}</td><td class="num">${k3(r.commission)}</td><td class="num">${k3(r.bonus)}</td><td class="num">${k3(r.deductions)}</td><td class="num">${k3(r.loans)}</td><td class="num"><b>${k3(r.net)}</b></td><td><a href="#" data-r="${r.id}">فتح</a></td></tr>`).join('') || '<tr><td colspan=10>لا توجد كشوف. اختر الشهر واضغط إنشاء.</td></tr>'}</table></div>
  <p class="mut">الراتب الصافي = الأساسي + عمولة الطلبات (عدد الطلبات × عمولة السائق) + المكافآت + البدلات − الجزاءات والمخالفات − قسط السلفة − خصومات أخرى. يُحسب للسائقين بحالة «نشط» فقط، ويمكن تعديل كل بند قبل الاعتماد.</p>`;
  $('#view').onclick = e => { const a = e.target.closest('a[data-r]'); if (a) { e.preventDefault(); payRun(a.dataset.r); } };
};
async function payRun(id) {
  const { run, lines } = await api('payroll/' + id), draft = run.status === 'draft';
  $('#ttl').textContent = `💰 كشف رواتب ${run.month} (${{ draft: 'مسودة', approved: 'معتمد', paid: 'مدفوع' }[run.status]})`;
  $('#tools').innerHTML = `<button class="sec" id="bk">رجوع</button><button class="sec" onclick="print()">طباعة</button><button class="sec" id="ex">تصدير CSV</button>` +
    (isAdm() && draft ? '<button id="ap">اعتماد وترحيل للمحاسبة</button><button class="dng" id="dl">حذف المسودة</button>' : '') +
    (isAdm() && run.status === 'approved' ? '<button id="pd">صرف الرواتب</button>' : '') + (isAdm() && !draft ? '<button class="dng" id="ro">إعادة فتح</button>' : '');
  $('#bk').onclick = PAGES.payroll;
  const act = (sel, path, body, msg) => { const b = $(sel); if (b) b.onclick = () => msg && !confirm(msg) ? 0 : wait(async () => { await api(path, { method: path.endsWith(id) ? 'DELETE' : 'POST', body }); path.endsWith(id) ? PAGES.payroll() : payRun(id); }); };
  act('#ap', `payroll/${id}/approve`, {}, 'اعتماد الكشف؟ سيُرحَّل قيد محاسبي ويُحدَّث رصيد السلف.');
  act('#dl', `payroll/${id}`, null, 'حذف المسودة؟');
  act('#ro', `payroll/${id}/reopen`, {}, 'إعادة الفتح تلغي القيود المحاسبية وتعيد أرصدة السلف. متأكد؟');
  if ($('#pd')) $('#pd').onclick = () => { const m = prompt('الصرف من: اكتب  صندوق  أو  بنك', 'صندوق'); if (m) wait(async () => { await api(`payroll/${id}/pay`, { method: 'POST', body: { method: m.trim() } }); payRun(id); }); };
  $('#ex').onclick = () => { const h = ['السائق', 'الطلبات', 'الأساسي', 'العمولة', 'المكافآت', 'بدلات', 'الجزاءات', 'السلف', 'خصومات أخرى', 'الصافي']; const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const csv = '\ufeff' + h.map(q).join(',') + '\n' + lines.map(l => [l.driver_name, l.orders, l.basic, l.commission, l.bonus, l.other_allow, l.penalties, l.loan_ded, l.other_ded, l.net].map(q).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `payroll-${run.month}.csv`; a.click(); };
  $('#view').innerHTML = `<div class="kpis"><div class="kpi"><span>إجمالي الأساسي</span><b>${k3(run.basic)}</b></div><div class="kpi"><span>العمولات</span><b>${k3(run.commission)}</b></div><div class="kpi r"><span>الخصومات والسلف</span><b>${k3(run.deductions + run.loans)}</b></div><div class="kpi g"><span>صافي الرواتب</span><b>${k3(run.net)}</b></div></div>
  <div class="wrap"><table><tr><th>السائق</th><th>طلبات</th><th>أساسي</th><th>عمولة</th><th>مكافآت</th><th>بدلات</th><th>جزاءات</th><th>قسط سلفة</th><th>خصم آخر</th><th>الصافي</th><th></th></tr>
  ${lines.map(l => `<tr><td>${esc(l.driver_name)}</td><td>${nf(l.orders)}</td><td class="num">${k3(l.basic)}</td><td class="num">${k3(l.commission)}</td><td class="num">${k3(l.bonus)}</td><td class="num">${k3(l.other_allow)}</td><td class="num">${k3(l.penalties)}</td><td class="num">${k3(l.loan_ded)}</td><td class="num">${k3(l.other_ded)}</td><td class="num"><b>${k3(l.net)}</b></td><td><a href="#" data-s="${l.id}">قسيمة</a>${canW() && draft ? ` · <a href="#" data-e="${l.id}">تعديل</a>` : ''}</td></tr>`).join('')}
  <tr class="tot"><td>الإجمالي</td><td></td><td class="num">${k3(run.basic)}</td><td class="num">${k3(run.commission)}</td><td class="num" colspan=2>${k3(run.bonus)}</td><td class="num" colspan=2>${k3(run.deductions + run.loans)}</td><td></td><td class="num">${k3(run.net)}</td><td></td></tr></table></div>`;
  $('#view').onclick = e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); const l = lines.find(x => x.id == (a.dataset.s || a.dataset.e));
    if (a.dataset.s) return slip(run, l);
    modal(`<h3 class="full">${esc(l.driver_name)} - ${run.month}</h3>` + [['basic', 'الأساسي'], ['commission', 'العمولة'], ['bonus', 'المكافآت'], ['other_allow', 'بدلات'], ['penalties', 'الجزاءات'], ['loan_ded', 'قسط السلفة'], ['other_ded', 'خصم آخر']].map(([k, t]) => `<label>${t}<input name="${k}" type="number" step="0.001" min="0" value="${l[k]}"></label>`).join('') + `<label class="full">ملاحظات<input name="notes" value="${esc(l.notes || '')}"></label><div class="full"><button>حفظ</button><button type="button" class="sec" id="cx">إلغاء</button><span class="err" id="ferr"></span></div>`);
    $('#cx').onclick = () => $('#modal').hidden = true;
    $('#mf').onsubmit = ev => { ev.preventDefault(); const o = Object.fromEntries(new FormData(ev.target)); wait(async () => { await api('payroll/line/' + l.id, { method: 'PUT', body: o }); $('#modal').hidden = true; payRun(id); }, $('#ferr')); }; };
}
function slip(run, l) {
  const w = open('', '_blank'); const row = (t, v) => `<tr><td>${t}</td><td style="text-align:left">${k3(v)}</td></tr>`;
  w.document.write(`<html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>قسيمة راتب</title><style>body{font-family:Tahoma,Arial;max-width:520px;margin:30px auto}table{width:100%;border-collapse:collapse}td{border:1px solid #bbb;padding:8px}h2{text-align:center}.n td{font-weight:bold;background:#eee}</style></head><body>
  <h2>قسيمة راتب - ${run.month}</h2><p>الموظف: <b>${esc(l.driver_name)}</b><br>عدد الطلبات: ${nf(l.orders)}</p><table>${row('الراتب الأساسي', l.basic)}${row('عمولة الطلبات', l.commission)}${row('مكافآت', l.bonus)}${row('بدلات', l.other_allow)}${row('(-) جزاءات ومخالفات', l.penalties)}${row('(-) قسط سلفة', l.loan_ded)}${row('(-) خصومات أخرى', l.other_ded)}<tr class="n"><td>صافي الراتب (د.ك)</td><td style="text-align:left">${k3(l.net)}</td></tr></table>
  <p>${esc(l.notes || '')}</p><br><p>توقيع المستلم: ____________________</p><script>print()</script></body></html>`); w.document.close();
}

// ---------- chart of accounts ----------
PAGES.accounts = async () => {
  $('#ttl').textContent = '🗂️ دليل الحسابات';
  $('#tools').innerHTML = canW() ? '<button id="aa">+ حساب جديد</button>' : '';
  const { types, rows } = await api('accounts');
  $('#view').innerHTML = `<div class="wrap"><table><tr><th>الرمز</th><th>الاسم</th><th>النوع</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr>${rows.map(a => { const b = ['أصول', 'مصروفات'].includes(a.type) ? a.debit - a.credit : a.credit - a.debit; return `<tr><td>${a.code}</td><td>${esc(a.name)}</td><td>${a.type}</td><td class="num">${k3(a.debit)}</td><td class="num">${k3(a.credit)}</td><td class="num"><b>${k3(b)}</b></td></tr>`; }).join('')}</table></div>`;
  if (canW()) $('#aa').onclick = () => { modal(`<label>الرمز<input name="code" required></label><label>الاسم<input name="name" required></label><label>النوع<select name="type">${types.map(t => `<option>${t}</option>`).join('')}</select></label><div class="full"><button>حفظ</button><button type="button" class="sec" id="cx">إلغاء</button><span class="err" id="ferr"></span></div>`);
    $('#cx').onclick = () => $('#modal').hidden = true;
    $('#mf').onsubmit = ev => { ev.preventDefault(); wait(async () => { await api('accounts', { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) }); $('#modal').hidden = true; PAGES.accounts(); }, $('#ferr')); }; };
};

// ---------- journal ----------
PAGES.journal = async (from = '', to = '') => {
  $('#ttl').textContent = '📓 قيود اليومية';
  $('#tools').innerHTML = `<input type="date" id="jf" value="${from}"><input type="date" id="jt" value="${to}"><button id="jg">تطبيق</button>${canW() ? '<button id="ja">+ قيد جديد</button>' : ''}`;
  $('#jg').onclick = () => PAGES.journal($('#jf').value, $('#jt').value);
  const es = await api(`journal?from=${from}&to=${to}`);
  $('#view').innerHTML = es.map(e => `<div class="card" style="margin-bottom:10px"><b>#${e.id}</b> · ${e.day} · ${esc(e.ref)} ${esc(e.memo)} <span class="mut">(${e.source === 'manual' ? 'يدوي' : 'تلقائي'}${e.created_by ? ' - ' + esc(e.created_by) : ''})</span> ${isAdm() && e.source === 'manual' ? `<a href="#" data-d="${e.id}" style="float:left">حذف</a>` : ''}
  <table><tr><th>الحساب</th><th>مدين</th><th>دائن</th></tr>${e.lines.map(l => `<tr><td>${l.code} ${esc(l.name)}</td><td class="num">${l.debit ? k3(l.debit) : ''}</td><td class="num">${l.credit ? k3(l.credit) : ''}</td></tr>`).join('')}</table></div>`).join('') || '<p class="mut">لا توجد قيود</p>';
  $('#view').onclick = e => { const a = e.target.closest('a[data-d]'); if (a) { e.preventDefault(); if (confirm('حذف القيد؟')) wait(async () => { await api('journal/' + a.dataset.d, { method: 'DELETE' }); PAGES.journal(from, to); }); } };
  if (canW()) $('#ja').onclick = async () => {
    const { rows } = await api('accounts'), opt = `<option value=""></option>` + rows.map(a => `<option value="${a.id}">${a.code} ${esc(a.name)}</option>`).join('');
    const ln = () => `<div class="jl"><select name="a">${opt}</select><input name="d" type="number" step="0.001" min="0" placeholder="مدين"><input name="c" type="number" step="0.001" min="0" placeholder="دائن"><input name="m" placeholder="بيان"></div>`;
    modal(`<label>التاريخ<input name="day" type="date" value="${today()}" required></label><label>المرجع / رقم السند<input name="ref"></label><label class="full">البيان<input name="memo"></label><div class="full" id="jls">${ln()}${ln()}</div><div class="full"><button type="button" class="sec" id="more">+ سطر</button> <button>حفظ القيد</button><button type="button" class="sec" id="cx">إلغاء</button><span class="err" id="ferr"></span></div>`);
    $('#more').onclick = () => $('#jls').insertAdjacentHTML('beforeend', ln()); $('#cx').onclick = () => $('#modal').hidden = true;
    $('#mf').onsubmit = ev => { ev.preventDefault(); const f = ev.target, g = n => [...f.querySelectorAll(`[name=${n}]`)];
      const lines = g('a').map((s, i) => ({ account_id: s.value, debit: g('d')[i].value, credit: g('c')[i].value, memo: g('m')[i].value })).filter(l => l.account_id);
      wait(async () => { await api('journal', { method: 'POST', body: { day: f.day.value, ref: f.ref.value, memo: f.memo.value, lines } }); $('#modal').hidden = true; PAGES.journal(from, to); }, $('#ferr')); };
  };
};

// ---------- reports ----------
let repTab = 'trial';
PAGES.reports = async (from = '', to = '', acct = '') => {
  $('#ttl').textContent = '📑 التقارير المحاسبية';
  const accs = (await api('accounts')).rows;
  $('#tools').innerHTML = `<input type="date" id="rf" value="${from}" title="من"><input type="date" id="rt" value="${to}" title="إلى"><button id="rg">تطبيق</button><button class="sec" onclick="print()">طباعة</button>`;
  const re = () => PAGES.reports($('#rf').value, $('#rt').value, $('#ra') ? $('#ra').value : acct); $('#rg').onclick = re;
  const T = [['trial', 'ميزان المراجعة'], ['income', 'قائمة الدخل'], ['balance', 'الميزانية العمومية'], ['ledger', 'كشف حساب']];
  let body = '';
  if (repTab === 'trial') { const r = await api('reports/trial?to=' + to); body = `<div class="wrap"><table><tr><th>الرمز</th><th>الحساب</th><th>مدين</th><th>دائن</th></tr>${r.rows.map(a => `<tr><td>${a.code}</td><td>${esc(a.name)}</td><td class="num">${a.dr ? k3(a.dr) : ''}</td><td class="num">${a.cr ? k3(a.cr) : ''}</td></tr>`).join('')}<tr class="tot"><td colspan=2>الإجمالي ${r.totalDr === r.totalCr ? '✔ متوازن' : '✘ غير متوازن'}</td><td class="num">${k3(r.totalDr)}</td><td class="num">${k3(r.totalCr)}</td></tr></table></div>`; }
  if (repTab === 'income') { const r = await api(`reports/income?from=${from}&to=${to}`); const sec = (t, l, tot) => `<tr class="tot"><td colspan=2>${t}</td></tr>${l.map(a => `<tr><td>${a.code} ${esc(a.name)}</td><td class="num">${k3(a.balance)}</td></tr>`).join('')}<tr class="tot"><td>إجمالي ${t}</td><td class="num">${k3(tot)}</td></tr>`;
    body = `<div class="wrap"><table>${sec('الإيرادات', r.revenue, r.totalRevenue)}${sec('المصروفات', r.expenses, r.totalExpenses)}<tr class="tot"><td>صافي الربح / (الخسارة)</td><td class="num" style="color:${r.net >= 0 ? '#17692b' : '#c0392b'}">${k3(r.net)}</td></tr></table></div>`; }
  if (repTab === 'balance') { const r = await api('reports/balance?to=' + to); const sec = (t, l, tot, extra = '') => `<tr class="tot"><td colspan=2>${t}</td></tr>${l.map(a => `<tr><td>${a.code} ${esc(a.name)}</td><td class="num">${k3(a.balance)}</td></tr>`).join('')}${extra}<tr class="tot"><td>إجمالي ${t}</td><td class="num">${k3(tot)}</td></tr>`;
    body = `<div class="wrap"><table>${sec('الأصول', r.assets, r.totalAssets)}${sec('الخصوم', r.liabilities, r.totalLiabilities)}${sec('حقوق الملكية', r.equity, r.totalEquity, `<tr><td>أرباح الفترة الحالية</td><td class="num">${k3(r.currentEarnings)}</td></tr>`)}</table></div><p class="mut">${r.balanced ? '✔ الميزانية متوازنة' : '✘ الميزانية غير متوازنة'}</p>`; }
  if (repTab === 'ledger') { const sel = `<label>الحساب <select id="ra"><option value=""></option>${accs.map(a => `<option value="${a.id}" ${a.id == acct ? 'selected' : ''}>${a.code} ${esc(a.name)}</option>`).join('')}</select></label>`;
    body = sel; if (acct) { const r = await api(`reports/ledger?account_id=${acct}&from=${from}&to=${to}`); body += `<div class="wrap"><table><tr><th>التاريخ</th><th>المرجع</th><th>البيان</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr><tr class="tot"><td colspan=5>رصيد أول المدة</td><td class="num">${k3(r.opening)}</td></tr>${r.rows.map(x => `<tr><td>${x.day}</td><td>${esc(x.ref)}</td><td>${esc(x.memo)}</td><td class="num">${x.debit ? k3(x.debit) : ''}</td><td class="num">${x.credit ? k3(x.credit) : ''}</td><td class="num">${k3(x.balance)}</td></tr>`).join('')}<tr class="tot"><td colspan=5>الرصيد الختامي</td><td class="num">${k3(r.closing)}</td></tr></table></div>`; } }
  $('#view').innerHTML = `<div class="tabs">${T.map(([k, t]) => `<button class="${k === repTab ? 'on' : ''}" data-t="${k}">${t}</button>`).join('')}</div>${body}`;
  $('#view').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { repTab = b.dataset.t; re(); } };
  if ($('#ra')) $('#ra').onchange = re;
};
