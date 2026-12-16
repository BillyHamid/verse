# Crée l'avatar 3D de Signe avec MakeHuman (extension MPFB de Blender), puis l'exporte en GLB.
#
# Usage (Blender 4.5 avec l'extension MPFB et les paquets « makehuman_system_assets » et « faceunits01ʺ) :
#   blender.exe -b --python tools/make_avatar.py -- models/avatar.glb
#
# Le personnage est Box'A, la mascotte de Signe : jeune femme, phénotype africain, cheveux longs
# bordeaux, veste bleu marine, chemise blanche et cravate rouge (les lunettes sont ajoutées
# dans le navigateur, voir js/boxaLook.js). Lancer d'abord tools/boxa_textures.py pour les couleurs.
# Squelette « mixamo » (avec les doigts) et expressions du visage ARKit (sourcils, clignement, sourire…).
import bpy, addon_utils, sys, os

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.abspath("models/avatar.glb")
INSPECT = os.environ.get("INSPECT") == "1"

bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, FaceService  # noqa: E402

info = HumanService._create_default_human_info_dict()
info["name"] = "BoxA"
info["phenotype"].update({
    "gender": 0.0, "age": 0.5, "muscle": 0.5, "weight": 0.55, "height": 0.45,
    "proportions": 0.6, "cupsize": 0.45, "firmness": 0.5,
    "race": {"african": 1.0, "asian": 0.0, "caucasian": 0.0},
})
info["rig"] = "mixamo"
info["skin_mhmat"] = "young_african_female/young_african_female.mhmat"
info["skin_material_type"] = "MAKESKIN"
info["eyes"] = "high-poly/high-poly.mhclo"
info["eyes_material_type"] = "MAKESKIN"
info["eyebrows"] = "eyebrow002/eyebrow002.mhclo"
info["eyelashes"] = "eyelashes01/eyelashes01.mhclo"
HAIR = os.environ.get("HAIR", "afro01")  # ou long01, braid01, bob01, ponytail01…
info["hair"] = f"{HAIR}/{HAIR}.mhclo"
info["clothes"] = ["male_elegantsuit01/male_elegantsuit01.mhclo"]
info["clothes_material_type"] = "MAKESKIN"

settings = HumanService.get_default_deserialization_settings()
settings.update({"subdiv_levels": 0, "material_instances": "NEVER"})
body = HumanService.deserialize_from_dict(info, settings)

# couleurs de Box'A : textures recolorées par tools/boxa_textures.py
BOXA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "boxa")
for img in bpy.data.images:
    for src, dst in (("male_elegantsuit01_diffuse", "boxa_suit_diffuse.png"), ("long01_diffuse", "boxa_hair_diffuse.png")):
        if src in img.filepath and os.path.exists(os.path.join(BOXA, dst)):
            img.filepath = os.path.join(BOXA, dst)
            img.reload()
            print("TEXTURE", img.name, "->", dst)

# expressions du visage (52 « face units » ARKit) en shape keys
FaceService.load_targets(body, load_microsoft_visemes=False, load_meta_visemes=False, load_arkit_faceunits=True)

if INSPECT:
    for o in bpy.data.objects:
        mods = [(m.type, getattr(m, "vertex_group", ""), getattr(m, "invert_vertex_group", None)) for m in o.modifiers]
        sk = len(o.data.shape_keys.key_blocks) if o.type == "MESH" and o.data.shape_keys else 0
        print("OBJ", o.name, o.type, "parent=", o.parent and o.parent.name, "mods=", mods, "shapekeys=", sk,
              "verts=", len(o.data.vertices) if o.type == "MESH" else "")
    body_keys = [k.name for k in body.data.shape_keys.key_blocks]
    print("KEYS", body_keys[:12], "...", body_keys[-5:])
    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    print("BONES", len(arm.data.bones), [b.name for b in arm.data.bones][:8])
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(OUT), "avatar_debug.blend"))

# ---------------------------------------------------------------------------
# Préparation pour le web
import numpy as np  # noqa: E402
import bmesh  # noqa: E402
from bl_ext.user_default.mpfb.services import ClothesService  # noqa: E402

objs = {o.name.split(".", 1)[1] if "." in o.name else "rig": o for o in bpy.data.objects}
FACE = [k.name for k in body.data.shape_keys.key_blocks if not k.name.startswith("$") and k.name != "Basis"]
keys = body.data.shape_keys.key_blocks
n = len(body.data.vertices)

def co_of(block):
    a = np.empty(n * 3, dtype=np.float32)
    block.data.foreach_get("co", a)
    return a

def mesh_co(o):
    a = np.empty(len(o.data.vertices) * 3, dtype=np.float32)
    o.data.vertices.foreach_get("co", a)
    return a

# 1) sourcils et cils : ils suivent les expressions du visage (shape keys calculées par ajustement)
followers = [o for k, o in objs.items() if k.startswith(("eyebrow", "eyelashes"))]
for name in FACE:
    keys[name].value = 0.0
for o in followers:
    ClothesService.fit_clothes_to_human(o, body, set_parent=False)
