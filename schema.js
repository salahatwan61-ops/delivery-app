// Resource definitions: drive DB schema, API, and UI forms.
// types: text, num, date, select, bool
const R = {
  drivers: { title: 'السائقون', icon: '🧑‍✈️', fields: [
    ['name','الاسم','text',1],['mobile','الجوال','text'],['civil_id','الرقم المدني','text'],['passport_no','رقم الجواز','text'],
    ['passport_end','انتهاء الجواز','date'],['residency_end','انتهاء الإقامة','date'],['company','الشركة/العقد','select',0,['طلبات','كيتا','ديليفرو','مباشر']],
    ['salary','الراتب','num'],['com_order','عمولة الطلب','num'],['start_work','تاريخ المباشرة','date'],
    ['status','الحالة','select',0,['نشط','إجازة','متوقف']],['notes','ملاحظات','text']], list:['name','mobile','company','salary','residency_end','status'] },
  cars: { title: 'السيارات والدراجات', icon: '🚗', fields: [
    ['plate','رقم اللوحة','text',1],['type','النوع','select',0,['سيارة','دراجة']],['brand','الماركة','text'],['chassis','رقم الشاصي','text'],
    ['driver_id','السائق','ref:drivers'],['insurance_end','انتهاء التأمين','date'],['license_end','انتهاء الرخصة','date'],
    ['oil_km','تغيير الزيت كل (كم)','num'],['last_km','آخر قراءة','num'],['active','نشطة','bool']], list:['plate','type','brand','driver_id','insurance_end','last_km'] },
  platform_orders: { title: 'طلبات المنصات', icon: '📦', fields: [
    ['day','التاريخ','date',1],['platform','المنصة','select',1,['طلبات','كيتا','ديليفرو']],['driver_id','السائق','ref:drivers',1],
    ['orders','عدد الطلبات','num'],['double_orders','طلبات مزدوجة','num'],['cancels','ملغاة','num'],['hours','ساعات العمل','num'],
    ['amount','قيمة المبيعات','num'],['cash','نقد','num'],['knet','كي نت','num'],['tips','إكراميات','num']], list:['day','platform','driver_id','orders','cancels','hours','amount'] },
  deliveries: { title: 'طلبات التوصيل المباشرة', icon: '🛵', fields: [
    ['order_no','رقم الطلب','text'],['day','التاريخ','date',1],['cust_name','اسم العميل','text',1],['phone','الهاتف','text'],
    ['from_area','من (منطقة)','text'],['to_area','إلى (منطقة)','text'],['to_address','العنوان','text'],['amount','المبلغ','num'],['delivery_fee','أجرة التوصيل','num'],
    ['pay_type','طريقة الدفع','select',0,['نقد','كي نت','محفظة']],['driver_id','السائق','ref:drivers'],
    ['status','الحالة','select',0,['جديد','قيد التوصيل','تم التسليم','ملغي']],['notes','ملاحظات','text']], list:['order_no','day','cust_name','to_area','amount','driver_id','status'] },
  customers: { title: 'العملاء', icon: '👥', fields: [
    ['name','الاسم','text',1],['phone','الهاتف','text',1],['area','المنطقة','text'],['address','العنوان','text'],['wallet','رصيد المحفظة','num'],['member','عضوية','bool']], list:['name','phone','area','wallet','member'] },
  collections: { title: 'التحصيلات', icon: '💵', fields: [
    ['day','التاريخ','date',1],['driver_id','السائق','ref:drivers',1],['amount','المبلغ','num',1],['method','الطريقة','select',0,['نقد','كي نت','تحويل']],['notes','ملاحظات','text']], list:['day','driver_id','amount','method','notes'] },
  penalties: { title: 'المخالفات والجزاءات', icon: '⚠️', fields: [
    ['day','التاريخ','date',1],['driver_id','السائق','ref:drivers',1],['kind','النوع','select',0,['مخالفة مرورية','جزاء','حادث','مكافأة']],['amount','المبلغ','num',1],['notes','ملاحظات','text']], list:['day','driver_id','kind','amount','notes'] },
  loans: { title: 'السلف والأقساط', icon: '🏦', fields: [
    ['day','التاريخ','date',1],['driver_id','السائق','ref:drivers',1],['amount','المبلغ','num',1],['installments','عدد الأقساط','num'],['paid','المسدد','num'],['notes','ملاحظات','text']], list:['day','driver_id','amount','installments','paid'] },
  ledger: { title: 'المصروفات والإيرادات', icon: '📒', fields: [
    ['day','التاريخ','date',1],['kind','النوع','select',1,['مصروف','إيراد']],['category','البند','select',0,['رواتب','وقود','صيانة','إيجار','عمولات منصات','تأمين','مبيعات توصيل','أخرى']],
    ['amount','المبلغ','num',1],['driver_id','السائق','ref:drivers'],['statement','البيان','text']], list:['day','kind','category','amount','statement'] },
  users: { title: 'المستخدمون', icon: '🔐', admin:true, fields: [
    ['username','اسم المستخدم','text',1],['full_name','الاسم','text'],['role','الصلاحية','select',1,['admin','accountant','viewer']],['password','كلمة المرور','text']], list:['username','full_name','role'] },
};
module.exports = R;
