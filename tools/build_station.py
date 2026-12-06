#!/usr/bin/env python3
"""Build clean, PBR-textured, mechanically grounded assets/station.glb and assets/ports.json."""

import json
import math
from pathlib import Path
import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial

REPO_DIR = Path("/Users/sara/mps-distributing-station")
PARTS_DIR = Path("/Users/sara/FabKit_MPS_Distributing/parts")
ASSETS_DIR = REPO_DIR / "assets"
ASSETS_DIR.mkdir(parents=True, exist_ok=True)


def make_mat(name: str, rgba, metallic: float = 0.0, roughness: float = 0.5):
    return PBRMaterial(
        name=name,
        baseColorFactor=rgba,
        metallicFactor=metallic,
        roughnessFactor=roughness,
    )


def box_mesh(extents, center, mat, rot_xyz=(0, 0, 0)):
    m = trimesh.creation.box(extents=extents)
    rx, ry, rz = [math.radians(a) for a in rot_xyz]
    if rx:
        m.apply_transform(trimesh.transformations.rotation_matrix(rx, [1, 0, 0]))
    if ry:
        m.apply_transform(trimesh.transformations.rotation_matrix(ry, [0, 1, 0]))
    if rz:
        m.apply_transform(trimesh.transformations.rotation_matrix(rz, [0, 0, 1]))
    m.apply_translation(center)
    m.visual = trimesh.visual.TextureVisuals(material=mat)
    return m


def cyl_mesh(radius, height, center, mat, axis="y", sections=28):
    m = trimesh.creation.cylinder(radius=radius, height=height, sections=sections)
    if axis == "y":
        m.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2, [1, 0, 0]))
    elif axis == "x":
        m.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2, [0, 1, 0]))
    m.apply_translation(center)
    m.visual = trimesh.visual.TextureVisuals(material=mat)
    return m


def resize_material_textures(mat, max_dim=384):
    """Cap embedded PIL textures: keep decals crisp (384px) and compress uniform/normal maps (128px)."""
    if mat is None:
        return
    mname = getattr(mat, "name", "") or ""
    is_decal = "decal" in mname.lower() or "gauge" in mname.lower()
    for attr in ("baseColorTexture", "metallicRoughnessTexture", "normalTexture", "emissiveTexture", "occlusionTexture"):
        img = getattr(mat, attr, None)
        if img is not None and hasattr(img, "size"):
            cap = max_dim if (is_decal and attr == "baseColorTexture") else 128
            w, h = img.size
            if max(w, h) > cap:
                scale = cap / max(w, h)
                resized = img.resize((max(1, int(w * scale)), max(1, int(h * scale))))
                setattr(mat, attr, resized)


def load_glb(name: str) -> trimesh.Scene:
    p = PARTS_DIR / name / f"{name}.glb"
    sc = trimesh.load(p, force="scene")
    for g in sc.geometry.values():
        mat = getattr(g.visual, "material", None)
        resize_material_textures(mat, max_dim=384)
    return sc


def make_transform(pos, rot_xyz=(0, 0, 0), scale=1.0, pre_offset=(0, 0, 0)):
    T = np.eye(4)
    if any(pre_offset):
        T_pre = np.eye(4)
        T_pre[:3, 3] = pre_offset
        T = T_pre @ T
    if scale != 1.0:
        S = np.eye(4)
        S[0, 0] = S[1, 1] = S[2, 2] = scale
        T = S @ T
    rx, ry, rz = [math.radians(a) for a in rot_xyz]
    if rx:
        T = trimesh.transformations.rotation_matrix(rx, [1, 0, 0]) @ T
    if ry:
        T = trimesh.transformations.rotation_matrix(ry, [0, 1, 0]) @ T
    if rz:
        T = trimesh.transformations.rotation_matrix(rz, [0, 0, 1]) @ T
    T_pos = np.eye(4)
    T_pos[:3, 3] = pos
    return T_pos @ T


def add_part(
    asm: trimesh.Scene,
    name: str,
    pos,
    rot_xyz=(0, 0, 0),
    scale=1.0,
    prefix=None,
    pre_offset=(0, 0, 0),
    exclude_mats=(),
    node_filter=None,
    comp_filter=None,
):
    sc = load_glb(name)
    T = make_transform(pos, rot_xyz=rot_xyz, scale=scale, pre_offset=pre_offset)
    tag = prefix or name
    idx = 0
    for n in sc.graph.nodes_geometry:
        if node_filter is not None and not node_filter(n):
            continue
        node_tf, gid = sc.graph[n]
        geom = sc.geometry[gid]
        mat = getattr(geom.visual, "material", None)
        mname = getattr(mat, "name", "") or ""
        if mname in exclude_mats:
            continue
        g = geom.copy()
        g.apply_transform(node_tf)
        if comp_filter is not None:
            parts = g.split(only_watertight=False, repair=False)
            kept = [p for p in parts if comp_filter(p, mname)]
            if not kept:
                continue
            g = trimesh.util.concatenate(kept) if len(kept) > 1 else kept[0]
            if mat is not None:
                g.visual.material = mat
        g.apply_transform(T)
        asm.add_geometry(g, node_name=f"{tag}__{idx}_{gid}")
        idx += 1


