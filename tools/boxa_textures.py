# Textures de la tenue de Box'A, faites à partir des vêtements MakeHuman (licence CC0) :
#   costume « male_elegantsuit01 » : veste bleu marine, chemise blanche, cravate rouge unie ;
#   cheveux « long01 » (variante cheveux longs) : bordeaux.
# Usage : python tools/boxa_textures.py <dossier data de MPFB>
# Les images sont écrites dans tools/boxa/ ; make_avatar.py les utilise ensuite.
import sys, os
import numpy as np
from PIL import Image, ImageFilter

DATA = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "boxa")
os.makedirs(OUT, exist_ok=True)

NAVY = np.array([27, 37, 86], np.float32)
RED = np.array([205, 38, 44], np.float32)
HAIR = np.array([92, 24, 50], np.float32)

def load(p):
    im = Image.open(p).convert("RGBA")
    a = np.asarray(im).astype(np.float32)
    return a[..., :3], a[..., 3:]

# --- costume ---------------------------------------------------------------
rgb, alpha = load(os.path.join(DATA, "clothes/male_elegantsuit01/male_elegantsuit01_diffuse.png"))
lum = rgb.mean(-1, keepdims=True)
sat = rgb.max(-1, keepdims=True) - rgb.min(-1, keepdims=True)

# cravate : pixels bleutés dans la zone du col, rayures blanches comprises (fermeture morphologique)
H, W = lum.shape[:2]
zone = np.zeros((H, W), bool)
zone[120:420, 700:900] = True
blue = (rgb[..., 2] - rgb[..., 0] > 14) & zone
m = Image.fromarray((blue * 255).astype(np.uint8))
m = m.filter(ImageFilter.MaxFilter(21)).filter(ImageFilter.MinFilter(13))  # rayures et liseré sombre compris
tie = (np.asarray(m) > 127) & zone
# bord légèrement bleuté (anticrénelage) compris
grow = np.asarray(Image.fromarray((tie * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 127
tie |= grow & (rgb[..., 2] - rgb[..., 0] > 4) & zone

out = rgb.copy()
# tissu sombre (veste, pantalon) -> bleu marine, en gardant les plis
# (transition douce vers les zones claires : pas de liseré bleu autour de la chemise)
w = np.clip((125.0 - lum) / 45.0, 0, 1) * (sat < 30)
k = np.clip(lum / 46.0, 0, 1.25)
navy = np.clip(NAVY * k, 0, 255)
out = np.where(tie[..., None], out, out * (1 - w) + navy * w)
# reste de bleu de l'ancienne cravate sur la chemise -> gris neutre
halo = (rgb[..., 2] - rgb[..., 0] > 4) & zone & ~tie
out[halo] = np.repeat(np.maximum(lum, 150.0), 3, -1)[halo]
# cravate -> rouge uni (les rayures disparaissent, seul l'ombrage reste)
soft = np.asarray(Image.fromarray(lum[..., 0].astype(np.uint8)).filter(ImageFilter.GaussianBlur(14)), np.float32)[..., None]
kt = np.clip(0.85 + (soft - 120.0) / 900.0, 0.7, 1.0)
out[tie] = np.clip(RED * kt, 0, 255)[tie]
Image.fromarray(np.concatenate([out, alpha], -1).astype(np.uint8), "RGBA").save(os.path.join(OUT, "boxa_suit_diffuse.png"))

# --- cheveux -----------------------------------------------------------------
rgb, alpha = load(os.path.join(DATA, "hair/long01/long01_diffuse.png"))
lum = rgb.mean(-1, keepdims=True)
k = np.clip(lum / max(1.0, float(np.median(lum[alpha[..., 0] > 128]))), 0, 1.5)
out = HAIR * k
# racines plus sombres (haut de la texture), comme sur la mascotte
v = np.linspace(0, 1, lum.shape[0], dtype=np.float32)[:, None, None]
root = np.clip((0.32 - v) / 0.22, 0, 1)
out = np.clip(out * (1 - 0.7 * root) + np.array([22, 16, 34], np.float32) * k * 0.7 * root, 0, 255)
Image.fromarray(np.concatenate([out, alpha], -1).astype(np.uint8), "RGBA").save(os.path.join(OUT, "boxa_hair_diffuse.png"))
print("OK", OUT)
