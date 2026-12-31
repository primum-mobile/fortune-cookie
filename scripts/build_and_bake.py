"""
Builds an anatomically accurate, hand-folded 3D fortune cookie (1 unit = 1 cm)
split along an organic jagged fracture seam, places it on a realistic dark ceramic
dish & aged walnut/lacquer table with out-of-focus tea-house props, bakes true
Blender Cycles Metal GPU multi-bounce GI + Ambient Occlusion lightmaps, exports
clean GLB assets, and renders a Cycles ground-truth macro preview.
"""
import math
import os
import sys
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "public", "assets")
PREVIEW_DIR = os.path.join(ROOT, "renders")
os.makedirs(ASSETS, exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_cycles_gpu(samples=96, bounces=6):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.refresh_devices()
        any_metal = False
        for d in prefs.devices:
            if d.type == "METAL":
                d.use = True
                any_metal = True
            else:
                d.use = False
        scene.cycles.device = "GPU" if any_metal else "CPU"
        print("Cycles device:", scene.cycles.device, flush=True)
    except Exception as e:
        print("Cycles GPU init fallback to CPU:", e, flush=True)
        scene.cycles.device = "CPU"

    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.max_bounces = bounces
    scene.cycles.diffuse_bounces = bounces
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 4
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    return scene


def seam_u(t):
    """Organic jagged biscuit fracture line running near u = 0 across the folded waist."""
    env = math.pow(max(0.0, 1.0 - t * t), 0.35)
    jag = (
        math.sin(t * 19.7 + 0.5) * 0.021
        + math.sin(t * 43.3 - 1.2) * 0.011
        + math.cos(t * 81.1 + 2.1) * 0.0055
        + math.sin(t * 127.0 + 0.9) * 0.0025
    )
    return jag * env


def eval_cookie_surface(u, t):
    """
    Physically accurate double-folded fortune cookie mid-surface (units in cm).
    Flat wafer disc radius = 4.35 cm (8.7 cm diameter).
      - t = 0 is the straight taco-fold crease.
      - r = sqrt(u^2 + t^2) = 1 is the crisp caramelized circular outer rim.
      - u = 0 is pinched tightly over a thin dowel while corners u = ±1 curl deeply inward.
    """
    r2 = min(1.0, u * u + t * t)
    r = math.sqrt(r2)
    w_max = math.sqrt(max(1e-5, 1.0 - u * u))
    w = abs(t)
    eta = min(1.0, w / w_max)  # 0 at fold spine, 1 at outer circular rim
    sign = 1.0 if t >= 0.0 else -1.0

    # Slight genuine hand-folded organic asymmetry (real cookies are never mirror-CAD!)
    asym_lobe = 1.0 + 0.018 * u + 0.014 * math.sin(u * 4.2 + 0.6)
    wafer_r = 4.25 * asym_lobe

    # Stage 1: Half-moon fold along t = 0 with crisp rounded spine
    y1 = wafer_r * 0.94 * (math.sqrt(w * w + 0.042 * 0.042) - 0.042)

    # Plump hollow lobe puff: widest across the two round cheeks (|u| ~ 0.45),
    # tapering cleanly closed at the tucked corner tips (|u| -> 1)
    cheek_bell = 0.28 + 0.34 * (math.sin(min(1.0, abs(u)) * math.pi * 0.92) ** 2) + 0.07 * (1.0 - u * u)
    lobe_puff = wafer_r * 0.42 * cheek_bell * math.pow(w_max, 0.80)

    # Real fortune cookies keep their two curved outer wafer lips close (~3-6 mm) with organic wave
    center_slit = 0.032 * math.exp(-u * u * 5.0) * (eta ** 1.8)
    lip_wave = 0.022 * math.sin(u * 9.5 + sign * 0.7) * (eta ** 2.4)
    tip_close = 0.20 * (1.0 - math.pow(w_max, 0.55))
    z_profile = math.sin(eta * (2.96 + tip_close)) + 0.14 * math.sin(eta * math.pi) + center_slit + lip_wave

    # Subtle authentic hand-pinch compression folds right inside the tight waist saddle
    pinch_zone = math.exp(-(u * u * 18.0 + eta * eta * 16.0))
    pinch_pleat = pinch_zone * (0.085 * math.sin(u * 34.0 + 0.4) + 0.055 * math.cos(eta * 26.0))

    # Gentle natural oven-bake warping across the wafer skin
    bake_warp = (
        0.055 * math.sin(u * 6.3 + 0.3) * math.sin(eta * math.pi)
        + 0.032 * math.cos(u * 11.7 - eta * 5.2) * r
    )

    z1 = sign * (lobe_puff * z_profile) + sign * bake_warp + sign * pinch_pleat

    # Stage 2: Tight bend around the central dowel/rod (u = 0)
    # Real fortune cookies curl tightly (~138 deg) so the two tucked tips nearly kiss at the bottom!
    alpha = 2.24 * u + 0.24 * math.sin(u * math.pi * 0.5)

    # Tight pinched central inner cleft (~0.36 cm bend radius, NOT a wide horseshoe!)
    # Slight radial buckle right at the pinch crease
    pinch_indent = 0.12 * math.exp(-u * u * 22.0) * math.exp(-eta * 5.0)
    r_inner = 0.36 + 0.52 * (u * u) - pinch_indent
    R = r_inner + y1

    X = R * math.sin(alpha)
    Y = R * math.cos(alpha)
    # Slight organic twist from hand-folding
    twist = 0.045 * u
    Z = z1 * (1.0 + 0.05 * math.cos(alpha)) + X * math.sin(twist) * 0.35

    # Normalize vertical origin cleanly around cookie center
    return Vector((X, Y - 1.55, Z))


def eval_cookie_normal(u, t):
    eps = 0.0022
    u_max = math.sqrt(max(2e-4, 1.0 - t * t))
    du = min(eps, u_max * 0.25)
    pu_a = eval_cookie_surface(max(-u_max, u - du), t)
    pu_b = eval_cookie_surface(min(u_max, u + du), t)
    dsu = pu_b - pu_a

    t_max = math.sqrt(max(2e-4, 1.0 - u * u))
    dt = min(eps, t_max * 0.25)
    pt_a = eval_cookie_surface(u, max(-t_max, t - dt))
    pt_b = eval_cookie_surface(u, min(t_max, t + dt))
    dst = pt_b - pt_a

    n = dsu.cross(dst)
    if n.length_squared < 1e-10:
        return eval_cookie_surface(u, t).normalized()
    return n.normalized()


def wafer_thickness(u, t):
    """Authentic crisp razor-thin fortune cookie wafer: 1.65 mm center -> 1.15 mm toasted rim."""
    r = min(1.0, math.sqrt(u * u + t * t))
    return 0.165 - 0.050 * math.pow(r, 1.6)


def build_cookie_half_mesh(name, side, u_segs=64, t_segs=96):
    """
    Creates a clean, watertight, high-res cookie half in Blender with:
      - Material slot 0: outer & inner wafer skin + smooth rounded caramelized edge
      - Material slot 1: jagged porous broken wafer cross-section
      - UVMap (UV0): flat circular wafer disc coordinates (0..1) for accurate toasted-rim mapping
      - LightUV (UV1): non-overlapping lightmap/AO bake UVs (left half in X=[0..0.48], right in [0.52..1],
        outer skin in Y=[0..0.48], inner skin in Y=[0.52..1] — ZERO overlap, crisp Cycles baking!)
    """
    is_left = side == "left"
    rows = t_segs + 1
    cols = u_segs + 1

    out_pos = [[None] * cols for _ in range(rows)]
    in_pos = [[None] * cols for _ in range(rows)]
    out_nrm = [[None] * cols for _ in range(rows)]
    uv_disc = [[None] * cols for _ in range(rows)]
    uv_light_out = [[None] * cols for _ in range(rows)]
    uv_light_in = [[None] * cols for _ in range(rows)]

    for j in range(rows):
        tau = (j / t_segs) * 2.0 - 1.0
        # Reach right up to ±0.9997 so the top semicircular rim closes seamlessly across the center seam!
        t = math.sin(tau * math.pi * 0.5) * 0.9997
        chord = math.sqrt(max(1e-5, 1.0 - t * t))
        u_s = seam_u(t)
        v_lm = j / t_segs  # 0..1

        for i in range(cols):
            f = i / u_segs  # 0..1
            u = (-chord + (u_s + chord) * f) if is_left else (u_s + (chord - u_s) * f)

            p = eval_cookie_surface(u, t)
            n = eval_cookie_normal(u, t)
            half_h = wafer_thickness(u, t) * 0.5

            out_pos[j][i] = p + n * half_h
            in_pos[j][i] = p - n * half_h
            out_nrm[j][i] = n
            uv_disc[j][i] = (u * 0.5 + 0.5, t * 0.5 + 0.5)

            # Non-overlapping atlas layout in LightUV (single shared 1024x1024 bake map for both halves!)
            # Outer skin: Y in [0.02, 0.47], Inner cavity skin: Y in [0.53, 0.98]
            # Left half:  X in [0.02, 0.47], Right half: X in [0.53, 0.98]
            x0 = 0.02 if is_left else 0.53
            u_lm = x0 + f * 0.45
            uv_light_out[j][i] = (u_lm, 0.02 + v_lm * 0.45)
            uv_light_in[j][i] = (u_lm, 0.53 + v_lm * 0.45)

    bm = bmesh.new()
    uv0_layer = bm.loops.layers.uv.new("UVMap")
    uv1_layer = bm.loops.layers.uv.new("LightUV")

    v_out = [[bm.verts.new(out_pos[j][i]) for i in range(cols)] for j in range(rows)]
    v_in = [[bm.verts.new(in_pos[j][i]) for i in range(cols)] for j in range(rows)]

    def add_quad(verts, uv0s, uv1s, mat_idx=0):
        try:
            face = bm.faces.new(verts)
            face.material_index = mat_idx
            face.smooth = True
            for loop, u0, u1 in zip(face.loops, uv0s, uv1s):
                loop[uv0_layer].uv = u0
                loop[uv1_layer].uv = u1
            return face
        except ValueError:
            return None

    # 1) Outer & Inner wafer faces
    for j in range(t_segs):
        for i in range(u_segs):
            # Outer shell (CCW outward)
            add_quad(
                (v_out[j][i], v_out[j][i + 1], v_out[j + 1][i + 1], v_out[j + 1][i]),
                (uv_disc[j][i], uv_disc[j][i + 1], uv_disc[j + 1][i + 1], uv_disc[j + 1][i]),
                (uv_light_out[j][i], uv_light_out[j][i + 1], uv_light_out[j + 1][i + 1], uv_light_out[j + 1][i]),
                mat_idx=0,
            )
            # Inner cavity shell (reversed winding so inward normal points into pocket)
            add_quad(
                (v_in[j][i], v_in[j + 1][i], v_in[j + 1][i + 1], v_in[j][i + 1]),
                (uv_disc[j][i], uv_disc[j + 1][i], uv_disc[j + 1][i + 1], uv_disc[j][i + 1]),
                (uv_light_in[j][i], uv_light_in[j + 1][i], uv_light_in[j + 1][i + 1], uv_light_in[j][i + 1]),
                mat_idx=0,
            )

    # 2) Rounded toasted circular outer rim (3-step beveled arc)
    rim_col = 0 if is_left else u_segs
    nbr_col = 1 if is_left else u_segs - 1
    rim_steps = 3
    rim_rings = []
    for j in range(rows):
        p_out = out_pos[j][rim_col]
        p_in = in_pos[j][rim_col]
        mid = (p_out + p_in) * 0.5
        half_vec = p_out - mid
        rad = half_vec.length
        n_out = half_vec.normalized()
        mid_nbr = (out_pos[j][nbr_col] + in_pos[j][nbr_col]) * 0.5
        edge_out = mid - mid_nbr
        edge_out -= n_out * edge_out.dot(n_out)
        if edge_out.length_squared > 1e-10:
            edge_out.normalize()

        ring = [v_out[j][rim_col]]
        for s in range(1, rim_steps):
            phi = (s / rim_steps) * math.pi
            pt = mid + n_out * (math.cos(phi) * rad) + edge_out * (math.sin(phi) * rad * 0.85)
            ring.append(bm.verts.new(pt))
        ring.append(v_in[j][rim_col])
        rim_rings.append(ring)

    for j in range(t_segs):
        u0_a = uv_disc[j][rim_col]
        u0_b = uv_disc[j + 1][rim_col]
        u1_a = uv_light_out[j][rim_col]
        u1_b = uv_light_out[j + 1][rim_col]
        for s in range(rim_steps):
            va, vb = rim_rings[j][s], rim_rings[j][s + 1]
            vc, vd = rim_rings[j + 1][s + 1], rim_rings[j + 1][s]
            verts = (va, vd, vc, vb) if is_left else (va, vb, vc, vd)
            uv0s = (u0_a, u0_b, u0_b, u0_a) if is_left else (u0_a, u0_a, u0_b, u0_b)
            uv1s = (u1_a, u1_b, u1_b, u1_a) if is_left else (u1_a, u1_a, u1_b, u1_b)
            add_quad(verts, uv0s, uv1s, mat_idx=0)

    # 3) Jagged porous fractured cross-section cap along seam (Material slot 1)
    seam_col = u_segs if is_left else 0
    prev_col = u_segs - 1 if is_left else 1
    seam_steps = 2
    seam_rings = []
    for j in range(rows):
        p_out = out_pos[j][seam_col]
        p_in = in_pos[j][seam_col]
        mid = (p_out + p_in) * 0.5
        prev_mid = (out_pos[j][prev_col] + in_pos[j][prev_col]) * 0.5
        cap_dir = (mid - prev_mid).normalized()

        ring = [bm.verts.new(p_out)]
        for s in range(1, seam_steps):
            f = s / seam_steps
            pt = p_out.lerp(p_in, f)
            jag = math.sin(j * 3.1 + s * 4.7) * 0.014 * math.sin(f * math.pi)
            ring.append(bm.verts.new(pt + cap_dir * jag))
        ring.append(bm.verts.new(p_in))
        seam_rings.append(ring)

    for j in range(t_segs):
        uf_a = (j / t_segs) * 5.0
        uf_b = ((j + 1) / t_segs) * 5.0
        u1_a = uv_light_out[j][seam_col]
        u1_b = uv_light_out[j + 1][seam_col]
        for s in range(seam_steps):
            fa = s / seam_steps
            fb = (s + 1) / seam_steps
            va, vb = seam_rings[j][s], seam_rings[j][s + 1]
            vc, vd = seam_rings[j + 1][s + 1], seam_rings[j + 1][s]
            verts = (va, vb, vc, vd) if is_left else (va, vd, vc, vb)
            uv0s = ((uf_a, fa), (uf_a, fb), (uf_b, fb), (uf_b, fa)) if is_left else ((uf_a, fa), (uf_b, fa), (uf_b, fb), (uf_a, fb))
            uv1s = (u1_a, u1_a, u1_b, u1_b) if is_left else (u1_a, u1_b, u1_b, u1_a)
            f_face = add_quad(verts, uv0s, uv1s, mat_idx=1)
            if f_face:
                f_face.smooth = False  # Crisp dry snapped biscuit facets!

    # 4) Close polar ends cleanly with the exact same beveled arc bulge as the rim (100% seamless top crest!)
    for end_row in (0, t_segs):
        polar_rings = []
        nbr_row = 1 if end_row == 0 else t_segs - 1
        for i in range(cols):
            p_out = out_pos[end_row][i]
            p_in = in_pos[end_row][i]
            mid = (p_out + p_in) * 0.5
            half_vec = p_out - mid
            rad = half_vec.length
            n_out = half_vec.normalized()
            mid_nbr = (out_pos[nbr_row][i] + in_pos[nbr_row][i]) * 0.5
            edge_out = mid - mid_nbr
            edge_out -= n_out * edge_out.dot(n_out)
            if edge_out.length_squared > 1e-10:
                edge_out.normalize()

            # Reuse exact rim vertices at rim_col so rim and polar arc fuse seamlessly!
            if i == rim_col:
                polar_rings.append(rim_rings[end_row])
            else:
                ring = [v_out[end_row][i]]
                for s in range(1, rim_steps):
                    phi = (s / rim_steps) * math.pi
                    pt = mid + n_out * (math.cos(phi) * rad) + edge_out * (math.sin(phi) * rad * 0.85)
                    ring.append(bm.verts.new(pt))
                ring.append(v_in[end_row][i])
                polar_rings.append(ring)

        for i in range(u_segs):
            u0_a, u0_b = uv_disc[end_row][i], uv_disc[end_row][i + 1]
            u1_a, u1_b = uv_light_out[end_row][i], uv_light_out[end_row][i + 1]
            for s in range(rim_steps):
                va, vb = polar_rings[i][s], polar_rings[i][s + 1]
                vc, vd = polar_rings[i + 1][s + 1], polar_rings[i + 1][s]
                verts = (va, vd, vc, vb) if end_row == 0 else (va, vb, vc, vd)
                u0s = (u0_a, u0_b, u0_b, u0_a) if end_row == 0 else (u0_a, u0_a, u0_b, u0_b)
                u1s = (u1_a, u1_b, u1_b, u1_a) if end_row == 0 else (u1_a, u1_a, u1_b, u1_b)
                add_quad(verts, u0s, u1s, mat_idx=0)

    # Guarantee 100% outward-pointing consistent winding across outer, inner, rim, polar cap, and fracture cap!
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def build_stage_props():
    """
    Creates the grounded physical scene (1 unit = 1 cm):
      - Dark matte stoneware dish (14.5 cm diameter, natural clay rim, zero fake gold stripe)
      - Aged dark walnut / dark lacquered table surface (y_up -> z_up in Blender, converted cleanly on glTF export!)
      - Out-of-focus background stoneware teacup with dark tea + pair of dark wood chopsticks on rest
    Note: We build in Blender's native Z-up (table at Z=0) so glTF Y-up export maps cleanly!
    """
    #Wait: our cookie coordinates above had Y=up, Z=front-back! Let's convert cleanly or keep everything in Blender Z-up?
    # Better: keep cookie in Blender Z-up by rotating its mesh +90° around X so glTF exporter outputs Y-up!
    pass


def rotate_mesh_y_up_to_blender_z_up(obj):
    """Converts our (X, Y-up, Z-front) analytical coordinates to Blender native (X, -Z, Y) Z-up."""
    rot = Matrix.Rotation(math.radians(90.0), 4, "X")
    obj.data.transform(rot)
    obj.data.update()


def create_dish_and_table():
    """All objects built in Blender Z-up (table top at Z = 0, dish basin at Z = 0.55 cm)."""
    objs = {}

    # 1) Matte dark stoneware small dish (diameter ~15.2 cm, organic shallow bowl profile)
    profile = [
        (0.0, 0.52),
        (3.8, 0.54),
        (5.4, 0.66),
        (6.6, 1.05),
        (7.45, 1.62),
        (7.68, 1.66),
        (7.72, 1.50),
        (6.90, 0.85),
        (5.35, 0.25),
        (4.55, 0.0),
        (4.15, 0.0),
        (4.02, 0.22),
        (0.0, 0.22),
    ]
    bm = bmesh.new()
    segs = 96
    rings = []
    for r, z in profile:
        ring = []
        for s in range(segs):
            ang = (s / segs) * math.pi * 2.0
            # Subtle hand-thrown stoneware organic wobble (~0.4 mm)
            wob = 0.04 * math.sin(ang * 3.0 + 0.5) * (r / 7.7)
            ring.append(bm.verts.new((math.cos(ang) * (r + wob), math.sin(ang) * (r + wob), z + wob * 0.3)))
        rings.append(ring)

    uv0 = bm.loops.layers.uv.new("UVMap")
    for p_i in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[p_i][s], rings[p_i][sn], rings[p_i + 1][sn], rings[p_i + 1][s]))
            f.smooth = True
            for lp in f.loops:
                co = lp.vert.co
                lp[uv0].uv = (co.x / 16.0 + 0.5, co.y / 16.0 + 0.5)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    dish_mesh = bpy.data.meshes.new("StonewareDish")
    bm.to_mesh(dish_mesh)
    bm.free()
    dish = bpy.data.objects.new("StonewareDish", dish_mesh)
    bpy.context.collection.objects.link(dish)
    objs["dish"] = dish

    # 2) Dark seasoned walnut/lacquer table surface (60x60 cm plane with LightUV centered on dish)
    bm = bmesh.new()
    uv0 = bm.loops.layers.uv.new("UVMap")
    uv1 = bm.loops.layers.uv.new("LightUV")
    s_half = 42.0
    v1 = bm.verts.new((-s_half, -s_half, 0.0))
    v2 = bm.verts.new((s_half, -s_half, 0.0))
    v3 = bm.verts.new((s_half, s_half, 0.0))
    v4 = bm.verts.new((-s_half, s_half, 0.0))
    f = bm.faces.new((v1, v2, v3, v4))
    for lp, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        lp[uv0].uv = uv
        lp[uv1].uv = uv
    table_mesh = bpy.data.meshes.new("TeaTable")
    bm.to_mesh(table_mesh)
    bm.free()
    table = bpy.data.objects.new("TeaTable", table_mesh)
    bpy.context.collection.objects.link(table)
    objs["table"] = table

    # 3) Out-of-focus background stoneware teacup (Yunomi, rear-left at X=-11.5, Y=+12.5 cm)
    cup_prof = [
        (0.0, 0.65),
        (2.3, 0.70),
        (2.9, 1.5),
        (3.45, 4.2),
        (3.70, 6.8),
        (3.62, 7.65),
        (3.42, 7.72),
        (3.25, 7.55),
        (3.22, 6.2),
        (2.90, 2.1),
        (2.2, 1.15),
        (0.0, 1.12),
    ]
    bm = bmesh.new()
    c_segs = 64
    c_rings = []
    for r, z in cup_prof:
        ring = [bm.verts.new((math.cos(s / c_segs * math.pi * 2) * r, math.sin(s / c_segs * math.pi * 2) * r, z)) for s in range(c_segs)]
        c_rings.append(ring)
    for pi in range(len(c_rings) - 1):
        for s in range(c_segs):
            sn = (s + 1) % c_segs
            f = bm.faces.new((c_rings[pi][s], c_rings[pi][sn], c_rings[pi + 1][sn], c_rings[pi + 1][s]))
            f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    cup_mesh = bpy.data.meshes.new("TeaCup")
    bm.to_mesh(cup_mesh)
    bm.free()
    cup = bpy.data.objects.new("TeaCup", cup_mesh)
    cup.location = (-6.8, 10.2, 0.0)
    bpy.context.collection.objects.link(cup)
    objs["cup"] = cup

    # Tea liquid disc inside teacup (dark amber oolong catching warm specular glint!)
    bm = bmesh.new()
    ring = [bm.verts.new((math.cos(s / 48 * math.pi * 2) * 3.22, math.sin(s / 48 * math.pi * 2) * 3.22, 5.95)) for s in range(48)]
    bm.faces.new(ring)
    tea_mesh = bpy.data.meshes.new("TeaLiquid")
    bm.to_mesh(tea_mesh)
    bm.free()
    tea = bpy.data.objects.new("TeaLiquid", tea_mesh)
    tea.location = (-6.8, 10.2, 0.0)
    bpy.context.collection.objects.link(tea)
    objs["tea"] = tea

    # 4) Pair of dark rosewood/bamboo chopsticks resting rear-right on a tiny ceramic rest
    for idx, (ox, oy, yaw) in enumerate([(7.2, 6.8, 0.34), (8.15, 6.3, 0.31)]):
        bm = bmesh.new()
        r_thick, r_tip, length = 0.36, 0.16, 22.5
        s_ring = 16
        r0 = [bm.verts.new((math.cos(k / s_ring * math.pi * 2) * r_thick, -length * 0.5, math.sin(k / s_ring * math.pi * 2) * r_thick)) for k in range(s_ring)]
        r1 = [bm.verts.new((math.cos(k / s_ring * math.pi * 2) * r_tip, length * 0.5, math.sin(k / s_ring * math.pi * 2) * r_tip)) for k in range(s_ring)]
        for k in range(s_ring):
            kn = (k + 1) % s_ring
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.smooth = True
        bm.faces.new(list(reversed(r0)))
        bm.faces.new(r1)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        cm = bpy.data.meshes.new(f"Chopstick_{idx}")
        bm.to_mesh(cm)
        bm.free()
        co = bpy.data.objects.new(f"Chopstick_{idx}", cm)
        co.location = (ox, oy, 0.42)
        co.rotation_euler = (0.015, 0.0, yaw)
        bpy.context.collection.objects.link(co)
        objs[f"chopstick_{idx}"] = co

    # Small matte dark stoneware chopstick rest
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= 3.8
        v.co.y *= 1.15
        v.co.z *= 0.65
        if v.co.z > 0:
            v.co.z -= 0.16 * (1.0 - (v.co.x / 1.9) ** 2)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.14, segments=3, affect="EDGES")
    for f in bm.faces:
        f.smooth = True
    rm = bpy.data.meshes.new("ChopstickRest")
    bm.to_mesh(rm)
    bm.free()
    ro = bpy.data.objects.new("ChopstickRest", rm)
    ro.location = (8.4, 4.1, 0.32)
    ro.rotation_euler = (0, 0, 0.32)
    bpy.context.collection.objects.link(ro)
    objs["rest"] = ro

    return objs