def build_magazine_assembly(asm, mag_x, y_plate, mag_z, y_pick, alu_light, alu_dark, alu_blue, acrylic):
    """Stacking magazine (-WG1) with machined 26 mm pusher base block & raised pick-up pocket."""
    base_h = y_pick - y_plate  # 0.026 m
    # Solid machined housing under magazine + pusher channel along +X
    asm.add_geometry(box_mesh([0.092, base_h, 0.084], [mag_x, y_plate + base_h / 2, mag_z], alu_dark), node_name="mag__base")
    # Side walls flanking bottom puck eject tunnel
    wall_h = 0.030
    asm.add_geometry(box_mesh([0.072, wall_h, 0.016], [mag_x, y_pick + wall_h / 2, mag_z - 0.032], alu_dark), node_name="mag__wall_r")
    asm.add_geometry(box_mesh([0.072, wall_h, 0.016], [mag_x, y_pick + wall_h / 2, mag_z + 0.032], alu_dark), node_name="mag__wall_f")
    # Collar plate supporting transparent magazine tube
    collar_y = y_pick + wall_h
    asm.add_geometry(box_mesh([0.080, 0.010, 0.084], [mag_x, collar_y + 0.005, mag_z], alu_light), node_name="mag__collar")
    # Vertical transparent acrylic magazine tube (22 segments leaving front inspection slot)
    seg_n = 22
    r_mid = 0.023
    thick = 0.004
    h_tube = 0.210
    y_tube = collar_y + 0.010 + h_tube / 2
    for i in range(seg_n):
        a0 = math.radians(26 + i * (308.0 / seg_n))
        a1 = math.radians(26 + (i + 1) * (308.0 / seg_n))
        am = 0.5 * (a0 + a1)
        arc_w = r_mid * (a1 - a0) * 1.08
        seg = box_mesh([thick, h_tube, arc_w], [0, 0, 0], acrylic)
        seg.apply_transform(trimesh.transformations.rotation_matrix(-am, [0, 1, 0]))
        seg.apply_translation([mag_x + r_mid * math.sin(am), y_tube, mag_z + r_mid * math.cos(am)])
        asm.add_geometry(seg, node_name=f"mag__tube_{i}")
    # Blue top retaining cap
    asm.add_geometry(box_mesh([0.056, 0.006, 0.056], [mag_x, collar_y + 0.010 + h_tube + 0.003, mag_z], alu_blue), node_name="mag__cap")
    # Grounded pick-up pocket block extending +X to PICK_X (mag_x + 0.085)
    asm.add_geometry(box_mesh([0.098, base_h, 0.064], [mag_x + 0.064, y_plate + base_h / 2, mag_z], alu_light), node_name="mag__pocket")
    # Front end-stop lip and side guides on pick-up pocket
    asm.add_geometry(box_mesh([0.006, 0.014, 0.056], [mag_x + 0.110, y_pick + 0.007, mag_z], alu_blue), node_name="mag__stop")
    asm.add_geometry(box_mesh([0.060, 0.008, 0.006], [mag_x + 0.080, y_pick + 0.004, mag_z - 0.026], alu_dark), node_name="mag__guide_r")
    asm.add_geometry(box_mesh([0.060, 0.008, 0.006], [mag_x + 0.080, y_pick + 0.004, mag_z + 0.026], alu_dark), node_name="mag__guide_f")


def build_swivel_arm(asm, rot_x, arm_y, mag_z, arm_r, alu_light, alu_blue, steel, brass):
    """Machined aluminium swivel arm with hub centered on 2A shaft and vertical linear bushing sleeve at tip."""
    # Hub clamped onto 2A shaft
    asm.add_geometry(cyl_mesh(0.015, 0.016, [rot_x, arm_y + 0.006, mag_z], alu_blue), node_name="swivel_arm__hub")
    # Arm beam extending -X to PICK_X
    asm.add_geometry(box_mesh([arm_r, 0.010, 0.022], [rot_x - arm_r / 2, arm_y + 0.009, mag_z], alu_light), node_name="swivel_arm__beam")
    # Tip housing + bronze/steel vertical guide sleeve for compliant vacuum cup stem
    tip_x = rot_x - arm_r
    asm.add_geometry(cyl_mesh(0.014, 0.018, [tip_x, arm_y + 0.006, mag_z], steel), node_name="swivel_arm__tip")
    asm.add_geometry(cyl_mesh(0.009, 0.024, [tip_x, arm_y + 0.008, mag_z], brass), node_name="swivel_arm__bushing")


