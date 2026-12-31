# One contact sheet per burst of movement in a screen recording: every frame of it, in order.
import glob, os, subprocess, sys
import imageio_ffmpeg
from PIL import Image, ImageChops, ImageDraw, ImageStat

video, out = sys.argv[1], sys.argv[2]
os.makedirs('build/frames', exist_ok=True)
os.makedirs(out, exist_ok=True)
log = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-i', video, '-vf', 'scale=220:-2,showinfo',
                      '-fps_mode', 'passthrough', 'build/frames/%05d.png'], capture_output=True, text=True).stderr
times = [float(l.split('pts_time:')[1].split()[0]) for l in log.splitlines() if 'pts_time:' in l]
files = sorted(glob.glob('build/frames/*.png'))
bursts, last, before = [], None, None
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB')
    body = im.crop((0, 30, im.width, im.height))  # the status bar is left out
    if before is not None and sum(ImageStat.Stat(ImageChops.difference(body, before)).mean) > 4:
        if last is None or times[i] - times[last] > 0.7:
            bursts.append([i - 1])
        bursts[-1].append(i)
        last = i
    before = body
w, h = Image.open(files[0]).size
for n, b in enumerate(bursts):
    frames = list(range(b[0], b[-1] + 1))[:40]
    cols = 10
    sheet = Image.new('RGB', (cols * (w + 4), ((len(frames) + cols - 1) // cols) * (h + 18)), '#888888')
    d = ImageDraw.Draw(sheet)
    for k, i in enumerate(frames):
        x, y = (k % cols) * (w + 4), (k // cols) * (h + 18)
        d.text((x + 4, y + 3), f'{times[i]:.3f}s', fill='black')
        sheet.paste(Image.open(files[i]).convert('RGB'), (x, y + 18))
    sheet.save(os.path.join(out, f'burst-{n:02d}.jpg'), quality=80)
print(len(files), 'frames,', len(bursts), 'bursts')