neutral = {o.name: mesh_co(o) for o in followers}
captured = {o.name: {} for o in followers}
for name in FACE:
    if not (name.startswith("brow") or name.startswith("eye") or name.startswith("cheekSquint") or name.startswith("noseSneer")):
        continue
    keys[name].value = 1.0
    for o in followers:
        ClothesService.fit_clothes_to_human(o, body, set_parent=False)
        co = mesh_co(o)
        if np.abs(co - neutral[o.name]).max() > 1e-5:
            captured[o.name][name] = co
    keys[name].value = 0.0
for o in followers:
    o.data.vertices.foreach_set("co", neutral[o.name])
    o.shape_key_add(name="Basis")
    for name, co in captured[o.name].items():
        k = o.shape_key_add(name=name)
        k.data.foreach_set("co", co)
    o.data.update()
    print("FOLLOW", o.name, list(captured[o.name]))

# 2) corps : la morphologie (macros) devient la forme de base, les expressions restent en shape keys
basis = co_of(keys["Basis"])
mix = basis.copy()
for k in keys:
    if k.name.startswith("$") and k.value:
        mix += k.value * (co_of(k) - co_of(k.relative_key))
deltas = {name: co_of(keys[name]) - co_of(keys[name].relative_key) for name in FACE}
body.shape_key_clear()
body.data.vertices.foreach_set("co", mix)
body.shape_key_add(name="Basis")
for name in FACE:
    k = body.shape_key_add(name=name)
    k.data.foreach_set("co", mix + deltas[name])
body.data.update()

# 2 bis) la veste est coupée pour un homme : on la rapproche du corps aux épaules, aux manches et à
# la taille (sans toucher au col ni à la cravate). Les cheveux afro prennent un peu de volume.
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

suit = next(o for o in bpy.data.objects if "elegantsuit" in o.name)
skin_group = body.vertex_groups["body"].index
is_skin = [any(g.group == skin_group for g in v.groups) for v in body.data.vertices]
polys = [tuple(p.vertices) for p in body.data.polygons if all(is_skin[i] for i in p.vertices)]
bvh = BVHTree.FromPolygons([v.co.copy() for v in body.data.vertices], polys)
EASE, KEEP = 0.004, 0.15  # aisance conservée (m), part gardée au-delà
moves = []
for v in suit.data.vertices:
    hit, normal, _, dist = bvh.find_nearest(v.co)
    w = min(1.0, max(0.0, (abs(v.co.x) - 0.07) / 0.07))
    extra = (v.co - hit).dot(normal) - EASE if hit else 0.0
    moves.append((v.co - hit).normalized() * (-extra * (1 - KEEP) * w) if extra > 0 and dist > 1e-6 else Vector())
# lissage du déplacement : pas de plis créés par le resserrage
links = [[] for _ in moves]
for e in suit.data.edges:
    a, b = e.vertices
    links[a].append(b)
    links[b].append(a)
for _ in range(12):
    moves = [(m + sum((moves[j] for j in links[i]), Vector()) / max(1, len(links[i]))) / 2 for i, m in enumerate(moves)]
for v, m in zip(suit.data.vertices, moves):
    v.co += m
suit.data.update()
print("SUIT max", round(max(m.length for m in moves), 4), "mean", round(sum(m.length for m in moves) / len(moves), 4))

if "afro" in HAIR:
    hair = next(o for o in bpy.data.objects if "afro" in o.name)
    hc = sum((v.co for v in hair.data.vertices), Vector()) / len(hair.data.vertices)
    for v in hair.data.vertices:
        d = v.co - hc
        grow = min(1.0, max(0.0, 0.5 + d.z / 0.08))  # le bas (tempes, nuque) reste en place
        v.co = hc + Vector((d.x * (1 + 0.16 * grow), d.y * (1 + 0.12 * grow), d.z * (1 + 0.16 * grow)))
    hair.data.update()

# 3) supprime les sommets masqués (aides de MakeHuman, peau cachée sous les vêtements)
bm = bmesh.new()
bm.from_mesh(body.data)
deform = bm.verts.layers.deform.active
gi = {g.name: g.index for g in body.vertex_groups}
masks = [m for m in body.modifiers if m.type == "MASK"]
kill = []
for v in bm.verts:
    w = v[deform]
    for m in masks:
        inside = gi.get(m.vertex_group) in w
        if inside == m.invert_vertex_group:
            kill.append(v)
            break
bmesh.ops.delete(bm, geom=kill, context="VERTS")
bm.to_mesh(body.data)
bm.free()
for m in masks:
    body.modifiers.remove(m)
print("BODY verts", len(body.data.vertices), "keys", len(body.data.shape_keys.key_blocks))

# 4) textures plus légères
for img in bpy.data.images:
    if img.size[0] > 0:
        cap = 2048 if "skin" in img.name.lower() or "female_diffuse" in img.name.lower() else 1024
        w, h = img.size
        if max(w, h) > cap:
            f = cap / max(w, h)
            img.scale(int(w * f), int(h * f))
    print("IMG", img.name, tuple(img.size))

if INSPECT:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(OUT), "avatar_final.blend"))

# 5) export GLB
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", export_yup=True, export_apply=False,
    export_skins=True, export_morph=True, export_morph_normal=False, export_animations=False,
    export_image_format="AUTO", export_try_sparse_sk=True,
)
print("EXPORTED", OUT, os.path.getsize(OUT))