def build_output_chute(asm, trans_x, y_plate, z0, z1, y0, slope_deg, alu_light, alu_dark, alu_blue, rubber):
    """Inclined 7-deg downstream output chute from (trans_x, z0) sloping forward (+Z) to z1 with grounded legs & end-stop."""
    L = z1 - z0
    rad = math.radians(slope_deg)
    zc = 0.5 * (z0 + z1)
    yc = y0 - 0.5 * L * math.sin(rad)
    # Main ramp slab (thickness 6 mm, top surface passes through (z0, y0))
    ramp_t = 0.006
    slab_y = yc - (ramp_t / 2) * math.cos(rad)
    slab_z = zc - (ramp_t / 2) * math.sin(rad)
    asm.add_geometry(
        box_mesh([0.062, ramp_t, L + 0.044], [trans_x, slab_y, slab_z], alu_light, rot_xyz=(slope_deg, 0, 0)),
        node_name="chute_out__ramp",
    )
    # Left & right blue anodised guide rails (52 mm inner clear width for D40 pucks)
    rail_h = 0.018
    for side, sname in [(-0.0285, "rail_l"), (0.0285, "rail_r")]:
        ry = yc + (rail_h / 2) * math.cos(rad)
        rz = zc + (rail_h / 2) * math.sin(rad)
        asm.add_geometry(
            box_mesh([0.005, rail_h, L + 0.044], [trans_x + side, ry, rz], alu_blue, rot_xyz=(slope_deg, 0, 0)),
            node_name=f"chute_out__{sname}",
        )
    # Rear receiving backstop at z0 - 0.022
    y_back = y0 + 0.022 * math.sin(rad)
    asm.add_geometry(
        box_mesh([0.062, 0.020, 0.005], [trans_x, y_back + 0.010, z0 - 0.024], alu_blue),
        node_name="chute_out__backstop",
    )
    # Front cushioned rubber end-stop bumper at z1 + 0.022
    y_end = y0 - (L + 0.020) * math.sin(rad)
    asm.add_geometry(
        box_mesh([0.062, 0.022, 0.008], [trans_x, y_end + 0.010, z1 + 0.022], rubber),
        node_name="chute_out__bumper",
    )
    # Grounded rear support pedestal on mps_plate at z = z0
    rear_h = max(0.004, y0 - ramp_t - y_plate)
    asm.add_geometry(
        box_mesh([0.056, rear_h, 0.036], [trans_x, y_plate + rear_h / 2, z0], alu_dark),
        node_name="chute_out__leg_rear",
    )
    # Grounded mid support on mps_plate at z = 0.130 (just before front edge of plate at 0.155)
    z_mid = 0.130
    y_mid_bot = y0 - (z_mid - z0) * math.sin(rad) - ramp_t
    mid_h = max(0.004, y_mid_bot - y_plate)
    asm.add_geometry(
        box_mesh([0.056, mid_h, 0.018], [trans_x, y_plate + mid_h / 2, z_mid], alu_dark),
        node_name="chute_out__leg_mid",
    )
    # Grounded front support legs bolted to table (Y = 0.0) at z = z1 - 0.010
    z_front = z1 - 0.010
    y_front_bot = y0 - (z_front - z0) * math.sin(rad) - ramp_t
    if y_front_bot > 0.002:
        asm.add_geometry(
            box_mesh([0.056, y_front_bot, 0.018], [trans_x, y_front_bot / 2, z_front], alu_dark),
            node_name="chute_out__leg_front",
        )