def make_bake_materials(cookie_left, cookie_right, stage):
    """
    Sets up physically plausible matte-neutral diffuse materials for true Cycles
    multi-bounce GI irradiance + ambient occlusion baking, plus realistic preview shaders.
    """
    # Realistic warm biscuit material for Cycles preview AND indirect bounce color!
    mat_wafer = bpy.data.materials.new("WaferBake")
    mat_wafer.use_nodes = True
    nt = mat_wafer.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    # Realistic natural vanilla-golden fortune cookie bounce albedo (NOT neon orange!)
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    # Distance from UV center (0.5, 0.5) for caramelized outer rim
    sub_u = nt.nodes.new("ShaderNodeMath")
    sub_u.operation = "SUBTRACT"
    sub_u.inputs[1].default_value = 0.5
    sub_v = nt.nodes.new("ShaderNodeMath")
    sub_v.operation = "SUBTRACT"
    sub_v.inputs[1].default_value = 0.5
    sq_u = nt.nodes.new("ShaderNodeMath")
    sq_u.operation = "MULTIPLY"
    sq_v = nt.nodes.new("ShaderNodeMath")
    sq_v.operation = "MULTIPLY"
    add_sq = nt.nodes.new("ShaderNodeMath")
    add_sq.operation = "ADD"
    sqrt_r = nt.nodes.new("ShaderNodeMath")
    sqrt_r.operation = "SQRT"
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = (0.68, 0.48, 0.23, 1.0)  # Pale toasted vanilla-wheat center (linear!)
    el_mid = ramp.color_ramp.elements.new(0.41)
    el_mid.color = (0.48, 0.26, 0.095, 1.0)  # Golden baked mid
    ramp.color_ramp.elements[1].position = 0.495
    ramp.color_ramp.elements[1].color = (0.20, 0.085, 0.025, 1.0)  # Caramelized dark crisp edge

    nt.links.new(tex_coord.outputs["UV"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["X"], sub_u.inputs[0])
    nt.links.new(sep.outputs["Y"], sub_v.inputs[0])
    nt.links.new(sub_u.outputs["Value"], sq_u.inputs[0])
    nt.links.new(sub_u.outputs["Value"], sq_u.inputs[1])
    nt.links.new(sub_v.outputs["Value"], sq_v.inputs[0])
    nt.links.new(sub_v.outputs["Value"], sq_v.inputs[1])
    nt.links.new(sq_u.outputs["Value"], add_sq.inputs[0])
    nt.links.new(sq_v.outputs["Value"], add_sq.inputs[1])
    nt.links.new(add_sq.outputs["Value"], sqrt_r.inputs[0])
    nt.links.new(sqrt_r.outputs["Value"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.68

    mat_crumb = bpy.data.materials.new("CrumbEdge")
    mat_crumb.use_nodes = True
    mat_crumb.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.72, 0.57, 0.34, 1.0)
    mat_crumb.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.92

    for obj in (cookie_left, cookie_right):
        obj.data.materials.clear()
        obj.data.materials.append(mat_wafer)
        obj.data.materials.append(mat_crumb)

    # Dark matte stoneware dish
    mat_dish = bpy.data.materials.new("Stoneware")
    mat_dish.use_nodes = True
    b_dish = mat_dish.node_tree.nodes["Principled BSDF"]
    b_dish.inputs["Base Color"].default_value = (0.032, 0.029, 0.027, 1.0)
    b_dish.inputs["Roughness"].default_value = 0.58
    stage["dish"].data.materials.append(mat_dish)
    stage["cup"].data.materials.append(mat_dish)
    stage["rest"].data.materials.append(mat_dish)

    # Dark aged walnut / urushi table
    mat_table = bpy.data.materials.new("WalnutLacquer")
    mat_table.use_nodes = True
    b_tab = mat_table.node_tree.nodes["Principled BSDF"]
    b_tab.inputs["Base Color"].default_value = (0.022, 0.015, 0.012, 1.0)
    b_tab.inputs["Roughness"].default_value = 0.24
    stage["table"].data.materials.append(mat_table)

    # Dark tea surface
    mat_tea = bpy.data.materials.new("TeaLiquid")
    mat_tea.use_nodes = True
    b_tea = mat_tea.node_tree.nodes["Principled BSDF"]
    b_tea.inputs["Base Color"].default_value = (0.045, 0.018, 0.005, 1.0)
    b_tea.inputs["Roughness"].default_value = 0.05
    stage["tea"].data.materials.append(mat_tea)

    # Dark wood chopsticks
    mat_wood = bpy.data.materials.new("DarkWood")
    mat_wood.use_nodes = True
    b_w = mat_wood.node_tree.nodes["Principled BSDF"]
    b_w.inputs["Base Color"].default_value = (0.055, 0.028, 0.016, 1.0)
    b_w.inputs["Roughness"].default_value = 0.38
    stage["chopstick_0"].data.materials.append(mat_wood)
    stage["chopstick_1"].data.materials.append(mat_wood)

    return mat_wafer, mat_dish, mat_table


def setup_photographic_lighting():
    """Realistic tea-house table lighting: soft overhead tungsten lantern + cool faint night window."""
    # Dim natural night room ambient
    w = bpy.data.worlds.new("TeaRoom")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.035, 0.038, 0.048, 1.0)
    bg.inputs[1].default_value = 0.28

    def add_area(name, loc, target, energy, color, sx, sy):
        ld = bpy.data.lights.new(name, "AREA")
        ld.shape = "RECTANGLE"
        ld.size = sx
        ld.size_y = sy
        ld.energy = energy
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        direction = Vector(target) - Vector(loc)
        lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return lo

    # Soft warm 3300K overhead pendant lamp slightly forward-left (natural creamy warm white, NOT orange!)
    add_area("KeyLantern", (-10.0, -11.0, 22.0), (0, 0, 2.2), 18500.0, (1.0, 0.87, 0.70), 16.0, 16.0)
    # Warm grazing rim lantern from rear-right to kiss the thin caramelized rim & teacup glaze
    add_area("RimLantern", (13.0, 14.0, 11.0), (0, 0, 2.0), 11500.0, (1.0, 0.80, 0.56), 11.0, 10.0)
    # Subtle cool night window bounce from left-rear for photographic depth in shadows
    add_area("NightWindow", (-24.0, 6.0, 12.0), (0, 0, 2.0), 3400.0, (0.68, 0.80, 1.0), 22.0, 18.0)


def bake_cycles_maps(scene, cookie_left, cookie_right, stage, mat_wafer, mat_dish):
    """
    Runs true Cycles path-traced baking:
      1) cookie_ao.png (1024x1024): exact ray-traced multi-angle Ambient Occlusion inside the tight folds
      2) cookie_gi.png (1024x1024): true Cycles direct+indirect lighting irradiance (normalized cleanly)
      3) dish_shadow_ao.png (1024x1024): exact ray-traced soft shadow + warm golden cookie bounce on stoneware dish!
    """
    def prepare_bake_node(mat, img):
        nt = mat.node_tree
        node = nt.nodes.get("__bake_target") or nt.nodes.new("ShaderNodeTexImage")
        node.name = "__bake_target"
        node.image = img
        nt.nodes.active = node
        return node

    def select_only(objs):
        for o in bpy.data.objects:
            o.select_set(False)
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]

    # Set active UV to LightUV on both cookie halves
    for obj in (cookie_left, cookie_right):
        obj.data.uv_layers.active = obj.data.uv_layers["LightUV"]

    # 1) Bake true Cycles Ambient Occlusion for cookie (captures the deep hollow pocket & pinched V-crease!)
    img_ao = bpy.data.images.new("cookie_ao", 1024, 1024, alpha=False, float_buffer=False)
    prepare_bake_node(mat_wafer, img_ao)
    # Also attach node to crumb material so bake doesn't complain on slot 1
    prepare_bake_node(cookie_left.data.materials[1], img_ao)
    scene.cycles.samples = 96
    select_only([cookie_left, cookie_right])
    print("Baking Cycles AO (1024x1024, 96 samples)...", flush=True)
    bpy.ops.object.bake(type="AO", use_clear=True, margin=8, margin_type="EXTEND", target="IMAGE_TEXTURES")
    img_ao.filepath_raw = os.path.join(ASSETS, "cookie_ao.png")
    img_ao.file_format = "PNG"
    img_ao.save()

    # 2) Bake true Cycles Indirect GI bounce map (warm multi-bounce golden light trapped inside the cookie fold!)
    img_gi = bpy.data.images.new("cookie_gi", 1024, 1024, alpha=False, float_buffer=True)
    prepare_bake_node(mat_wafer, img_gi)
    prepare_bake_node(cookie_left.data.materials[1], img_gi)
    scene.cycles.samples = 96
    select_only([cookie_left, cookie_right])
    print("Baking Cycles Multi-Bounce GI (1024x1024, 96 samples)...", flush=True)
    bpy.ops.object.bake(
        type="DIFFUSE",
        pass_filter={"DIRECT", "INDIRECT"},
        use_clear=True,
        margin=8,
        margin_type="EXTEND",
        target="IMAGE_TEXTURES",
    )
    # Tone-compress irradiance smoothly into 8-bit PNG (scale 0..2.2 linear -> 0..1 sRGB-encoded)
    px = np.empty(1024 * 1024 * 4, dtype=np.float32)
    img_gi.pixels.foreach_get(px)
    rgb = px.reshape(1024, 1024, 4)[..., :3]
    med = float(np.percentile(rgb[rgb.sum(2) > 0.01], 92)) if np.any(rgb.sum(2) > 0.01) else 1.0
    norm = max(0.5, med * 1.15)
    print(f"Cookie GI 92nd percentile irradiance: {med:.3f}, normalizing by {norm:.3f}", flush=True)
    scaled = np.clip(rgb / norm, 0.0, 1.0)
    out_gi = bpy.data.images.new("cookie_gi_png", 1024, 1024, alpha=False, float_buffer=False)
    rgba = np.ones((1024, 1024, 4), dtype=np.float32)
    rgba[..., :3] = np.power(scaled, 1.0 / 2.2)
    out_gi.pixels.foreach_set(rgba.ravel())
    out_gi.filepath_raw = os.path.join(ASSETS, "cookie_gi.png")
    out_gi.file_format = "PNG"
    out_gi.save()

    # 3) Bake true Cycles Dish Shadow + Contact AO (exact soft shadow of the cookie resting on the stoneware dish!)
    dish = stage["dish"]
    dish.data.uv_layers.active = dish.data.uv_layers["UVMap"]
    img_dish = bpy.data.images.new("dish_shadow", 1024, 1024, alpha=False, float_buffer=True)
    prepare_bake_node(mat_dish, img_dish)
    # Temporarily set dish base color to white so baked diffuse = pure incident shadow + warm cookie bounce!
    b_dish = mat_dish.node_tree.nodes["Principled BSDF"]
    orig_col = tuple(b_dish.inputs["Base Color"].default_value)
    b_dish.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    b_dish.inputs["Roughness"].default_value = 1.0

    scene.cycles.samples = 96
    select_only([dish])
    print("Baking Cycles Dish Soft Shadow + Golden Bounce (1024x1024)...", flush=True)
    bpy.ops.object.bake(
        type="DIFFUSE",
        pass_filter={"DIRECT", "INDIRECT"},
        use_clear=True,
        margin=8,
        margin_type="EXTEND",
        target="IMAGE_TEXTURES",
    )
    b_dish.inputs["Base Color"].default_value = orig_col
    b_dish.inputs["Roughness"].default_value = 0.58

    px_d = np.empty(1024 * 1024 * 4, dtype=np.float32)
    img_dish.pixels.foreach_get(px_d)
    rgb_d = px_d.reshape(1024, 1024, 4)[..., :3]
    hi_d = float(np.percentile(rgb_d[rgb_d.sum(2) > 0.01], 95)) if np.any(rgb_d.sum(2) > 0.01) else 1.0
    norm_d = max(0.3, hi_d)
    out_dish = bpy.data.images.new("dish_shadow_png", 1024, 1024, alpha=False, float_buffer=False)
    rgba_d = np.ones((1024, 1024, 4), dtype=np.float32)
    rgba_d[..., :3] = np.power(np.clip(rgb_d / norm_d, 0.0, 1.0), 1.0 / 2.2)
    out_dish.pixels.foreach_set(rgba_d.ravel())
    out_dish.filepath_raw = os.path.join(ASSETS, "dish_shadow.png")
    out_dish.file_format = "PNG"
    out_dish.save()

    # Restore UVMap as active for export
    for obj in (cookie_left, cookie_right):
        obj.data.uv_layers.active = obj.data.uv_layers["UVMap"]


