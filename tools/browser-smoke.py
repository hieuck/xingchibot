"""Isolated Chromium smoke test. API replies are synthetic, never production.

Requires Python Playwright and a Chromium build supporting unpacked extensions.
Use --playwright-path when Playwright was installed into a scratch --target dir.
Screenshots/report go to --output; the disposable profile stays under TMPDIR.
"""
import argparse
import json
import os
from pathlib import Path
import sys
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--browser', required=True)
parser.add_argument('--playwright-path')
parser.add_argument('--output', required=True)
args = parser.parse_args()
if args.playwright_path:
    sys.path.insert(0, args.playwright_path)
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parent.parent
out = Path(args.output).resolve()
out.mkdir(parents=True, exist_ok=True)
profile = tempfile.mkdtemp(prefix='xingchi-v03-', dir=os.environ.get('TMPDIR'))
fixture = r"""() => {
  globalThis.__qaRequests = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.origin !== 'https://xingchiapi.com') throw new Error('Unexpected fixture origin');
    const token = new Headers(init.headers).get('authorization')?.replace(/^Bearer /, '');
    const id = ({'synthetic-browser-3101':3101,'synthetic-browser-3102':3102})[token];
    const method = init.method || 'GET';
    const path = url.pathname.replace('/api/v1', '') + (url.searchParams.has('period') ? '?period=' + url.searchParams.get('period') : '');
    __qaRequests.push({id, method, path});
    if (!id || method !== 'GET') throw new Error('Unexpected fixture request');
    let data;
    if (path === '/user/profile') data = {id,username:`Synthetic ${id}`,email:`qa-${id}@example.invalid`,balance:id===3101?10:25};
    else if (path === '/user/checkin') data = {enabled:true,claimed_today:true,total_count:3,total_amount:900};
    else if (path === '/usage/stats?period=today') data = {total_requests:4,total_tokens:90,total_cost:0.2,actual_cost:id===3101?0.1:0.3};
    else if (path === '/lottery') data = {enabled:true,available_tickets:0,available_blind_boxes:1,daily_limit:10,draws_today:3,remaining_today:7};
    else if (path === '/lottery/blind-box') data = {enabled:true,available:1};
    else if (path === '/user/dedicated-balance') data = {enabled:true,balance:8};
    else if (path === '/user/welfare') data = {rebate:{enabled:true,rebated:300}};
    else throw new Error('Unknown fixture endpoint');
    return new Response(JSON.stringify({code:0,data}),{status:200,headers:{'content-type':'application/json'}});
  };
}"""
report = {'api': 'SYNTHETIC: worker fetch fixture; no production API calls', 'checks': [], 'screenshots': []}
errors = []

def check(name, condition):
    assert condition, name
    report['checks'].append(name)

def state(page):
    result = page.evaluate("() => chrome.runtime.sendMessage({type:'state:get'})")
    assert result.get('ok'), result
    return result['state']

def screenshot(page, name):
    path = out / name
    page.screenshot(path=str(path), full_page=True)
    report['screenshots'].append(str(path))

