# Makes the two pictures the picker tests need (computer-made, no real people or apps).
from PIL import Image, ImageDraw, ImageFont
from PIL.PngImagePlugin import PngInfo
import os

here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, 'test-media')

def font(size):
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/System/Library/Fonts/Helvetica.ttc'):
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    return ImageFont.load_default(size)

# 1: 4032 x 3024 stored sideways (orientation 6), so upright it is 3024 x 4032 and must come out 2250 x 3000
upright = Image.new('RGB', (3024, 4032), (250, 250, 240))
d = ImageDraw.Draw(upright)
d.text((300, 500), 'BIG PHOTO', font=font(300), fill=(20, 20, 20))
d.text((300, 1200), '4827 cal', font=font(500), fill=(20, 20, 20))
stored = upright.transpose(Image.Transpose.ROTATE_90)
exif = Image.Exif()
exif[0x0112] = 6
exif.get_ifd(0x8769)[0x9003] = '2025:03:15 12:00:00'
exif[0x0132] = '2025:03:15 12:00:00'
stored.save(os.path.join(out, 'big_rotated.jpg'), quality=85, exif=exif.tobytes())

# 2: a picture marked the way an iPhone marks its own screenshots
shot = Image.new('RGB', (1170, 2532), (16, 16, 20))
d = ImageDraw.Draw(shot)
d.text((100, 400), 'Active', font=font(90), fill=(255, 255, 255))
d.text((100, 550), '639 CAL', font=font(220), fill=(255, 60, 90))
exif = Image.Exif()
exif.get_ifd(0x8769)[0x9286] = b'ASCII\x00\x00\x00Screenshot'
exif.get_ifd(0x8769)[0x9003] = '2025:05:20 12:00:00'
# iPhone screenshots carry the word in XMP as well as in EXIF
xmp = ('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
       '<rdf:Description rdf:about="" xmlns:exif="http://ns.adobe.com/exif/1.0/">'
       '<exif:UserComment><rdf:Alt><rdf:li xml:lang="x-default">Screenshot</rdf:li></rdf:Alt></exif:UserComment>'
       '</rdf:Description></rdf:RDF></x:xmpmeta>')
text = PngInfo()
text.add_itxt('XML:com.adobe.xmp', xmp)
shot.save(os.path.join(out, 'screenshot_marked.png'), exif=exif.tobytes(), pnginfo=text)

# 3: a plain light screenshot for the App Store picture of reading one: one row, our own drawing
plain = Image.new('RGB', (1170, 2532), (242, 242, 247))
d = ImageDraw.Draw(plain)
d.text((80, 300), 'Today', font=font(90), fill=(20, 20, 20))
d.rounded_rectangle((60, 480, 1110, 700), radius=40, fill=(255, 255, 255))
d.text((110, 558), 'Active Calories', font=font(64), fill=(20, 20, 20))
d.text((910, 558), '512', font=font(64), fill=(20, 20, 20))
mark = Image.Exif()
mark.get_ifd(0x8769)[0x9286] = b'ASCII\x00\x00\x00Screenshot'
plain.save(os.path.join(out, 'store_active.png'), exif=mark.tobytes(), pnginfo=text)