def build():
    asm = trimesh.Scene()

    Y_PLATE = 0.025
    Y_PICK = Y_PLATE + 0.026   # 0.051 (puck bottom on pick pocket; puck top = 0.076)
    MAG_X, MAG_Z = -0.220, 0.025
    PICK_X = MAG_X + 0.085     # -0.135
    CYL_X = MAG_X - 0.225      # -0.445
    CYL_Y = Y_PLATE + 0.032    # 0.057 (matches cylinder_foot_iso15552_32 exact axis height 32 mm)
    ROT_X = PICK_X + 0.115     # -0.020
    TRANS_X = ROT_X + 0.115    # +0.095
    RISER_H = 0.048            # rot_riser top at Y = 0.073
    ARM_Y = Y_PLATE + RISER_H + 0.062  # 0.135 (seats directly on rot_2a shaft top 0.1373)
    CUP_REST_Y = 0.086         # cup bottom lip 10 mm clear above pick puck top (0.076)

    CHUTE_Z0 = MAG_Z           # +0.025
    CHUTE_Z1 = 0.305           # 280 mm inclined output chute
    CHUTE_Y0 = Y_PLATE + 0.028 # 0.053 (clears plate front by 12 mm, ends 19 mm above table)
    CHUTE_SLOPE = 7.0          # degrees

    alu_dark = make_mat("alu_dark", [58, 64, 72, 255], metallic=0.75, roughness=0.40)
    alu_light = make_mat("alu_light", [202, 208, 216, 255], metallic=0.82, roughness=0.30)
    alu_blue = make_mat("festo_blue", [18, 108, 184, 255], metallic=0.25, roughness=0.36)
    steel = make_mat("steel_machined", [175, 182, 190, 255], metallic=0.90, roughness=0.22)
    brass = make_mat("brass_fitting", [206, 168, 72, 255], metallic=0.88, roughness=0.26)
    acrylic = make_mat("acrylic_smoke", [175, 205, 225, 175], metallic=0.05, roughness=0.14)
    rubber = make_mat("rubber_stop", [32, 34, 38, 255], metallic=0.0, roughness=0.85)
    duct_grey = make_mat("cable_duct", [95, 102, 112, 255], metallic=0.05, roughness=0.65)
    din_mat = make_mat("din_rail", [182, 188, 196, 255], metallic=0.85, roughness=0.28)

    # 1. Machine Table & MPS Slotted Profile Plate (X in [-0.49, +0.21], Z in [-0.195, +0.155])
    add_part(asm, "profile_table_40", [0.0, 0.0, 0.0], prefix="table")
    add_part(asm, "mps_profile_plate_700x350", [-0.14, 0.0, -0.02], prefix="mps_plate")

    # 2. Stacking Magazine (-WG1) + prototype workpiece puck
    build_magazine_assembly(asm, MAG_X, Y_PLATE, MAG_Z, Y_PICK, alu_light, alu_dark, alu_blue, acrylic)
    add_part(asm, "workpiece_puck_D40x25", [0.0, 0.0, 0.0], prefix="puck_proto")

    # 3. Pusher Cylinder 1A (-MM1) + Feet + Reed Sensors PS1/PS2 + Flow Control Elbows
    add_part(asm, "cylinder_iso15552_32_S50", [CYL_X, CYL_Y, MAG_Z], prefix="cyl_1a")
    add_part(asm, "cylinder_foot_iso15552_32", [CYL_X, Y_PLATE, MAG_Z], prefix="foot_1a_r")
    add_part(asm, "cylinder_foot_iso15552_32", [CYL_X + 0.144, Y_PLATE, MAG_Z], rot_xyz=(0, 180, 0), prefix="foot_1a_f")
    # Reed sensors snapped flush into front T-slot (slot_neg_y_top: z = +0.0215, y = +0.0120)
    add_part(asm, "reed_sensor_slot_v2_T-PNP-M8", [CYL_X + 0.024, CYL_Y + 0.012, MAG_Z + 0.0215], prefix="ps1")
    add_part(asm, "reed_sensor_slot_v2_T-PNP-M8", [CYL_X + 0.104, CYL_Y + 0.012, MAG_Z + 0.0215], prefix="ps2")
    # Flow control elbows screwed straight into port_a & port_b, rotated so tube collets point -Z toward manifold!
    add_part(asm, "flow_control_elbow_v2_G1-8-6", [CYL_X + 0.0105, CYL_Y + 0.0225, MAG_Z], rot_xyz=(0, 90, 0), prefix="fc_1a_r")
    add_part(asm, "flow_control_elbow_v2_G1-8-6", [CYL_X + 0.1335, CYL_Y + 0.0225, MAG_Z], rot_xyz=(0, 90, 0), prefix="fc_1a_f")

    # 4. Semi-rotary Actuator 2A (-MM2) on Riser + Rotating Shaft + Swivel Arm + Vacuum Cup 3V4 + Inclined Output Chute
    asm.add_geometry(box_mesh([0.130, RISER_H, 0.095], [ROT_X, Y_PLATE + RISER_H / 2, MAG_Z], alu_dark), node_name="rot_riser__body")

    # Clean rot_2a: strip hose_rubber, cable_pvc, and stray M8 plug outside actuator body; center shaft dead-on (ROT_X, MAG_Z), rotate 180 deg so ports face -Z!
    def rot_comp_ok(mesh, mname):
        c = mesh.centroid
        return c[0] < -0.012 and c[2] > -0.028

    rot_pos = [ROT_X, Y_PLATE + RISER_H - 0.003, MAG_Z]
    rot_pre = [0.0380, 0.0, 0.0064]  # shifts Shaft (-0.0380, y, -0.0064) to local origin (0, y, 0)
    add_part(
        asm,
        "kit_rotary_actuator_vane_small",
        rot_pos,
        rot_xyz=(0, 180, 0),
        pre_offset=rot_pre,
        prefix="rot_2a",
        exclude_mats=("hose_rubber", "cable_pvc"),
        node_filter=lambda n: not n.startswith("Shaft"),
        comp_filter=rot_comp_ok,
    )
    add_part(
        asm,
        "kit_rotary_actuator_vane_small",
        rot_pos,
        rot_xyz=(0, 180, 0),
        pre_offset=rot_pre,
        prefix="rot_2a_shaft",
        node_filter=lambda n: n.startswith("Shaft"),
    )

    build_swivel_arm(asm, ROT_X, ARM_Y, MAG_Z, 0.115, alu_light, alu_blue, steel, brass)
    add_part(asm, "kit_vacuum_cup_small", [PICK_X, CUP_REST_Y, MAG_Z], prefix="vac_cup_3v4")

    # Inclined downstream output chute at TRANS_X
    build_output_chute(asm, TRANS_X, Y_PLATE, CHUTE_Z0, CHUTE_Z1, CHUTE_Y0, CHUTE_SLOPE, alu_light, alu_dark, alu_blue, rubber)

    # End-position switches LS1 (0 deg) & LS2 (180 deg) on grounded L-brackets bolted flush on rot_riser (no floating cable_pvc!)
    for sid, sx in [("ls1", ROT_X - 0.048), ("ls2", ROT_X + 0.048)]:
        asm.add_geometry(box_mesh([0.018, 0.004, 0.040], [sx, Y_PLATE + RISER_H + 0.002, MAG_Z + 0.010], alu_dark), node_name=f"{sid}__brk_base")
        add_part(
            asm,
            "kit_photoelectric_sensor_limit_switch_small",
            [sx, Y_PLATE + RISER_H + 0.004, MAG_Z - 0.008],
            rot_xyz=(0, 0, 0),
            prefix=sid,
            exclude_mats=("cable_pvc",),
        )

    # Optical workpiece presence sensor (-BG5) on grounded L-bracket bolted to plate, aiming -Z into magazine window
    opt_x, opt_z = MAG_X + 0.022, MAG_Z + 0.068
    asm.add_geometry(box_mesh([0.028, 0.006, 0.044], [opt_x, Y_PLATE + 0.003, opt_z], alu_dark), node_name="opt_part__brk_base")
    add_part(asm, "kit_photoelectric_sensor_limit_switch_default", [opt_x, Y_PLATE + 0.006, opt_z], rot_xyz=(0, 180, 0), prefix="opt_part")

    # 5. Rear Utility Row (Z = -0.125): FRL (0Z1) on L-bracket + Manifold (-QM0) + Cleaned Venturi Ejector (3V2) + Vacuum T-Block & Switch (3A)
    FRL_X, FRL_Z = -0.425, -0.125
    FRL_Y = Y_PLATE + 0.095  # bowl clears plate cleanly by 16 mm
    # Grounded steel L-bracket supporting FRL rear mount port (z = FRL_Z - 0.029)
    asm.add_geometry(box_mesh([0.044, 0.006, 0.040], [FRL_X, Y_PLATE + 0.003, FRL_Z - 0.036], alu_dark), node_name="frl_0z1__brk_foot")
    asm.add_geometry(box_mesh([0.044, FRL_Y - Y_PLATE + 0.020, 0.008], [FRL_X, (Y_PLATE + FRL_Y + 0.020) / 2, FRL_Z - 0.033], alu_dark), node_name="frl_0z1__brk_post")
    asm.add_geometry(cyl_mesh(0.008, 0.018, [FRL_X - 0.062, FRL_Y, FRL_Z], brass, axis="x"), node_name="frl_0z1__inlet_plug")
    add_part(asm, "frl_unit_v2_G1-4", [FRL_X, FRL_Y, FRL_Z], prefix="frl_0z1")

    MAN_X, MAN_Z = -0.215, -0.125
    add_part(asm, "valve_manifold_iso15407_v2_18_S4", [MAN_X, Y_PLATE, MAN_Z], prefix="manifold_qm0")
    st_x = [MAN_X - 0.0285, MAN_X - 0.0095, MAN_X + 0.0095, MAN_X + 0.0285]
    add_part(asm, "valve_52_iso15407_v2_18-D", [st_x[0], Y_PLATE + 0.044, MAN_Z], prefix="valve_1v1")
    add_part(asm, "valve_52_iso15407_v2_18-D", [st_x[1], Y_PLATE + 0.044, MAN_Z], prefix="valve_2v1")
    add_part(asm, "valve_52_iso15407_v2_18-S", [st_x[2], Y_PLATE + 0.044, MAN_Z], prefix="valve_3v1")
    add_part(asm, "valve_blank_plate_v2_18", [st_x[3], Y_PLATE + 0.044, MAN_Z], prefix="blank_4")
    # Exhaust silencers screwed into REAL r3/r5 ports on -X end (clearing mps_plate cleanly)
    add_part(asm, "silencer_v2_G1-4", [MAN_X - 0.062, Y_PLATE + 0.0105, MAN_Z - 0.013], rot_xyz=(0, 0, 90), prefix="man_sil_3")
    add_part(asm, "silencer_v2_G1-4", [MAN_X - 0.062, Y_PLATE + 0.0105, MAN_Z + 0.013], rot_xyz=(0, 0, 90), prefix="man_sil_5")
    # Push-in fittings seated in manifold +Z working ports (st1_2, st1_4, st2_2, st2_4, st3_4)
    for fi, (fx, fy) in enumerate([
        (st_x[0], Y_PLATE + 0.009), (st_x[0], Y_PLATE + 0.0259),
        (st_x[1], Y_PLATE + 0.009), (st_x[1], Y_PLATE + 0.0259),
        (st_x[2], Y_PLATE + 0.0259),
    ]):
        asm.add_geometry(cyl_mesh(0.0055, 0.010, [fx, fy, MAN_Z + 0.030], brass, axis="z"), node_name=f"manifold_qm0__fit_{fi}")
        asm.add_geometry(cyl_mesh(0.0045, 0.004, [fx, fy, MAN_Z + 0.036], alu_blue, axis="z"), node_name=f"manifold_qm0__col_{fi}")

    # Cleaned Venturi Vacuum Ejector 3V2 (no dangling demo hose or phantom cup!)
    EJECT_X, EJECT_Z = 0.015, -0.128
    EJECT_SCALE = 0.85

    def eject_comp_ok(mesh, mname):
        c = mesh.centroid
        return (0.030 <= c[0] <= 0.155) and (-0.105 <= c[2] <= -0.020) and (c[1] <= 0.055)

    add_part(
        asm,
        "kit_vacuum_generator_ejector_small",
        [EJECT_X, Y_PLATE, EJECT_Z],
        scale=EJECT_SCALE,
        pre_offset=[-0.0929, 0.0, 0.0684],
        prefix="vac_ejector_3v2",
        exclude_mats=("hose_rubber", "rubber_black"),
        comp_filter=eject_comp_ok,
    )

    # Machined Aluminium Vacuum T-Manifold Block bolted to plate with 3A pressure switch screwed vertically into top!
    TBLK_X, TBLK_Z = 0.125, -0.128
    TBLK_H = 0.024
    asm.add_geometry(box_mesh([0.034, TBLK_H, 0.028], [TBLK_X, Y_PLATE + TBLK_H / 2, TBLK_Z], alu_light), node_name="vac_tblock__body")
    asm.add_geometry(cyl_mesh(0.0055, 0.010, [TBLK_X - 0.020, Y_PLATE + 0.014, TBLK_Z], brass, axis="x"), node_name="vac_tblock__fit_in")
    asm.add_geometry(cyl_mesh(0.0055, 0.010, [TBLK_X, Y_PLATE + 0.014, TBLK_Z + 0.017], brass, axis="z"), node_name="vac_tblock__fit_out")
    asm.add_geometry(cyl_mesh(0.0045, 0.004, [TBLK_X, Y_PLATE + 0.014, TBLK_Z + 0.023], alu_blue, axis="z"), node_name="vac_tblock__col_out")
    # Screw vac_switch_3a threaded stem (bottom 8 mm) cleanly down into top of vac_tblock
    add_part(asm, "kit_pressure_transducer_switch_small", [TBLK_X, Y_PLATE + TBLK_H - 0.008, TBLK_Z], prefix="vac_switch_3a")

    # 6. Control & Electrical Section: Grounded Cable Duct + Grounded PLC DIN Stand + Front DIN Rail + Operator Stations
    # Slotted PVC cable duct between MPS plate and control zone
    asm.add_geometry(box_mesh([0.026, 0.028, 0.310], [0.236, 0.014, -0.010], duct_grey), node_name="cable_duct__body")
    asm.add_geometry(box_mesh([0.028, 0.004, 0.312], [0.236, 0.029, -0.010], alu_dark), node_name="cable_duct__lid")

    PLC_X, PLC_Z = 0.415, -0.055
    add_part(asm, "kit_plc_rack_default", [PLC_X, 0.0, PLC_Z], prefix="plc_kf1")
    # Grounded DIN rail stand passing directly through plc_kf1 rear DIN slot (Y=0.0525..0.0875, Z=PLC_Z - 0.064)
    din_plc_z = PLC_Z - 0.066
    asm.add_geometry(box_mesh([0.296, 0.035, 0.008], [PLC_X, 0.070, din_plc_z], din_mat), node_name="din_plc__rail")
    asm.add_geometry(box_mesh([0.016, 0.092, 0.024], [PLC_X - 0.142, 0.046, din_plc_z], alu_dark), node_name="din_plc__foot_l")
    asm.add_geometry(box_mesh([0.016, 0.092, 0.024], [PLC_X + 0.142, 0.046, din_plc_z], alu_dark), node_name="din_plc__foot_r")

    # Grounded front DIN rail holding MCB, 24V PSU, and terminal strip flush
    asm.add_geometry(box_mesh([0.260, 0.035, 0.008], [0.395, 0.0455, 0.111], din_mat), node_name="din_rail_ctrl__rail")
    asm.add_geometry(box_mesh([0.016, 0.045, 0.020], [0.275, 0.0225, 0.111], alu_dark), node_name="din_rail_ctrl__foot_l")
    asm.add_geometry(box_mesh([0.016, 0.045, 0.020], [0.515, 0.0225, 0.111], alu_dark), node_name="din_rail_ctrl__foot_r")
    add_part(asm, "mcb_C6", [0.285, 0.046, 0.115], prefix="mcb_fc1")
    add_part(asm, "psu_24v_2.5A", [0.325, 0.048, 0.115], prefix="psu_tb1")
    add_part(asm, "terminal_strip_2x12", [0.435, 0.024, 0.115], prefix="xd1")

    add_part(asm, "button_station_2", [0.340, 0.0, 0.255], prefix="buttons_sf2")
    add_part(asm, "estop_station_1", [0.475, 0.0, 0.255], prefix="estop_sf1")
    add_part(asm, "stack_light_3", [0.515, 0.0, -0.240], prefix="stack_pf1")

    out_glb = ASSETS_DIR / "station.glb"
    out_glb.write_bytes(asm.export(file_type="glb"))
    print(f"[build] Wrote {out_glb} ({out_glb.stat().st_size / 1e6:.2f} MB)")

    # Exact CAD port-to-port pneumatic tube and cable coordinates
    ports = {
        "layout": {
            "Y_PLATE": Y_PLATE,
            "Y_PICK": Y_PICK,
            "MAG_X": MAG_X,
            "PICK_X": PICK_X,
            "CYL_X": CYL_X,
            "CYL_Y": CYL_Y,
            "ROT_X": ROT_X,
            "TRANS_X": TRANS_X,
            "MAG_Z": MAG_Z,
            "RISER_H": RISER_H,
            "ARM_Y": ARM_Y,
            "CUP_REST_Y": CUP_REST_Y,
            "ARM_R": 0.115,
            "PUCK_H": 0.025,
            "PUCK_R": 0.020,
            "CHUTE_Z0": CHUTE_Z0,
            "CHUTE_Z1": CHUTE_Z1,
            "CHUTE_Y0": CHUTE_Y0,
            "CHUTE_SLOPE": CHUTE_SLOPE,
            "STACK_X": 0.515,
            "STACK_Z": -0.234,
        },
        "tubes": {
            # T00: FRL exact out port -> manifold exact p inlet port
            "T00": [
                [FRL_X + 0.054, FRL_Y, FRL_Z],
                [FRL_X + 0.072, FRL_Y, FRL_Z],
                [FRL_X + 0.088, Y_PLATE + 0.0223, FRL_Z],
                [MAN_X - 0.062, Y_PLATE + 0.0223, MAN_Z],
            ],
            # T01: Manifold st1_2 -> 1A rear flow-control elbow (-Z tube collet)
            "T01": [
                [st_x[0], Y_PLATE + 0.009, MAN_Z + 0.036],
                [st_x[0] - 0.020, Y_PLATE + 0.009, -0.068],
                [CYL_X + 0.0105, Y_PLATE + 0.016, -0.058],
                [CYL_X + 0.0105, CYL_Y + 0.0356, MAG_Z - 0.0158],
            ],
            # T02: Manifold st1_4 -> 1A front flow-control elbow (-Z tube collet)
            "T02": [
                [st_x[0], Y_PLATE + 0.0259, MAN_Z + 0.036],
                [st_x[0] - 0.010, Y_PLATE + 0.020, -0.062],
                [CYL_X + 0.1335, Y_PLATE + 0.020, -0.050],
                [CYL_X + 0.1335, CYL_Y + 0.0356, MAG_Z - 0.0158],
            ],
            # T03: Manifold st2_2 -> rot_2a left blue push-in fitting (facing -Z!)
            "T03": [
                [st_x[1], Y_PLATE + 0.009, MAN_Z + 0.036],
                [st_x[1] + 0.030, Y_PLATE + 0.009, -0.066],
                [ROT_X - 0.018, Y_PLATE + 0.020, -0.058],
                [ROT_X - 0.0085, Y_PLATE + RISER_H + 0.0302, MAG_Z - 0.0446],
            ],
            # T04: Manifold st2_4 -> rot_2a right blue push-in fitting (facing -Z!)
            "T04": [
                [st_x[1], Y_PLATE + 0.0259, MAN_Z + 0.036],
                [st_x[1] + 0.055, Y_PLATE + 0.020, -0.062],
                [ROT_X + 0.016, Y_PLATE + 0.032, -0.058],
                [ROT_X + 0.0085, Y_PLATE + RISER_H + 0.0302, MAG_Z - 0.0446],
            ],
            # T05: Manifold st3_4 -> vac_ejector_3v2 left supply fitting
            "T05": [
                [st_x[2], Y_PLATE + 0.0259, MAN_Z + 0.036],
                [st_x[2] + 0.045, Y_PLATE + 0.015, -0.075],
                [EJECT_X - 0.075, Y_PLATE + 0.015, EJECT_Z],
                [EJECT_X - 0.042, Y_PLATE + 0.015, EJECT_Z],
            ],
            # T07: vac_ejector_3v2 front vacuum port -> vac_tblock left brass fitting
            "T07": [
                [EJECT_X + 0.004, Y_PLATE + 0.015, EJECT_Z + 0.030],
                [EJECT_X + 0.040, Y_PLATE + 0.014, EJECT_Z + 0.030],
                [TBLK_X - 0.040, Y_PLATE + 0.014, TBLK_Z + 0.012],
                [TBLK_X - 0.024, Y_PLATE + 0.014, TBLK_Z],
            ],
            # T06_start: vac_tblock front blue push-in collet -> dynamic vacuum tube up to moving suction cup 3V4!
            "T06_start": [TBLK_X, Y_PLATE + 0.014, TBLK_Z + 0.025],
        },
        "cables": {
            # W_MAN: Manifold exact M23 multipole connector (+X) -> cable duct -> PLC
            "W_MAN": [
                [MAN_X + 0.077, Y_PLATE + 0.0198, MAN_Z],
                [MAN_X + 0.115, Y_PLATE + 0.006, -0.175],
                [0.205, Y_PLATE + 0.006, -0.175],
                [0.236, 0.012, -0.150],
                [0.236, 0.012, -0.055],
                [PLC_X - 0.120, 0.020, PLC_Z],
            ],
            # W_BTN: Start/Stop box -> cable duct -> terminal strip / PLC
            "W_BTN": [
                [0.340, 0.010, 0.195],
                [0.340, 0.004, 0.150],
                [0.435, 0.010, 0.125],
            ],
            # W_ESTOP: E-stop box -> terminal strip / PLC
            "W_ESTOP": [
                [0.475, 0.010, 0.218],
                [0.475, 0.004, 0.150],
                [0.460, 0.010, 0.125],
            ],
            # W_STACK: Stack light base -> cable duct -> PLC rear
            "W_STACK": [
                [0.515, 0.008, -0.210],
                [0.515, 0.004, -0.145],
                [PLC_X + 0.080, 0.012, PLC_Z - 0.055],
            ],
            # W_SENS: Sensors (PS1/PS2, OPT, LS1/LS2, 3A) routed along front plate T-slot into cable duct (clears chute leg at z=0.130)
            "W_SENS": [
                [CYL_X + 0.064, CYL_Y + 0.012, MAG_Z + 0.022],
                [CYL_X + 0.064, Y_PLATE + 0.004, 0.148],
                [opt_x, Y_PLATE + 0.004, 0.148],
                [0.195, Y_PLATE + 0.004, 0.148],
                [0.236, 0.012, 0.115],
                [0.236, 0.012, -0.020],
                [PLC_X - 0.120, 0.020, PLC_Z + 0.030],
            ],
        },
    }
    out_ports = ASSETS_DIR / "ports.json"
    out_ports.write_text(json.dumps(ports, indent=2))
    print(f"[build] Wrote {out_ports}")


if __name__ == "__main__":
    build()