with sync_playwright() as pw:
    def launch():
        context = pw.chromium.launch_persistent_context(
            profile, executable_path=args.browser, headless=True,
            viewport={'width':1440,'height':1000},
            args=[f'--disable-extensions-except={root}',f'--load-extension={root}',
                  '--host-resolver-rules=MAP xingchiapi.com ~NOTFOUND', '--no-first-run'],
        )
        context.route('https://xingchiapi.com/**', lambda route: route.fulfill(status=200, content_type='text/html', body='<html><body>Trang đăng nhập tổng hợp cho QA</body></html>'))
        context.on('page', lambda page: page.on('pageerror', lambda error: errors.append(str(error))))
        worker = context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
        worker.evaluate(fixture)
        return context, worker, worker.url.split('/')[2]
    context = None
    try:
        context, worker, extension_id = launch()
        report['browser'] = context.browser.version
        report['extensionVersion'] = worker.evaluate('chrome.runtime.getManifest().version')
        popup = context.new_page()
        popup.goto(f'chrome-extension://{extension_id}/popup.html')
        expect(popup.locator('#open-dashboard')).to_be_enabled()
        check('fresh profile is empty', len(state(popup)['accounts']) == 0)
        labels = ['Nhóm A <img src=x onerror=alert(1)>', 'Nhóm B']
        for index, account_id in enumerate([3101, 3102]):
            with context.expect_page() as login_opened:
                popup.locator('#add-account').click()
            login = login_opened.value
            login.wait_for_load_state()
            expect(popup.locator('#add-account')).to_be_enabled()
            login.evaluate('(token) => { localStorage.setItem("auth_token", token); localStorage.setItem("refresh_token", token + "-refresh"); }', f'synthetic-browser-{account_id}')
            expect(popup.locator('#candidate-id')).to_have_text(str(account_id), timeout=10000)
            check(f'login session waits for confirmation for {account_id}', len(state(popup)['accounts']) == index)
            popup.locator('#candidate-label').fill(labels[index])
            popup.locator('#confirm-account').click()
            expect(popup.locator('#accounts > li')).to_have_count(index + 1)
            expect(popup.locator('#open-dashboard')).to_be_enabled()
        check('new accounts default to automatic checkin and spin enabled', all(a['enabled'] and a['spinEnabled'] for a in state(popup)['accounts']))
        with context.expect_page() as opened:
            popup.locator('#open-dashboard').click()
        dashboard = opened.value
        dashboard.wait_for_load_state()
        expect(dashboard.locator('#account-total')).to_have_text('2')
        expect(dashboard.locator('#account-list > *')).to_have_count(2)
        check('HTML-like labels stay text, not elements', dashboard.locator('#account-list img').count() == 0)
        before = worker.evaluate('__qaRequests.length')
        dashboard.locator('#account-search').fill('3102')
        expect(dashboard.locator('#account-list > *')).to_have_count(1)
        dashboard.locator('#account-search').fill('')
        dashboard.locator('#account-sort').select_option('balance-desc')
        check('view controls do not call the API', worker.evaluate('__qaRequests.length') == before)
        dashboard.locator('#refresh-all').click()
        expect(dashboard.locator('#refresh-all')).to_be_enabled(timeout=15000)
        refreshed = state(dashboard)
        check('refresh queue finishes for every account', not refreshed['queue']['running'] and all(a.get('usageCheckedAt') for a in refreshed['accounts']))
        expect(dashboard.locator('#account-list > *')).to_have_count(2)
        check('read-only refresh has no POST', all(r['method'] == 'GET' for r in worker.evaluate('__qaRequests')))
        check('sort puts larger balance first', 'Nhóm B' in dashboard.locator('#account-list > *').first.inner_text())
        check('summary uses real worker state', dashboard.locator('#balance-total').inner_text().startswith('35'))
        dashboard.locator('#low-balance').fill('20')
        dashboard.locator('#quiet-start').select_option('0')
        dashboard.locator('#quiet-end').select_option('0')
        dashboard.locator('#save-alert-settings').click()
        expect(dashboard.locator('#attention-total')).to_have_text('1')
        check('native toolbar badge matches attention count', dashboard.evaluate("() => chrome.action.getBadgeText({})") == '1')
        check('desktop notifications remain opt-in', not state(dashboard)['alertSettings']['desktop'])
        dashboard.locator('#low-balance').fill('17')
        state(dashboard)
        expect(dashboard.locator('#low-balance')).to_have_value('17')
        check('state update preserves unsaved settings', True)
        dashboard.locator('#low-balance').fill('20')
        dashboard.locator('#save-alert-settings').click()
        expect(dashboard.locator('#save-alert-settings')).to_be_enabled()
        public = json.dumps(state(dashboard))
        check('public state excludes synthetic credentials', 'synthetic-browser-' not in public)
        history_ids = {event['id'] for event in state(dashboard)['history']}
        check('journal records account and queue work', len(history_ids) >= 5)
        for width, height, name in [(1440,1000,'dashboard-desktop.png'),(390,844,'dashboard-mobile.png')]:
            dashboard.set_viewport_size({'width':width,'height':height})
            check(f'no page overflow at width {width}', dashboard.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            screenshot(dashboard,name)
        popup.set_viewport_size({'width':480,'height':900})
        screenshot(popup,'popup.png')
        report['requestsBeforeRestart'] = worker.evaluate('__qaRequests')
        context.close()
        context = None
        context, worker, restored_id = launch()
        check('extension identity stable across full browser restart', extension_id == restored_id)
        dashboard = context.new_page()
        dashboard.goto(f'chrome-extension://{extension_id}/dashboard.html')
        expect(dashboard.locator('#account-total')).to_have_text('2')
        restored = state(dashboard)
        check('full browser restart retains connected accounts', all(a['status'] == 'ready' for a in restored['accounts']))
        check('full browser restart retains journal', history_ids.issubset({e['id'] for e in restored['history']}))
        check('full browser restart retains alert settings', restored['alertSettings']['lowBalance'] == 20)
        check('dashboard open makes no upstream call', worker.evaluate('__qaRequests.length') == 0)
        dashboard.once('dialog', lambda dialog: dialog.dismiss())
        dashboard.locator('#clear-history').click()
        check('cancel clear preserves history', len(state(dashboard)['history']) > 0)
        dashboard.once('dialog', lambda dialog: dialog.accept())
        dashboard.locator('#clear-history').click()
        expect(dashboard.locator('#clear-history')).to_be_disabled()
        check('confirmed clear removes journal', state(dashboard)['history'] == [])
        check('no page JavaScript errors', errors == [])
        report['status'] = 'PASS'
    except Exception as error:
        report['status'] = 'FAIL'
        report['error'] = str(error)
        report['pageErrors'] = errors
        try:
            report['requestsAtFailure'] = worker.evaluate('__qaRequests')
            report['fetchType'] = worker.evaluate('String(globalThis.fetch).slice(0, 120)')
        except Exception:
            pass
        if context:
            for i, page in enumerate(context.pages):
                try:
                    screenshot(page, f'failure-{i}.png')
                except Exception:
                    pass
        raise
    finally:
        if context:
            context.close()
        report['checkCount'] = len(report['checks'])
        (out / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
        print(json.dumps(report, ensure_ascii=True, indent=2))
