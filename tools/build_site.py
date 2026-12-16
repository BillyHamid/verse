# Prépare la version à mettre en ligne : dossier « site/ », avec seulement les fichiers utiles
# à l'appli et un avatar allégé (textures en WebP, géométrie inchangée).
# Usage : python tools/build_site.py
import io, json, os, shutil, struct
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "site")
FILES = ["index.html", "record.html", "css", "js", "img", "data"]


def lighten(src, dst, quality=90):
    """Recopie un .glb en convertissant ses images en WebP (extension EXT_texture_webp, lue par Three.js)."""
    with open(src, "rb") as f:
        blob = f.read()
    n = struct.unpack("<I", blob[12:16])[0]
    gltf = json.loads(blob[20:20 + n])
    data = blob[28 + n:]

    images = {im["bufferView"]: im for im in gltf.get("images", [])}
    out = bytearray()
    for i, view in enumerate(gltf["bufferViews"]):
        start = view.get("byteOffset", 0)
        chunk = data[start:start + view["byteLength"]]
        if i in images:
            buf = io.BytesIO()
            # « exact » garde la couleur des pixels transparents : pas de liseré autour des cheveux et des cils
            Image.open(io.BytesIO(chunk)).save(buf, "WEBP", quality=quality, method=6, exact=True)
            chunk = buf.getvalue()
            images[i]["mimeType"] = "image/webp"
        out += b"\0" * (-len(out) % 4)
        view["byteOffset"], view["byteLength"] = len(out), len(chunk)
        out += chunk
    out += b"\0" * (-len(out) % 4)

    for tex in gltf.get("textures", []):
        tex.setdefault("extensions", {})["EXT_texture_webp"] = {"source": tex.pop("source")}
    for key in ("extensionsUsed", "extensionsRequired"):
        gltf[key] = sorted({*gltf.get(key, []), "EXT_texture_webp"})
    gltf["buffers"][0]["byteLength"] = len(out)

    head = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode()
    head += b" " * (-len(head) % 4)
    with open(dst, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(out)))
        f.write(struct.pack("<I4s", len(head), b"JSON") + head)
        f.write(struct.pack("<I4s", len(out), b"BIN\0") + out)


if os.path.isdir(OUT):
    shutil.rmtree(OUT)
os.makedirs(os.path.join(OUT, "models"))
for name in FILES:
    src, dst = os.path.join(ROOT, name), os.path.join(OUT, name)
    shutil.copytree(src, dst) if os.path.isdir(src) else shutil.copy(src, dst)
lighten(os.path.join(ROOT, "models/avatar.glb"), os.path.join(OUT, "models/avatar.glb"))

total = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(OUT) for f in fs)
print(f"site/ prêt : {total / 1e6:.1f} Mo")
