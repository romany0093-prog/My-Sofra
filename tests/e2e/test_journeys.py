"""End-to-end journeys in demo mode (no Supabase needed).
Run from the repo root:  python3 tests/e2e/test_journeys.py
Opens index.html directly (file://) with Playwright; set CHROME to use a system Chrome."""
import os, sys, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE = os.environ.get('BASE', (ROOT / 'index.html').as_uri() + '?demo=1')  # demo mode: offline, no Supabase
errors = []
IGNORE = ('tile.openstreetmap', 'unpkg', 'fonts.g', 'ERR_', 'Failed to load resource', 'supabase')


def run():
    with sync_playwright() as p:
        kw = {'headless': True}
        if os.environ.get('CHROME'):
            kw['executable_path'] = os.environ['CHROME']
        b = p.chromium.launch(**kw)
        ctx = b.new_context(viewport={'width': 1280, 'height': 900}, timezone_id='Africa/Cairo')
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' and not any(x in m.text for x in IGNORE) else None)

        def go(h):
            pg.goto(BASE + '#' + h)
            pg.wait_for_timeout(250)
        ev = pg.evaluate

        go('/')
        ev("DB.kitchens.forEach(k=>{k.open='00:00';k.close='23:59'}); saveDB()")  # open around the clock for the test
        go('/')
        assert 'مطابخ' in pg.inner_text('main'), 'home'

        # 1. customer signs up, verifies the WhatsApp code, adds an address
        go('/register')
        pg.fill('#f-name', 'منى خالد'); pg.fill('#f-phone', '01099998888'); pg.fill('#f-username', 'mona_k')
        pg.fill('#f-password', 'secret123'); pg.fill('#f-password2', 'secret123'); pg.check('input[name=terms]')
        pg.click('#rf button.btn-primary'); pg.wait_for_selector('#demo-code b')
        code = pg.inner_text('#demo-code b').strip()
        for i, c in enumerate(code):
            pg.locator('#otp input').nth(i).fill(c)
        pg.wait_for_selector('#adf'); pg.select_option('#f-area', 'nasr')
        for k, v in {'street': 'مكرم عبيد', 'building': '5', 'floor': '2', 'apt': '4', 'landmark': 'جنب المسجد'}.items():
            pg.fill('#f-' + k, v)
        pg.click('#ads'); pg.wait_for_timeout(300)
        assert ev("DB.addresses.some(a=>a.street==='مكرم عبيد')"), 'address saved'
        assert ev("ME.phoneVerified"), 'phone verified'

        # 2. order from Om Ali, cash on delivery, platform courier
        for pid in ['k1_s0_p0', 'k1_s1_p0']:
            go('/kitchen/k1'); pg.click(f'[data-a=product][data-id={pid}]'); pg.click('#padd'); pg.wait_for_timeout(200)
        go('/cart'); pg.click('input[name=pay][value=cod]'); pg.wait_for_timeout(150)
        pg.click('#place'); pg.wait_for_timeout(300)
        ref = ev("DB.orders[0].ref"); oid = ev("DB.orders[0].id")
        assert ev("DB.orders[0].status") == 'new' and ev("DB.orders[0].deliveryMode") == 'platform'
        assert ev("DB.orders[0].items[0].unit") == 180

        # 3. kitchen accepts → preparing → ready
        ev("SVC.logout()"); go('/login'); pg.click('[data-a=demo-login][data-u=om_ali]'); pg.wait_for_timeout(300)
        go('/k/orders'); assert ref in pg.inner_text('main')
        pg.click(f'[data-a=k-accept][data-id={oid}]'); pg.click('#kas'); pg.wait_for_timeout(200)
        pg.click(f'[data-a=k-prep][data-id={oid}]'); pg.wait_for_timeout(200)
        pg.click(f'[data-a=k-ready][data-id={oid}]'); pg.wait_for_timeout(200)
        assert ev(f"byId('orders','{oid}').status") == 'ready'
        ev("SVC.logout()"); go('/login'); pg.click('[data-a=demo-login][data-u=rahma]'); pg.wait_for_timeout(200)
        go('/k/finance'); assert 'مش متاحة' in pg.inner_text('main'), 'staff blocked from finance'

        # 4. courier accepts, picks up, delivers and collects the right cash
        ev("SVC.logout()"); go('/login'); pg.click('[data-a=demo-login][data-u=ahmed]'); pg.wait_for_timeout(300)
        go('/c'); tid = ev(f"DB.tasks.find(t=>t.orderId==='{oid}').id")
        pg.click(f'[data-a=c-accept][data-id={tid}]'); pg.wait_for_timeout(200)
        assert ev(f"byId('orders','{oid}').status") == 'courier_assigned'
        pg.click(f'[data-a=c-pickup][data-id={tid}]'); pg.click('#layer [data-a=yes]'); pg.wait_for_timeout(200)
        pg.click(f'[data-a=c-deliver][data-id={tid}]'); pg.fill('#f-cash', '1'); pg.click('#cds'); pg.wait_for_timeout(200)
        assert ev(f"byId('orders','{oid}').status") == 'out_for_delivery', 'wrong cash amount rejected'
        pg.fill('#f-cash', str(ev(f"byId('orders','{oid}').total"))); pg.click('#cds'); pg.wait_for_timeout(200)
        assert ev(f"byId('orders','{oid}').status") == 'delivered'
        o = ev(f"byId('orders','{oid}')")
        assert abs(o['commission'] - round(o['subtotal'] * 0.10, 2)) < 0.01, 'commission 10%'
        assert ev(f"DB.ledger.filter(l=>l.orderId==='{oid}').length") >= 4, 'ledger rows'
        assert ev("balanceOf('courier','u_cr1')") < 0, 'courier holds cash'

        # 5. review; online order fails, retried, paid, rejected → refund processed by finance
        ev("SVC.logout()"); ev("setSession(DB.users.find(u=>u.username==='mona_k'))")
        go('/me/order/' + ref); pg.click('[data-a=c-review]'); pg.click('#rvs'); pg.wait_for_timeout(200)
        assert ev(f"DB.reviews.some(r=>r.orderId==='{oid}')")
        go('/kitchen/k2'); pg.click('[data-a=product][data-id=k2_s0_p1]'); pg.click('#padd'); pg.wait_for_timeout(150)
        go('/cart'); pg.click('input[name=pay][value=online]'); pg.wait_for_timeout(150); pg.click('#place'); pg.wait_for_timeout(300)
        assert '/pay/' in pg.url
        pg.click('#pay-fail'); pg.wait_for_timeout(200); oid2 = ev("DB.orders[0].id")
        assert ev(f"byId('orders','{oid2}').status") == 'payment_failed'
        pg.click('[data-a=retry-pay]'); pg.wait_for_timeout(200); pg.click('#pay-ok'); pg.wait_for_timeout(200)
        assert ev(f"byId('orders','{oid2}').status") == 'new' and ev(f"byId('orders','{oid2}').payStatus") == 'paid'
        assert ev(f"DB.payments.filter(x=>x.orderId==='{oid2}').length") == 2, 'one row per attempt'
        ev("SVC.logout()"); ev("setSession(userById('u_ch2'))"); go('/k/orders')
        pg.click(f'[data-a=k-reject][data-id={oid2}]'); pg.fill('#cd-in', 'خلص اللحم'); pg.click('#layer [data-a=yes]'); pg.wait_for_timeout(200)
        assert ev(f"byId('orders','{oid2}').payStatus") == 'refund_pending'
        ev("SVC.logout()"); go('/login'); pg.click('[data-a=demo-login][data-u=finance]'); pg.wait_for_timeout(300)
        go('/admin/finance'); rid = ev(f"DB.refunds.find(r=>r.orderId==='{oid2}').id")
        pg.click(f'[data-a=ad-rf][data-ok="1"][data-id="{rid}"]'); pg.wait_for_timeout(200)
        assert ev(f"byId('orders','{oid2}').payStatus") == 'refunded'

        # 6. expired subscription hides the kitchen from new orders
        ev("kitchenById('k3').subEnd=new Date(Date.now()-1000).toISOString(); saveDB()")
        assert ev("kitchenState(kitchenById('k3'))") == 'unavailable'

        # 7. admin approves the pending kitchen; every page renders
        ev("SVC.logout()"); go('/login'); pg.click('[data-a=demo-login][data-u=admin]'); pg.wait_for_timeout(300)
        go('/admin/kitchens?s=pending'); pg.click('[data-a=ad-k][data-d=approve][data-id=k7]'); pg.wait_for_timeout(200)
        assert ev("kitchenById('k7').status") == 'active'
        for h in ['/admin', '/admin/orders', '/admin/users', '/admin/couriers', '/admin/finance', '/admin/plans', '/admin/zones', '/admin/support', '/admin/reports', '/admin/audit', '/admin/settings', '/notifications']:
            go(h); assert 'حصل خطأ' not in pg.inner_text('body'), h
        go('/admin/orders'); pg.click(f'[data-a=ad-order][data-id={oid}]'); pg.wait_for_timeout(200)
        assert ref in pg.inner_text('#layer')
        ev("SVC.logout()"); ev("setSession(userById('u_ch1'))")
        for h in ['/k', '/k/orders?t=hist', '/k/menu', '/k/finance', '/k/subscription', '/k/reports', '/k/reviews', '/k/staff', '/k/profile', '/k/support']:
            go(h); assert 'حصل خطأ' not in pg.inner_text('body'), h
        go('/k/menu'); pg.click('[data-a=prod-edit][data-id=k1_s0_p0]'); pg.fill('#f-price', '199'); pg.click('#ps2'); pg.wait_for_timeout(200)
        assert ev("productById('k1_s0_p0').price") == 199 and ev(f"byId('orders','{oid}').items[0].unit") == 180, 'order snapshot kept'
        ev("SVC.logout()"); ev("setSession(userById('u_cr1'))")
        for h in ['/c', '/c/history', '/c/earnings', '/c/profile']:
            go(h); assert 'حصل خطأ' not in pg.inner_text('body'), h

        # 8. English (LTR) and mobile width
        ev("SVC.logout()"); pg.set_viewport_size({'width': 390, 'height': 800}); go('/'); pg.click('[data-a=lang]'); pg.wait_for_timeout(200)
        assert ev("document.documentElement.dir") == 'ltr' and 'Kitchens' in pg.inner_text('main')
        for h in ['/search?c=grills', '/kitchen/k2', '/page/plans', '/join']:
            go(h)
        pg.click('[data-a=lang]'); go('/kitchen/k1')
        out = os.environ.get('SHOTS', '/tmp')
        pg.screenshot(path=out + '/sofra-mobile.png')
        pg.set_viewport_size({'width': 1280, 'height': 900}); go('/'); pg.screenshot(path=out + '/sofra-home.png', full_page=True)
        go('/kitchen/k1'); pg.screenshot(path=out + '/sofra-kitchen.png')
        ev("setSession(userById('u_ch1'))"); go('/k/orders'); pg.screenshot(path=out + '/sofra-kdash.png')
        b.close()


run()
if errors:
    print('ERRORS:\n' + '\n'.join(errors)); sys.exit(1)
print('ALL JOURNEYS PASSED')
