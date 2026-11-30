let token = localStorage.tok, META, cur = 'dashboard';
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nf = n => Number(n || 0).toLocaleString('en', { maximumFractionDigits: 2 });
async function api(p, o = {}) {
  const r = await fetch('/api/' + p, { ...o, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: o.body && JSON.stringify(o.body) });
  if (r.status === 401 && p !== 'login') { logout(); throw new Error('auth'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'خطأ'); return j;
}
function logout() { localStorage.removeItem('tok'); token = null; $('#app').hidden = true; $('#login').hidden = false; }
$('#out').onclick = e => { e.preventDefault(); logout(); };
$('#lf').onsubmit = async e => { e.preventDefault(); try { const f = new FormData(e.target); const j = await api('login', { method: 'POST', body: { username: f.get('username'), password: f.get('password') } }); token = j.token; localStorage.tok = token; start(); } catch (x) { $('#lerr').textContent = x.message; } };
async function start() {
  try { META = await api('meta'); } catch { return; }
  $('#login').hidden = true; $('#app').hidden = false; $('#uname').textContent = META.user.name || META.user.username;
  const items = [['dashboard', '📊', 'لوحة التحكم'], ...Object.entries(META.resources).filter(([k]) => k !== 'users').map(([k, v]) => [k, v.icon, v.title]), ['payroll', '💰', 'الرواتب'], ['accounts', '🗂️', 'دليل الحسابات'], ['journal', '📓', 'قيود اليومية'], ['reports', '📑', 'التقارير المحاسبية'], ...(META.resources.users ? [['users', '🔐', 'المستخدمون']] : [])];
  if (META.user.role === 'admin') items.push(['audit', '🧾', 'سجل العمليات']);
  $('#nav').innerHTML = items.map(([k, i, t]) => `<a data-k="${k}">${i} <span>${t}</span></a>`).join('');
  $('#nav').onclick = e => { const a = e.target.closest('a'); if (a) go(a.dataset.k); };
  go(cur);
}
function go(k) { cur = k; document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.k === k)); $('#tools').innerHTML = ''; k === 'dashboard' ? dash() : k === 'audit' ? audit() : window.PAGES && PAGES[k] ? PAGES[k]() : list(k); }
// ---------- dashboard ----------
let charts = [];
async function dash(from = '', to = '') {
  $('#ttl').textContent = 'لوحة التحكم';
  $('#tools').innerHTML = `<input type="date" id="df" value="${from}"><input type="date" id="dt" value="${to}"><button id="dg">تطبيق</button><button class="sec" onclick="print()">طباعة</button>`;
  $('#dg').onclick = () => dash($('#df').value, $('#dt').value);
  const d = await api(`dashboard?from=${from}&to=${to}`), k = d.kpi;
  const K = (l, v, c = '') => `<div class="kpi ${c}"><span>${l}</span><b>${v}</b></div>`;
  $('#view').innerHTML = `<div class="kpis">${K('إجمالي الطلبات', nf(k.orders))}${K('طلبات المنصات', nf(k.platformOrders))}${K('التوصيل المباشر', nf(k.directOrders))}${K('إجمالي المبيعات', nf(k.sales), 'p')}
  ${K('الإيرادات', nf(k.revenue), 'g')}${K('المصروفات', nf(k.expenses), 'r')}${K('صافي الربح', nf(k.net), k.net >= 0 ? 'g' : 'r')}${K('نسبة الإلغاء', (k.cancelRate * 100).toFixed(1) + '%', 'o')}
  ${K('طلبات مزدوجة', (k.doubleRate * 100).toFixed(1) + '%', 'o')}${K('طلب / ساعة', k.ordersPerHour.toFixed(2))}${K('نقد مستحق التحصيل', nf(k.cashOutstanding), 'o')}${K('السلف المفتوحة', nf(k.loansOpen), 'r')}
  ${K('سائقون نشطون', k.activeDrivers)}${K('مركبات نشطة', k.activeCars)}${K('الجزاءات', nf(k.penalties), 'r')}${K('التحصيلات', nf(k.collections), 'g')}</div>
  <div class="grid"><div class="card"><h3>الطلبات اليومية حسب المنصة</h3><canvas id="c1"></canvas></div><div class="card"><h3>حصة المنصات</h3><canvas id="c2"></canvas></div>
  <div class="card"><h3>الإيرادات مقابل المصروفات (شهري)</h3><canvas id="c3"></canvas></div><div class="card"><h3>المصروفات حسب البند</h3><canvas id="c4"></canvas></div>
  <div class="card"><h3>أفضل 10 سائقين (طلبات)</h3><canvas id="c5"></canvas></div><div class="card"><h3>حالة طلبات التوصيل المباشر</h3><canvas id="c6"></canvas></div>
  <div class="card"><h3>الطلبات حسب يوم الأسبوع</h3><canvas id="c7"></canvas></div>
  <div class="card"><h3>⏰ وثائق منتهية / تنتهي خلال 30 يوم</h3><div class="wrap" style="max-height:280px"><table><tr><th>النوع</th><th>الاسم</th><th>الوثيقة</th><th>التاريخ</th></tr>
  ${d.expiring.map(x => `<tr><td>${x.who}</td><td>${esc(x.label)}</td><td>${x.doc}</td><td><span class="badge ${x.expired ? 'bad' : 'warn'}">${x.d}${x.expired ? ' (منتهية)' : ''}</span></td></tr>`).join('') || '<tr><td colspan=4>لا شيء</td></tr>'}</table></div></div>
  <div class="card"><h3>أقل 5 سائقين أداءً</h3><table><tr><th>السائق</th><th>الطلبات</th></tr>${d.bottomDrivers.map(x => `<tr><td>${esc(x.name)}</td><td>${nf(x.orders)}</td></tr>`).join('')}</table></div></div>`;
  charts.forEach(c => c.destroy()); charts = [];
  Chart.defaults.font.family = 'Cairo, Tahoma'; const pal = ['#1c6e8c', '#e08e1b', '#2f9e6b', '#c0392b', '#7c5cbf', '#4fd1c5', '#d4608a', '#889'];
  const mk = (id, type, data, opt = {}) => charts.push(new Chart($('#' + id), { type, data, options: { responsive: true, rtl: true, plugins: { legend: { position: 'bottom' } }, ...opt } }));
  mk('c1', 'line', { labels: d.daily.map(x => x.day.slice(5)), datasets: [['طلبات', 'talabat'], ['كيتا', 'keeta'], ['ديليفرو', 'deliveroo']].map(([l, f], i) => ({ label: l, data: d.daily.map(x => x[f]), borderColor: pal[i], tension: .3, pointRadius: 0 })) });
  mk('c2', 'doughnut', { labels: d.byPlatform.map(x => x.platform), datasets: [{ data: d.byPlatform.map(x => x.orders), backgroundColor: pal }] });
  mk('c3', 'bar', { labels: d.monthly.map(x => x.m), datasets: [{ label: 'إيرادات', data: d.monthly.map(x => x.revenue), backgroundColor: '#2f9e6b' }, { label: 'مصروفات', data: d.monthly.map(x => x.expenses), backgroundColor: '#c0392b' }] });
  mk('c4', 'pie', { labels: d.expenseByCat.map(x => x.category), datasets: [{ data: d.expenseByCat.map(x => x.s), backgroundColor: pal }] });
  mk('c5', 'bar', { labels: d.topDrivers.map(x => x.name), datasets: [{ label: 'طلبات', data: d.topDrivers.map(x => x.orders), backgroundColor: '#1c6e8c' }] }, { indexAxis: 'y', plugins: { legend: { display: false } } });
  mk('c6', 'doughnut', { labels: d.directStatus.map(x => x.status), datasets: [{ data: d.directStatus.map(x => x.n), backgroundColor: pal }] });
  const dn = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  mk('c7', 'bar', { labels: d.hoursHeat.map(x => dn[x.dow]), datasets: [{ label: 'طلبات', data: d.hoursHeat.map(x => x.o), backgroundColor: '#e08e1b' }] }, { plugins: { legend: { display: false } } });
}
// ---------- lists ----------
async function list(t, q = '') {
  const r = META.resources[t], rows = await api(`r/${t}?q=${encodeURIComponent(q)}`), can = META.user.role !== 'viewer';
  $('#ttl').textContent = r.icon + ' ' + r.title;
  $('#tools').innerHTML = `<input id="q" placeholder="بحث..." value="${esc(q)}">${can ? '<button id="add">+ إضافة</button>' : ''}<button class="sec" id="csv">تصدير Excel/CSV</button>`;
  $('#q').onchange = e => list(t, e.target.value);
  if (can) $('#add').onclick = () => form(t);
  $('#csv').onclick = async () => { const b = await (await fetch(`/api/r/${t}?csv=1`, { headers: { Authorization: 'Bearer ' + token } })).blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = t + '.csv'; a.click(); };
  const F = Object.fromEntries(r.fields.map(f => [f[0], f]));
  const cell = (row, c) => { const f = F[c]; let v = row[c]; if (String(f[2]).startsWith('ref')) v = row[c + '_name']; else if (f[2] === 'bool') v = v ? '✔' : ''; else if (f[2] === 'num') v = nf(v);
    if (c === 'status') return `<span class="badge ${/تم|نشط/.test(v) ? 'ok' : /ملغي|متوقف/.test(v) ? 'bad' : ''}">${esc(v)}</span>`;
    if (f[2] === 'date' && v && v < new Date().toISOString().slice(0, 10) && /end/.test(c)) return `<span class="badge bad">${v}</span>`; return esc(v); };
  $('#view').innerHTML = `<div class="wrap"><table><tr>${r.list.map(c => `<th>${F[c][1]}</th>`).join('')}<th></th></tr>${rows.map(row => `<tr>${r.list.map(c => `<td>${cell(row, c)}</td>`).join('')}<td>${can ? `<a href="#" data-e="${row.id}">تعديل</a>` : ''}${META.user.role === 'admin' ? ` · <a href="#" data-d="${row.id}">حذف</a>` : ''}</td></tr>`).join('')}</table></div><p class="mut">${rows.length} سجل</p>`;
  $('#view').onclick = async e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault();
    if (a.dataset.e) form(t, rows.find(x => x.id == a.dataset.e)); if (a.dataset.d && confirm('حذف السجل؟')) { await api(`r/${t}/${a.dataset.d}`, { method: 'DELETE' }); list(t, q); } };
}
async function form(t, row) {
  const r = META.resources[t], refs = {};
  for (const f of r.fields) if (String(f[2]).startsWith('ref')) { const rt = f[2].split(':')[1]; refs[f[0]] = await api(`r/${rt}`); }
  $('#mf').innerHTML = r.fields.map(f => { const v = row ? row[f[0]] ?? '' : '', req = f[3] ? ' *' : ''; let inp;
    if (f[2] === 'select') inp = `<select name="${f[0]}"><option value=""></option>${f[4].map(o => `<option ${v === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    else if (String(f[2]).startsWith('ref')) inp = `<select name="${f[0]}"><option value=""></option>${refs[f[0]].map(o => `<option value="${o.id}" ${v == o.id ? 'selected' : ''}>${esc(o.name || o.plate)}</option>`).join('')}</select>`;
    else if (f[2] === 'bool') inp = `<input type="checkbox" name="${f[0]}" ${v ? 'checked' : ''}>`;
    else inp = `<input name="${f[0]}" type="${f[2] === 'date' ? 'date' : f[2] === 'num' ? 'number' : f[0] === 'password' ? 'password' : 'text'}" step="any" value="${f[0] === 'password' ? '' : esc(v)}" ${f[0] === 'password' && row ? 'placeholder="اتركها فارغة بدون تغيير"' : ''}>`;
    return `<label>${f[1]}${req}${inp}</label>`; }).join('') + `<div class="full"><button>حفظ</button><button type="button" class="sec" id="cx">إلغاء</button><span class="err" id="ferr"></span></div>`;
  $('#modal').hidden = false; $('#cx').onclick = () => $('#modal').hidden = true;
  $('#mf').onsubmit = async e => { e.preventDefault(); const o = {}; r.fields.forEach(f => { const el = e.target.elements[f[0]]; o[f[0]] = f[2] === 'bool' ? el.checked : el.value; });
    try { await api(row ? `r/${t}/${row.id}` : `r/${t}`, { method: row ? 'PUT' : 'POST', body: o }); $('#modal').hidden = true; list(t); } catch (x) { $('#ferr').textContent = x.message; } };
}
async function audit() { $('#ttl').textContent = '🧾 سجل العمليات'; const rows = await api('audit');
  $('#view').innerHTML = `<div class="wrap"><table><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>الجدول</th><th>رقم</th></tr>${rows.map(r => `<tr><td>${r.ts}</td><td>${esc(r.user)}</td><td>${r.action}</td><td>${r.tbl}</td><td>${r.rec_id}</td></tr>`).join('')}</table></div>`; }
if (token) start();
