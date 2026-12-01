"""Build the web copies of the two GLBs using cwebp, retaining every mesh and UV."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import struct
import subprocess
import tempfile

root = Path(__file__).parent
out = root / 'web-assets'
out.mkdir(exist_ok=True)

def optimize(name):
    raw = (root / 'public/assets' / (name + '.glb')).read_bytes()
    length = struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:20 + length])
    binary = raw[28 + length:]
    views = doc['bufferViews']

    def encode(image):
        view = views[image['bufferView']]
        start = view.get('byteOffset', 0)
        with tempfile.TemporaryDirectory() as temp:
            src = Path(temp) / 'input'
            dst = Path(temp) / 'image.webp'
            src.write_bytes(binary[start:start + view['byteLength']])
            data_map = any(s in image['name'].lower() for s in ('normal', 'satin', 'orm', '-n'))
            subprocess.run(['cwebp', '-quiet', '-sharp_yuv', '-m', '6', '-q',
                            '92' if data_map else '85', str(src), '-o', str(dst)], check=True)
            return image['bufferView'], dst.read_bytes()

    with ThreadPoolExecutor(4) as pool:
        images = dict(pool.map(encode, doc['images']))
    for im in doc['images']:
        im['mimeType'] = 'image/webp'
    for tex in doc['textures']:
        tex.setdefault('extensions', {})['EXT_texture_webp'] = {'source': tex.pop('source')}
    for key in ('extensionsUsed', 'extensionsRequired'):
        doc.setdefault(key, []).append('EXT_texture_webp')

    packed = bytearray()
    for index, view in enumerate(views):
        start = view.get('byteOffset', 0)
        data = images.get(index, binary[start:start + view['byteLength']])
        view.update(byteOffset=len(packed), byteLength=len(data))
        packed.extend(data)
        packed.extend(bytes(-len(packed) % 4))
    doc['buffers'][0]['byteLength'] = len(packed)
    header = json.dumps(doc, separators=(',', ':')).encode()
    header += b' ' * (-len(header) % 4)
    (out / (name + '.glb')).write_bytes(struct.pack('<4sIII4s', b'glTF', 2,
        28 + len(header) + len(packed), len(header), b'JSON') + header +
        struct.pack('<I4s', len(packed), b'BIN\0') + packed)

for asset in ('reference-prop', 'serrana'):
    optimize(asset)