def render_cycles_preview(scene):
    """Renders a 540x720 AgX Cycles ground-truth macro preview with real thin-lens DOF!"""
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 68.0  # Classic 68mm macro lens look!
    cam_data.dof.use_dof = True
    cam_data.dof.focus_distance = 22.8
    cam_data.dof.aperture_fstop = 2.4
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (2.8, -21.2, 11.4)
    direction = Vector((0.0, 0.0, 2.3)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    scene.render.resolution_x = 540
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.cycles.samples = 48
    scene.render.filepath = os.path.join(PREVIEW_DIR, "cycles_preview.png")
    print("Rendering Cycles AgX ground-truth reference preview...", flush=True)
    bpy.ops.render.render(write_still=True)


def export_glbs(cookie_left, cookie_right, stage):
    """Exports clean, lightweight GLB meshes with both UVMap (uv0) and LightUV (uv1)."""
    def export_objs(objs, filename):
        for o in bpy.data.objects:
            o.select_set(False)
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.export_scene.gltf(
            filepath=os.path.join(ASSETS, filename),
            export_format="GLB",
            use_selection=True,
            export_apply=False,
            export_materials="NONE",
            export_normals=True,
            export_texcoords=True,
            export_yup=True,
        )

    # Export cookie halves in their local centered cookie frame (so Three.js can pivot/rotate/crack cleanly!)
    # Save resting transform, reset to identity for local export, restore if needed
    saved = [(o.location.copy(), o.rotation_euler.copy()) for o in (cookie_left, cookie_right)]
    for o in (cookie_left, cookie_right):
        o.location = (0, 0, 0)
        o.rotation_euler = (0, 0, 0)
    export_objs([cookie_left], "cookie_left.glb")
    export_objs([cookie_right], "cookie_right.glb")
    for o, (loc, rot) in zip((cookie_left, cookie_right), saved):
        o.location = loc
        o.rotation_euler = rot

    export_objs(
        [stage["dish"], stage["table"], stage["cup"], stage["tea"], stage["chopstick_0"], stage["chopstick_1"], stage["rest"]],
        "stage.glb",
    )
    print("Exported cookie_left.glb, cookie_right.glb, stage.glb!", flush=True)


def main():
    reset_scene()
    scene = setup_cycles_gpu(samples=96, bounces=6)

    cookie_left = build_cookie_half_mesh("CookieLeft", "left", u_segs=64, t_segs=96)
    cookie_right = build_cookie_half_mesh("CookieRight", "right", u_segs=64, t_segs=96)
    rotate_mesh_y_up_to_blender_z_up(cookie_left)
    rotate_mesh_y_up_to_blender_z_up(cookie_right)

    # Compute exact grounded resting pose on the stoneware dish (basin at Z = 0.54 cm):
    # Level roll (+1.2 deg) so BOTH plump bottom lobes sit solidly grounded on the ceramic basin!
    resting_rot = Euler((math.radians(38.0), math.radians(1.2), math.radians(14.0)), "XYZ")
    cookie_left.rotation_euler = resting_rot
    cookie_right.rotation_euler = resting_rot
    bpy.context.view_layer.update()

    # Find lowest Z across both halves and sit it right onto the ceramic basin (Z = 0.55 cm)
    min_z = 1e9
    for obj in (cookie_left, cookie_right):
        mat_w = obj.matrix_world
        for v in obj.data.vertices:
            wz = (mat_w @ v.co).z
            if wz < min_z:
                min_z = wz
    z_shift = 0.55 - min_z
    cookie_left.location = (0.0, 0.0, z_shift)
    cookie_right.location = (0.0, 0.0, z_shift)
    bpy.context.view_layer.update()
    print(f"Cookie resting height Z = {z_shift:.3f} cm (min contact = {min_z + z_shift:.3f} cm)", flush=True)

    stage = create_dish_and_table()
    mat_wafer, mat_dish, _ = make_bake_materials(cookie_left, cookie_right, stage)
    setup_photographic_lighting()

    # Export GLBs first, then bake Cycles maps unless --geo-only is passed
    export_glbs(cookie_left, cookie_right, stage)
    if "--geo-only" not in sys.argv:
        bake_cycles_maps(scene, cookie_left, cookie_right, stage, mat_wafer, mat_dish)
        render_cycles_preview(scene)
    print("ALL DONE! Cookie resting z_shift =", round(z_shift, 4), flush=True)


if __name__ == "__main__":
    main()
