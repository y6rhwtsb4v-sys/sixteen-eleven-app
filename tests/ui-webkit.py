# The main journey in WebKit (the iPhone's engine family): WebKitGTK through WebKitWebDriver under Xvfb.
#   npm run build && python3 tests/ui-webkit.py [folder for pictures]
import functools, http.server, os, shutil, subprocess, sys, tempfile, threading, time
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
os.makedirs(out, exist_ok=True)
for k in ['WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS', 'WEBKIT_DISABLE_COMPOSITING_MODE', 'WEBKIT_DISABLE_DMABUF_RENDERER']:
    os.environ[k] = '1'


class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.wasm': 'application/wasm', '.js': 'text/javascript'}

    def log_message(self, *a):
        pass


# DARK=1 asks GTK for its dark theme, which WebKit passes on to the page.
if os.environ.get('DARK'):
    os.environ['GTK_THEME'] = 'Adwaita:dark'
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=os.path.join(root, 'dist/app')))
threading.Thread(target=server.serve_forever, daemon=True).start()
display = ':%d' % (90 + os.getpid() % 9)
xvfb = subprocess.Popen(['Xvfb', display, '-screen', '0', '1300x1100x24'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
os.environ['DISPLAY'] = display
time.sleep(1.5)
checks, failures, d = 0, [], None


def js(code, *args):
    return d.execute_script(code, *args)


def wait(cond, t=90):
    start = time.time()
    while time.time() - start < t:
        if js('return !!(' + cond + ')'):
            return
        time.sleep(.2)
    raise Exception('timed out waiting for ' + cond)


def press(name, scope='document'):
    ok = js("""const all = [...document.querySelectorAll('dialog[open]:not(.closing)')];
      const root = all.pop() || document;
      const b = [...root.querySelectorAll('button')].find(b => !b.disabled && b.getClientRects().length
        && new RegExp(arguments[0]).test((b.getAttribute('aria-label') || b.innerText).trim()));
      if (b) b.click(); return !!b;""", name)
    if not ok:
        raise Exception('no button ' + name)
    time.sleep(.5)


def check(what, ok, got=''):
    global checks
    if ok:
        checks += 1
        print('ok   ', what)
    else:
        failures.append(what)
        print('FAIL ', what, got)


def day():
    return js("return document.querySelector('.day h1').textContent")


def shot(name):
    d.save_screenshot(os.path.join(out, name + '.png'))


try:
    o = Options()
    o.binary_location = '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser'
    o.add_argument('--automation')
    d = webdriver.WebKitGTK(options=o, service=Service('/usr/bin/WebKitWebDriver'))
    d.set_window_size(393, 900)
    url = 'http://127.0.0.1:%d/' % server.server_address[1]
    d.get(url)
    wait("document.documentElement.dataset.ready")
    print('engine', js('return navigator.userAgent'))
    print('dark' if js("return matchMedia('(prefers-color-scheme: dark)').matches") else 'light')
    watch = """window.__e = []; addEventListener('error', e => __e.push(e.message));
      addEventListener('unhandledrejection', e => __e.push(String(e.reason)));
      document.addEventListener('securitypolicyviolation', e => __e.push('CSP ' + e.violatedDirective + ' ' + e.blockedURI));
      const click = HTMLInputElement.prototype.click;
      HTMLInputElement.prototype.click = function () { if (this.type !== 'file') click.call(this); };"""
    js(watch)
    shot('1-first-run')
    for key in '2000':
        press('^%s$' % key)
    press('^Use 2,000 a day$')
    check('first run', day() == '2,000 calories left today', day())

    press('^Food$')
    field = d.find_element(By.CSS_SELECTOR, 'dialog[open] input.search')
    field.send_keys('320 burrito')
    time.sleep(1.5)
    press('^Add .burrito. as 320')
    check('a named number', day() == '1,680 calories left today', day())

    press('^Food$')
    d.find_element(By.CSS_SELECTOR, 'dialog[open] input.search').send_keys('banana')
    wait("document.querySelector('dialog[open] .results .row small')")
    time.sleep(.5)
    js("document.querySelector('dialog[open] .results .hit').click()")
    time.sleep(.6)
    shot('2-portion')
    press('^Add [0-9,]+ to ')
    left = day()
    check('a food from the list', left.endswith('left today') and left != '1,680 calories left today', left)

    press('^Burned$')
    press('^Pick a screenshot$')
    wait("document.getElementById('nnc-file')", 10)
    d.find_element(By.ID, 'nnc-file').send_keys(os.path.join(root, 'fixtures/fitness/dark_rings.png'))
    wait("document.querySelector('dialog[open] .sum-line') && document.querySelector('dialog[open] .reading')")
    time.sleep(.8)
    shot('3-is-this-right')
    for _ in range(3):
        if js("return [...document.querySelectorAll('dialog[open] button')].some(b => b.textContent === \"It's right\")"):
            press("^It's right$")
    press('^Today$')
    key = js("return document.querySelector('dialog[open] .sheet-foot .key').textContent")
    check('screenshot read: 512', key == 'Subtract 512', key)
    before = int(day().split()[0].replace(',', ''))
    press('^Subtract 512$')
    check('subtracted', day() == '{:,} calories left today'.format(before + 512), day())
    shot('4-day')

    press('^Progress$')
    check('progress opens', js("return document.querySelectorAll('dialog[open] .weekday').length") == 7)
    shot('5-progress')
    press('^Done$')
    press('^Settings$')
    check('settings opens', js("return document.querySelector('dialog[open] h2').textContent") == 'Settings')
    press('^Done$')

    kept = day()
    d.refresh()
    wait("document.documentElement.dataset.ready")
    check('kept after reload', day() == kept, day())
    js(watch)
    errors = js('return window.__e')
    check('no errors or blocked requests', not errors, errors)
except Exception as e:
    failures.append(str(e))
    print('FAIL ', e)
    if d:
        shot('failed')
finally:
    if d:
        d.quit()
    xvfb.terminate()
    server.shutdown()
print('\n%d checks passed, %d failed' % (checks, len(failures)))
print('pictures in', out)
sys.exit(1 if failures else 0)
