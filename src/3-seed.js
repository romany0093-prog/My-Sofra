
/* ---------- 3. Seed: demo data (offline demo mode, and the source of supabase/seed.sql) ---------- */
const GOVS = [
  { id: 'cairo', name: { ar: 'القاهرة', en: 'Cairo' }, areas: [
    { id: 'nasr', name: { ar: 'مدينة نصر', en: 'Nasr City' }, lat: 30.0566, lng: 31.3302, fee: 25 },
    { id: 'heliopolis', name: { ar: 'مصر الجديدة', en: 'Heliopolis' }, lat: 30.0911, lng: 31.3226, fee: 25 },
    { id: 'maadi', name: { ar: 'المعادي', en: 'Maadi' }, lat: 29.9602, lng: 31.2569, fee: 30 },
    { id: 'tagamoa', name: { ar: 'التجمع الخامس', en: 'New Cairo' }, lat: 30.0074, lng: 31.4913, fee: 35 },
    { id: 'shubra', name: { ar: 'شبرا', en: 'Shubra' }, lat: 30.0866, lng: 31.2445, fee: 25 },
    { id: 'zamalek', name: { ar: 'الزمالك', en: 'Zamalek' }, lat: 30.0609, lng: 31.2197, fee: 30 }
  ] },
  { id: 'giza', name: { ar: 'الجيزة', en: 'Giza' }, areas: [
    { id: 'dokki', name: { ar: 'الدقي', en: 'Dokki' }, lat: 30.0384, lng: 31.2123, fee: 25 },
    { id: 'mohandessin', name: { ar: 'المهندسين', en: 'Mohandessin' }, lat: 30.0566, lng: 31.2001, fee: 25 },
    { id: 'haram', name: { ar: 'الهرم', en: 'Haram' }, lat: 29.9929, lng: 31.1569, fee: 30 },
    { id: 'faisal', name: { ar: 'فيصل', en: 'Faisal' }, lat: 30.0131, lng: 31.1729, fee: 25 },
    { id: 'october', name: { ar: '6 أكتوبر', en: '6th of October' }, lat: 29.9285, lng: 30.9188, fee: 35 },
    { id: 'zayed', name: { ar: 'الشيخ زايد', en: 'Sheikh Zayed' }, lat: 30.0444, lng: 30.9826, fee: 35 }
  ] }
];
const CUISINES = [
  { id: 'egyptian', em: '🥘', name: { ar: 'أكل مصري', en: 'Egyptian' } },
  { id: 'mahshi', em: '🫑', name: { ar: 'محاشي', en: 'Stuffed veg' } },
  { id: 'grills', em: '🍢', name: { ar: 'مشويات', en: 'Grills' } },
  { id: 'seafood', em: '🐟', name: { ar: 'أسماك', en: 'Seafood' } },
  { id: 'baked', em: '🥐', name: { ar: 'مخبوزات', en: 'Bakery' } },
  { id: 'sweets', em: '🍮', name: { ar: 'حلويات', en: 'Desserts' } },
  { id: 'breakfast', em: '🍳', name: { ar: 'فطار', en: 'Breakfast' } },
  { id: 'healthy', em: '🥗', name: { ar: 'صحي ودايت', en: 'Healthy' } },
  { id: 'frozen', em: '🧊', name: { ar: 'مجمدات جاهزة', en: 'Frozen meals' } }
];
const areaById = (id) => { for (const g of GOVS) { const a = g.areas.find((x) => x.id === id); if (a) return Object.assign({ gov: g.id }, a); } return null; };
const govOfArea = (id) => GOVS.find((g) => g.areas.some((a) => a.id === id));

