# The last 80 useful lines of a log, with secrets and anything shaped like an account value removed.
import os, re, sys

text = open(sys.argv[1], errors='replace').read()
for name in ('APPLE_TEAM_ID', 'ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_P8'):
    value = os.environ.get(name, '').strip()
    if value:
        text = text.replace(value, '[hidden]')
text = re.sub(r'-----BEGIN[^-]*-----.*?-----END[^-]*-----', '[hidden]', text, flags=re.S)
text = re.sub(r'[\w.+-]+@[\w-]+\.[\w.-]+', '[email]', text)
text = re.sub(r'\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{10}\b', '[id]', text)
text = re.sub(r'\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b', '[id]', text)
text = re.sub(r'(?:Apple (?:Distribution|Development)|iPhone Distribution): [^"\n(]+', 'Apple Distribution: [name]', text)
text = re.sub(r'[A-Za-z0-9+/=]{60,}', '[long value]', text)
useful = [l for l in text.splitlines() if l.strip() and not l.strip().startswith(('export ', 'cd '))]
print('\n'.join(l[:400] for l in useful[-80:]))
