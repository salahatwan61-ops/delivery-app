module.exports = (db, hash) => {
  const crypto = require('crypto');
  const demo = process.env.SEED_DEMO === '1';
  if (!demo) {
    const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('hex');
    db.prepare('INSERT INTO users (username, full_name, role, password) VALUES (?,?,?,?)').run('admin', 'المدير', 'admin', hash(pw));
    console.log('Created admin user. username: admin  password: ' + pw);
    return;
  }
  let s = 42; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const pick = a => a[Math.floor(rnd() * a.length)], ri = (a, b) => Math.floor(a + rnd() * (b - a + 1));
  const iso = d => d.toISOString().slice(0, 10), addD = n => iso(new Date(Date.now() + n * 864e5));
  const ins = (t, o) => { const k = Object.keys(o); return db.prepare(`INSERT INTO ${t} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; };
  ins('users', { username: 'admin', full_name: 'المدير', role: 'admin', password: hash(process.env.DEMO_PASSWORD||'admin123') });
  ins('users', { username: 'acc', full_name: 'المحاسب', role: 'accountant', password: hash(process.env.DEMO_PASSWORD||'acc123') });
  ins('users', { username: 'viewer', full_name: 'مشاهد', role: 'viewer', password: hash(process.env.DEMO_PASSWORD||'view123') });
  const names = ['أحمد حسن','محمد علي','محمود سعيد','خالد إبراهيم','يوسف عبدالله','عمر فاروق','طارق منصور','سامي رضا','هيثم كمال','ياسر نبيل','بلال أنور','إسلام جمال','مصطفى عادل','حمزة شريف','رامي وليد','كريم صلاح'];
  const comp = ['طلبات','كيتا','ديليفرو','طلبات','طلبات','كيتا'], areas = ['السالمية','حولي','الفروانية','الجهراء','الفحيحيل','مدينة الكويت','الصباحية','خيطان'];
  const dids = names.map((n, i) => ins('drivers', { name: n, mobile: '5' + ri(1000000, 9999999), civil_id: '29' + ri(10000000000, 99999999999), passport_no: 'A' + ri(1000000, 9999999),
    passport_end: addD(ri(-10, 700)), residency_end: addD(ri(-20, 400)), company: comp[i % comp.length], salary: ri(150, 250), com_order: 0.25, start_work: addD(-ri(100, 900)), status: i === 14 ? 'إجازة' : i === 15 ? 'متوقف' : 'نشط' }));
  const cids = dids.slice(0, 14).map((d, i) => ins('cars', { plate: String(ri(10000, 99999)), type: i % 3 ? 'دراجة' : 'سيارة', brand: pick(['تويوتا','هوندا','ياماها','سوزوكي']), chassis: 'CH' + ri(100000, 999999), driver_id: d, insurance_end: addD(ri(-5, 300)), license_end: addD(ri(10, 400)), oil_km: 5000, last_km: ri(5000, 80000), active: 1 }));
  for (let i = 0; i < 60; i++) {
    const d = addD(-i);
    dids.slice(0, 14).forEach((id, k) => { if (rnd() < .85) { const o = ri(8, 35), pf = comp[k % comp.length];
      ins('platform_orders', { day: d, platform: pf, driver_id: id, orders: o, double_orders: ri(0, 4), cancels: ri(0, 3), hours: ri(6, 11), amount: +(o * (1.2 + rnd() * .5)).toFixed(3), cash: +(o * rnd() * .8).toFixed(3), knet: +(o * rnd() * .5).toFixed(3), tips: +(rnd() * 3).toFixed(3) }); } });
  }
  for (let i = 0; i < 40; i++) ins('customers', { name: 'عميل ' + (i + 1), phone: '6' + ri(1000000, 9999999), area: pick(areas), address: 'قطعة ' + ri(1, 9) + ' شارع ' + ri(1, 30), wallet: ri(0, 20), member: rnd() < .3 ? 1 : 0 });
  for (let i = 0; i < 120; i++) ins('deliveries', { order_no: 'D' + (1000 + i), day: addD(-ri(0, 45)), cust_name: 'عميل ' + ri(1, 40), phone: '6' + ri(1000000, 9999999), from_area: pick(areas), to_area: pick(areas), to_address: 'قطعة ' + ri(1, 9), amount: ri(2, 30), delivery_fee: pick([1, 1.5, 2]), pay_type: pick(['نقد','كي نت','محفظة']), driver_id: pick(dids.slice(0, 14)), status: pick(['تم التسليم','تم التسليم','تم التسليم','قيد التوصيل','جديد','ملغي']) });
  for (let i = 0; i < 50; i++) ins('collections', { day: addD(-ri(0, 55)), driver_id: pick(dids.slice(0, 14)), amount: ri(20, 150), method: pick(['نقد','كي نت','تحويل']) });
  for (let i = 0; i < 18; i++) ins('penalties', { day: addD(-ri(0, 55)), driver_id: pick(dids.slice(0, 14)), kind: pick(['مخالفة مرورية','جزاء','حادث','مكافأة']), amount: ri(5, 40) });
  for (let i = 0; i < 6; i++) ins('loans', { day: addD(-ri(5, 100)), driver_id: pick(dids), amount: ri(100, 400), installments: ri(3, 8), paid: ri(0, 100) });
  for (let m = 0; m < 6; m++) {
    const d = iso(new Date(Date.now() - m * 30 * 864e5));
    ['رواتب','وقود','صيانة','إيجار','عمولات منصات','تأمين'].forEach(c => ins('ledger', { day: d, kind: 'مصروف', category: c, amount: ri(300, 2500), statement: c + ' شهري' }));
    ins('ledger', { day: d, kind: 'إيراد', category: 'عمولات منصات', amount: ri(6000, 9000), statement: 'مستحقات المنصات' });
    ins('ledger', { day: d, kind: 'إيراد', category: 'مبيعات توصيل', amount: ri(1500, 3000), statement: 'توصيل مباشر' });
  }
};