function seedDB() {
  const now = Date.now(), H = 36e5, D = 864e5;
  const plans = [
    { id: 'starter', name: { ar: 'Starter', en: 'Starter' }, price: 299, days: 30, active: true, maxProducts: 30, features: { ar: 'صفحة مطبخ ومنيو واستقبال طلبات', en: 'Kitchen page, menu and orders' } },
    { id: 'growth', name: { ar: 'Growth', en: 'Growth' }, price: 599, days: 30, active: true, maxProducts: 100, features: { ar: 'كل مميزات Starter + تقارير مفصلة وحسابات موظفين', en: 'Starter + detailed reports and staff accounts' } },
    { id: 'premium', name: { ar: 'Premium', en: 'Premium' }, price: 999, days: 30, active: true, maxProducts: 500, features: { ar: 'كل مميزات Growth + أولوية ظهور وشارة مميز وتحليلات', en: 'Growth + priority listing, featured badge and analytics' } }
  ];
  const users = [
    { id: 'u_admin', role: 'admin', name: 'مدير المنصة', username: 'admin', phone: '201000000001', password: 'admin123', phoneVerified: true, status: 'active' },
    { id: 'u_fin', role: 'finance', name: 'منى – المالية', username: 'finance', phone: '201000000002', password: '123456', phoneVerified: true, status: 'active' },
    { id: 'u_sup', role: 'support', name: 'كريم – الدعم', username: 'support', phone: '201000000003', password: '123456', phoneVerified: true, status: 'active' },
    { id: 'u_cust', role: 'customer', name: 'سارة أحمد', username: 'sara', phone: '201001234567', email: 'sara@example.com', password: '123456', phoneVerified: true, status: 'active' },
    { id: 'u_cust2', role: 'customer', name: 'محمد علي', username: 'mohamed', phone: '201112345678', password: '123456', phoneVerified: true, status: 'active' },
    { id: 'u_cr1', role: 'courier', name: 'أحمد سمير', username: 'ahmed', phone: '201223456789', password: '123456', phoneVerified: true, status: 'active', vehicle: 'motorcycle', online: true, areas: ['nasr', 'heliopolis', 'tagamoa', 'shubra'] },
    { id: 'u_cr2', role: 'courier', name: 'يوسف حسن', username: 'youssef', phone: '201234567890', password: '123456', phoneVerified: true, status: 'active', vehicle: 'bicycle', online: false, areas: ['dokki', 'mohandessin', 'zamalek', 'faisal', 'haram'] }
  ];
  const K = [
    ['k1', 'u_ch1', 'om_ali', { ar: 'مطبخ أم علي', en: "Om Ali's Kitchen" }, 'home', 'nasr', ['egyptian', 'mahshi'], 'mahshi', { ar: 'أكل بيتي على أصوله من ٢٠ سنة: محاشي وملوخية وفتة بالطريقة اللي اتربينا عليها.', en: 'Proper home food for 20 years: mahshi, molokhia and fatta the way we grew up with.' }, 4.8, 126, 'premium', true, true],
    ['k2', 'u_ch2', 'chef_hany', { ar: 'شيف هاني للمشويات', en: 'Chef Hany Grills' }, 'commercial', 'heliopolis', ['grills', 'egyptian'], 'grill', { ar: 'كفتة وطرب وريش على الفحم، متبلة بخلطتنا الخاصة.', en: 'Charcoal kofta, tarb and lamb chops in our house marinade.' }, 4.6, 88, 'growth', true, true],
    ['k3', 'u_ch3', 'nona', { ar: 'حلويات نونا', en: "Nona's Sweets" }, 'home', 'maadi', ['sweets', 'baked'], 'sweets', { ar: 'بسبوسة وأم علي وكيك بيتي طازة كل يوم.', en: 'Basbousa, om ali and homemade cakes, fresh daily.' }, 4.9, 64, 'starter', false, true],
    ['k4', 'u_ch4', 'bahr', { ar: 'سمك البحر – أم يوسف', en: "Om Youssef's Seafood" }, 'home', 'dokki', ['seafood'], 'fish', { ar: 'سمك مشوي وصيادية وشوربة جمبري زي إسكندرية.', en: 'Grilled fish, sayadeya and shrimp soup, Alexandria style.' }, 4.5, 41, 'growth', true, false],
    ['k5', 'u_ch5', 'fitbox', { ar: 'فيت بوكس', en: 'Fit Box' }, 'commercial', 'tagamoa', ['healthy', 'breakfast'], 'salad', { ar: 'وجبات صحية محسوبة السعرات، مناسبة للدايت والجيم.', en: 'Calorie-counted healthy meals for diet and gym.' }, 4.4, 37, 'starter', false, true],
    ['k6', 'u_ch6', 'teta', { ar: 'فطار تيتة', en: "Teta's Breakfast" }, 'home', 'mohandessin', ['breakfast', 'baked'], 'breakfast', { ar: 'فول وطعمية وبيض بالبسطرمة وفطير مشلتت.', en: 'Foul, taameya, eggs with pastrami and feteer.' }, 0, 0, 'starter', true, true]
  ];
  const kitchens = [], sections = [], products = [];
  const SEC = {
    k1: [['محاشي', 'Mahshi', [['محشي مشكل (كيلو)', 'Mixed mahshi (1 kg)', 'mahshi', 180, 'كوسة وباذنجان وفلفل وورق عنب بخلطة الرز والخضرة.', [['نص كيلو', 'Half kg', -85], ['كيلو', '1 kg', 0], ['٢ كيلو', '2 kg', 170]], [['صوص طماطم زيادة', 'Extra tomato sauce', 15]]], ['ورق عنب (كيلو)', 'Vine leaves (1 kg)', 'mahshi', 200, 'ورق عنب ملفوف صغير بالليمون.', [], []], ['محشي كرنب', 'Cabbage rolls', 'mahshi', 170, 'كرنب ملفوف رفيع بالشبت والكمون.', [], []]]],
      ['أطباق رئيسية', 'Mains', [['ملوخية بالفراخ', 'Molokhia with chicken', 'molokhia', 165, 'ملوخية خضرا بالتقلية ونص فرخة محمرة ورز.', [], [['رز زيادة', 'Extra rice', 20]]], ['فتة لحمة', 'Beef fatta', 'fatta', 220, 'عيش محمص ورز وصلصة خل وتوم ولحمة ضاني.', [], [['لحمة زيادة ١٠٠ جم', 'Extra 100g meat', 70]]], ['صينية مكرونة بشاميل', 'Béchamel pasta tray', 'koshari', 150, 'صينية لـ ٣ أفراد.', [['صغيرة', 'Small', 0], ['كبيرة', 'Large', 90]], []]]]],
    k2: [['مشويات', 'Grills', [['كفتة (ربع كيلو)', 'Kofta (250g)', 'grill', 175, 'كفتة بلدي على الفحم مع عيش وسلطات.', [['ربع', '250g', 0], ['نص', '500g', 165]], [['طحينة', 'Tahini', 15], ['بابا غنوج', 'Baba ghanoush', 20]]], ['ريش ضاني', 'Lamb chops', 'meat', 320, 'ريش ضاني متبلة.', [], []], ['نص فرخة مشوية', 'Half grilled chicken', 'chicken', 140, 'فرخة متبلة بالليمون والتوابل.', [], [['رز بسمتي', 'Basmati rice', 25]]]]],
      ['سندوتشات', 'Sandwiches', [['سندوتش كفتة', 'Kofta sandwich', 'sandwich', 75, 'عيش بلدي وطحينة.', [], []], ['سندوتش شيش طاووق', 'Shish tawook sandwich', 'sandwich', 70, 'بالتومية والمخلل.', [], []]]]],
    k3: [['حلويات شرقي', 'Oriental', [['بسبوسة بالقشطة (صينية)', 'Basbousa with cream (tray)', 'cake', 220, 'صينية ٢٤ قطعة.', [], []], ['أم علي', 'Om Ali', 'sweets', 60, 'بالمكسرات والقشطة.', [], [['مكسرات زيادة', 'Extra nuts', 20]]], ['أرز بلبن', 'Rice pudding', 'sweets', 35, 'بالفانيليا والقرفة.', [], []]]],
      ['كيك', 'Cakes', [['كيكة شيكولاتة', 'Chocolate cake', 'cake', 350, 'كيكة ٢٢ سم بالجاناش.', [['٢٢ سم', '22 cm', 0], ['٢٦ سم', '26 cm', 120]], []]]]],
    k4: [['أسماك', 'Fish', [['بلطي مشوي (كيلو)', 'Grilled tilapia (1 kg)', 'fish', 190, 'مع رز صيادية وسلطة.', [], []], ['صيادية', 'Sayadeya', 'fish', 210, 'رز صيادية بالبصل وفيليه.', [], []], ['شوربة جمبري', 'Shrimp soup', 'soup', 120, 'شوربة كريمي.', [], []]]]],
    k5: [['وجبات صحية', 'Healthy meals', [['صدور فراخ جريل + خضار', 'Grilled chicken + veg', 'chicken', 140, '٤٥٠ سعر حراري.', [], [['أفوكادو', 'Avocado', 35]]], ['سلطة سيزر', 'Caesar salad', 'salad', 110, 'بصوص لايت.', [], []]]], ['مشروبات', 'Drinks', [['سموذي فراولة', 'Strawberry smoothie', 'drink', 55, 'بدون سكر.', [], []]]]],
    k6: [['فطار', 'Breakfast', [['طبق فول بالزيت الحار', 'Foul with chili oil', 'breakfast', 30, '', [], []], ['طعمية (٦ أقراص)', 'Taameya (6)', 'breakfast', 25, '', [], []], ['بيض بالبسطرمة', 'Eggs with pastrami', 'breakfast', 65, '', [], []]]], ['مخبوزات', 'Bakery', [['فطير مشلتت', 'Feteer meshaltet', 'bread', 120, 'بالعسل والقشطة والجبنة القديمة.', [], []]]]]
  };
  K.forEach(([id, owner, username, name, type, area, cuisines, art, bio, rating, rcount, plan, selfDel, platDel], i) => {
    const a = areaById(area), g = govOfArea(area);
    users.push({ id: owner, role: 'chef', name: L(name).replace(/^(مطبخ|حلويات|شيف|فطار|سمك البحر –)\s*/, '') || L(name), username, phone: '20100555000' + (i + 1), password: '123456', phoneVerified: true, status: 'active', kitchenId: id });
    const near = g.areas.slice(0, 4).map((x) => x.id); if (!near.includes(area)) near.push(area);
    kitchens.push({ id, ownerId: owner, name, type, gov: g.id, area, lat: a.lat + 0.004 * (i % 3), lng: a.lng - 0.003 * (i % 2), areasServed: near, address: { ar: 'العنوان يظهر بعد الطلب', en: 'Address shown after ordering' },
      phone: '20100555000' + (i + 1), whatsapp: '20100555000' + (i + 1), cuisines, art, bio, color: ART_BG[i % 6][1], status: i === 5 ? 'active' : 'active', open: '10:00', close: i === 5 ? '15:00' : '23:00',
      selfDelivery: selfDel, platformDelivery: platDel, minOrder: [100, 150, 80, 150, 120, 60][i], prepMin: [60, 40, 45, 50, 30, 25][i], commission: i === 1 ? 8 : null,
      rating, ratingCount: rcount, planId: plan, subEnd: iso(now + (i === 4 ? 4 : 20 + i) * D), createdAt: iso(now - (120 - i * 10) * D), docs: [] });
    (SEC[id] || []).forEach(([sar, sen, items], si) => {
      const sid = id + '_s' + si; sections.push({ id: sid, kitchenId: id, name: { ar: sar, en: sen }, sort: si });
      items.forEach(([par, pen, kind, price, desc, variants, addons], pi) => {
        products.push({ id: sid + '_p' + pi, kitchenId: id, sectionId: sid, name: { ar: par, en: pen }, desc: { ar: desc, en: '' }, art: kind, price,
          variants: variants.map(([va, ve, dp], vi) => ({ id: 'v' + vi, name: { ar: va, en: ve }, delta: dp })),
          addons: addons.map(([aa, ae, ap], ai) => ({ id: 'a' + ai, name: { ar: aa, en: ae }, price: ap })),
          available: !(id === 'k1' && pi === 2 && si === 0), prepMin: kitchens[kitchens.length - 1].prepMin, dailyLimit: null, sort: pi });
      });
    });
  });
  // a pending kitchen for the admin review queue
  users.push({ id: 'u_ch7', role: 'chef', name: 'هبة', username: 'heba', phone: '201005550007', password: '123456', phoneVerified: true, status: 'active', kitchenId: 'k7' });
  kitchens.push({ id: 'k7', ownerId: 'u_ch7', name: { ar: 'مطبخ هبة', en: "Heba's Kitchen" }, type: 'home', gov: 'giza', area: 'faisal', lat: 30.0131, lng: 31.1729, areasServed: ['faisal', 'haram'], cuisines: ['egyptian'], art: 'rice', bio: { ar: 'أكل بيتي يومي.', en: 'Daily home food.' }, color: '#C9633F', status: 'pending', open: '12:00', close: '22:00', selfDelivery: true, platformDelivery: false, minOrder: 80, prepMin: 50, commission: null, rating: 0, ratingCount: 0, planId: 'starter', subEnd: null, createdAt: iso(now - 2 * H), docs: ['بطاقة الرقم القومي', 'صورة المطبخ'] });
  users.push({ id: 'u_staff1', role: 'staff', name: 'رحمة (مساعدة)', username: 'rahma', phone: '201005550101', password: '123456', phoneVerified: true, status: 'active', kitchenId: 'k1', perms: ['orders'] });

  const addresses = [
    { id: 'ad1', userId: 'u_cust', label: 'home', name: 'سارة أحمد', phone: '201001234567', gov: 'cairo', area: 'nasr', street: 'شارع عباس العقاد', building: '12', floor: '4', apt: '8', landmark: 'فوق صيدلية العزبي', lat: 30.0601, lng: 31.3372, isDefault: true },
    { id: 'ad2', userId: 'u_cust', label: 'work', name: 'سارة أحمد', phone: '201001234567', gov: 'cairo', area: 'heliopolis', street: 'شارع الثورة', building: '45', floor: '2', apt: '3', landmark: 'جنب البنك الأهلي', lat: 30.0905, lng: 31.3285, isDefault: false },
    { id: 'ad3', userId: 'u_cust2', label: 'home', name: 'محمد علي', phone: '201112345678', gov: 'giza', area: 'dokki', street: 'شارع التحرير', building: '7', floor: 'أرضي', apt: '1', landmark: 'أمام مترو الدقي', lat: 30.0389, lng: 31.2117, isDefault: true }
  ];
  const subs = kitchens.filter((k) => k.subEnd).map((k, i) => ({ id: 'sub' + i, kitchenId: k.id, planId: k.planId, start: iso(new Date(k.subEnd).getTime() - 30 * D), end: k.subEnd, amount: plans.find((p) => p.id === k.planId).price, status: 'active', paidAt: iso(new Date(k.subEnd).getTime() - 30 * D) }));
  const db = { v: 3, settings: { commissionRate: 10, commissionOnDiscount: 'before', platformDeliveryFeeShare: 100, courierFeePerOrder: 20, paymentMode: 'simulated', otpMode: 'demo', demoAccounts: true, cancelFreeUntil: 'accepted', supportPhone: '201000000000', reviewWindowDays: 7 },
    govs: GOVS, plans, users, kitchens, sections, products, addresses, subs, orders: [], payments: [], refunds: [], tasks: [], ledger: [], reviews: [], tickets: [], notifs: [], audit: [], otps: [] };
  // history: a few delivered orders so dashboards and reports have data
  const mk = (cust, kId, lines, daysAgo, pay, mode, status) => {
    const k = kitchens.find((x) => x.id === kId), ad = addresses.find((x) => x.userId === cust);
    const items = lines.map(([pid, qty]) => { const p = products.find((x) => x.id === pid); return { productId: pid, name: p.name, unit: p.price, qty, variant: null, addons: [], lineTotal: p.price * qty }; });
    const sub = sum(items, (x) => x.lineTotal), fee = mode === 'platform' ? areaById(ad.area).fee : 20, rate = k.commission == null ? 10 : k.commission;
    const at = now - daysAgo * D - (daysAgo % 5) * H; const com = round2(sub * rate / 100);
    const o = { id: 'o' + (db.orders.length + 1), ref: 'MS-' + (1040 + db.orders.length), customerId: cust, kitchenId: kId, address: Object.assign({}, ad), items, subtotal: sub, deliveryFee: fee, discount: 0, total: sub + fee, commissionRate: rate, commission: com, kitchenNet: round2(sub - com),
      payMethod: pay, payStatus: pay === 'online' ? 'paid' : 'cash_collected', status, deliveryMode: mode, prepEta: k.prepMin, notes: '', createdAt: iso(at), updatedAt: iso(at + 2 * H), cashCollector: pay === 'cod' ? (mode === 'platform' ? 'courier' : 'kitchen') : null,
      history: [{ from: null, to: 'new', by: cust, at: iso(at) }, { from: 'new', to: 'accepted', by: k.ownerId, at: iso(at + 5 * 6e4) }, { from: 'accepted', to: 'delivered', by: 'system', at: iso(at + 2 * H) }] };
    db.orders.push(o);
    if (pay === 'online') db.payments.push({ id: 'pay' + o.id, orderId: o.id, method: 'card', amount: o.total, status: 'paid', txn: 'SIM-' + o.ref, idemKey: 'seed-' + o.id, createdAt: o.createdAt });
    db.ledger.push({ id: 'l' + db.ledger.length, ref: 'LG-' + o.ref + '-N', party: 'kitchen', partyId: kId, type: 'order_net', amount: o.kitchenNet, orderId: o.id, at: o.updatedAt, settled: daysAgo > 7 });
    db.ledger.push({ id: 'l' + db.ledger.length, ref: 'LG-' + o.ref + '-C', party: 'platform', partyId: 'platform', type: 'commission', amount: com, orderId: o.id, at: o.updatedAt, settled: true });
    return o;
  };
  const hist = [['u_cust', 'k1', [['k1_s0_p0', 1], ['k1_s1_p0', 1]], 1, 'online', 'platform'], ['u_cust', 'k2', [['k2_s0_p0', 2]], 3, 'cod', 'kitchen'], ['u_cust2', 'k4', [['k4_s0_p0', 1]], 2, 'cod', 'kitchen'],
    ['u_cust', 'k3', [['k3_s0_p1', 3]], 6, 'online', 'platform'], ['u_cust2', 'k1', [['k1_s0_p1', 1]], 8, 'online', 'platform'], ['u_cust2', 'k2', [['k2_s0_p2', 2], ['k2_s1_p0', 2]], 10, 'cod', 'platform'],
    ['u_cust', 'k5', [['k5_s0_p0', 2]], 12, 'online', 'kitchen'], ['u_cust', 'k1', [['k1_s1_p1', 1]], 15, 'cod', 'kitchen'], ['u_cust2', 'k3', [['k3_s1_p0', 1]], 18, 'online', 'platform'], ['u_cust', 'k2', [['k2_s0_p1', 1]], 22, 'online', 'kitchen']];
  hist.forEach((h) => mk(h[0], h[1], h[2], h[3], h[4], h[5], 'delivered'));
  db.reviews.push({ id: 'rv1', orderId: 'o1', kitchenId: 'k1', customerId: 'u_cust', customerName: 'سارة أ.', rating: 5, text: 'المحشي طعمه زي أكل ماما بالظبط، والتوصيل كان سريع.', reply: 'بالهنا والشفا يا سارة ❤️', at: db.orders[0].updatedAt });
  db.reviews.push({ id: 'rv2', orderId: 'o2', kitchenId: 'k2', customerId: 'u_cust', customerName: 'سارة أ.', rating: 4, text: 'الكفتة حلوة جدًا بس الطحينة كانت قليلة.', reply: '', at: db.orders[1].updatedAt });
  db.ledger.push({ id: 'lpay1', ref: 'PO-K1-001', party: 'kitchen', partyId: 'k1', type: 'payout', amount: -300, orderId: null, at: iso(now - 7 * D), settled: true, note: 'تحويل بنكي' });
  db.tickets.push({ id: 't1', ref: 'TK-1001', userId: 'u_cust2', orderId: 'o3', category: 'quality', subject: 'السمك كان بارد', status: 'open', assignee: null, createdAt: iso(now - 30 * 6e4), messages: [{ by: 'u_cust2', text: 'الطلب وصل والسمك بارد خالص.', at: iso(now - 30 * 6e4) }], resolution: '' });
  return db;
}
