# Gives the exported attachments readable names: screenshots into out/shots, text into out/notes.
import json, os, re, shutil, sys

src, out = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(out, 'shots'), exist_ok=True)
os.makedirs(os.path.join(out, 'notes'), exist_ok=True)
for test in json.load(open(os.path.join(src, 'manifest.json'))):
    who = re.sub(r'\W+', '_', test.get('testIdentifier', 'test').split('/')[-1])
    for a in test.get('attachments', []):
        path = os.path.join(src, a['exportedFileName'])
        name = a.get('suggestedHumanReadableName', a['exportedFileName'])
        # "screen-launch_0_UUID.png" -> "screen-launch"
        name, ext = os.path.splitext(name)
        name = re.sub(r'_\d+_[0-9A-F-]{36}$', '', name)
        if name.startswith(('screen-store-', 'screen-storedark-')):
            # App Store pictures keep their full size, in their own folders
            kind, picture = name[7:].split('-', 1)
            folder = os.path.join(out, 'store' if kind == 'store' else 'store-dark')
            os.makedirs(folder, exist_ok=True)
            shutil.copy(path, os.path.join(folder, picture + '.png'))
        elif name.startswith('screen-'):
            shutil.copy(path, os.path.join(out, 'shots', f'{who}__{name[7:]}{ext or ".png"}'))
        elif name.startswith(('result-', 'tree-')):
            shutil.copy(path, os.path.join(out, 'notes', f'{who}__{name}.txt'))
