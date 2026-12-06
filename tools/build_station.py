#!/usr/bin/env python3
"""Build clean, articulated assets/station.glb and assets/ports.json from FabKit library parts."""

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


def box_mesh(extents, center, mat):
    m = trimesh.creation.box(extents=extents)
    m.apply_translation(center)
    m.visual = trimesh.visual.TextureVisuals(material=mat)
    return m


def cyl_mesh(radius, height, center, mat, sections=32):
    m = trimesh.creation.cylinder(radius=radius, height=height, sections=sections)
    m.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2, [1, 0, 0]))
    m.apply_translation(center)
    m.visual = trimesh.visual.TextureVisuals(material=mat)
    return m


def load_glb(name: str) -> trimesh.Scene:
    p = PARTS_DIR / name / f"{name}.glb"
    return trimesh.load(p, force="scene")


def add_part(asm: trimesh.Scene, name: str, pos, rot_xyz=(0, 0, 0), scale=1.0, prefix=None):
    sc = load_glb(name)
    T = np.eye(4)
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
    T[:3, 3] = pos
    tag = prefix or name
    for gname, geom in sc.geometry.items():
        g = geom.copy()
        node_tf = np.eye(4)
        for n in sc.graph.nodes_geometry:
            tf, geom_id = sc.graph[n]
            if geom_id == gname:
                node_tf = tf
                break
        g.apply_transform(T @ node_tf)
        asm.add_geometry(g, node_name=f"{tag}__{gname}")


def build():
    asm = trimesh.Scene()

    Y_PLATE = 0.025
    MAG_X, MAG_Z = -0.18, -0.02
    PICK_X = MAG_X + 0.085  # -0.095
    CYL_X = MAG_X - 0.225   # -0.405
    CYL_Y = Y_PLATE + 0.028 # 0.053
    ROT_X = PICK_X + 0.115  # +0.020
    TRANS_X = ROT_X + 0.115 # +0.135
    ARM_Y = Y_PLATE + 0.036 + 0.056  # 0.117

    alu_dark = make_mat("riser_dark", [62, 68, 76, 255], metallic=0.75, roughness=0.4)
    alu_light = make_mat("alu_light", [200, 206, 214, 255], metallic=0.85, roughness=0.32)
    alu_blue = make_mat("festo_blue", [18, 108, 184, 255], metallic=0.25, roughness=0.38)
    din_mat = make_mat("din_rail", [175, 182, 190, 255], metallic=0.85, roughness=0.3)

    # 1. Machine Table & MPS Slotted Profile Plate
    add_part(asm, "profile_table_40", [0.0, 0.0, 0.0], prefix="table")
    add_part(asm, "mps_profile_plate_700x350", [-0.14, 0.0, -0.02], prefix="mps_plate")

    # 2. Stacking Magazine (-WG1) + prototype workpiece puck (cloned in Three.js)
    add_part(asm, "stacking_magazine_D40", [MAG_X, Y_PLATE, MAG_Z], prefix="mag")
    add_part(asm, "workpiece_puck_D40x25", [0.0, 0.0, 0.0], prefix="puck_proto")

    # 3. Pusher Cylinder 1A (-MM1) + Feet + Reed Sensors PS1/PS2 + Flow Control Elbows
    add_part(asm, "cylinder_iso15552_32_S50", [CYL_X, CYL_Y, MAG_Z], prefix="cyl_1a")
    add_part(asm, "cylinder_foot_iso15552_32", [CYL_X + 0.005, Y_PLATE, MAG_Z], prefix="foot_1a_r")
    add_part(asm, "cylinder_foot_iso15552_32", [CYL_X + 0.130, Y_PLATE, MAG_Z], prefix="foot_1a_f")
    add_part(asm, "reed_sensor_slot_v2_T-PNP-M8", [CYL_X + 0.025, CYL_Y + 0.020, MAG_Z + 0.015], prefix="ps1")
    add_part(asm, "reed_sensor_slot_v2_T-PNP-M8", [CYL_X + 0.105, CYL_Y + 0.020, MAG_Z + 0.015], prefix="ps2")
    add_part(asm, "flow_control_elbow_v2_G1-8-6", [CYL_X + 0.015, CYL_Y + 0.022, MAG_Z], prefix="fc_1a_r")
    add_part(asm, "flow_control_elbow_v2_G1-8-6", [CYL_X + 0.125, CYL_Y + 0.022, MAG_Z], prefix="fc_1a_f")

    # 4. Semi-rotary Actuator 2A (-MM2) centered at ROT_X + Swivel Arm + Vacuum Cup 3V4 + Low-profile Transfer Nest
    riser = box_mesh([0.125, 0.036, 0.115], [ROT_X, Y_PLATE + 0.018, MAG_Z], alu_dark)
    asm.add_geometry(riser, node_name="rot_riser__body")

    add_part(asm, "kit_rotary_actuator_vane_small", [ROT_X, Y_PLATE + 0.036, MAG_Z], prefix="rot_2a")
    add_part(asm, "swivel_arm_180", [ROT_X, ARM_Y, MAG_Z], prefix="swivel_arm")
    add_part(asm, "kit_vacuum_cup_small", [PICK_X, ARM_Y - 0.068, MAG_Z], prefix="vac_cup_3v4")

    # Low-profile machined handover nest at TRANS_X (puck sits at Y_PLATE + 0.006 = 0.031, matching eject tray)
    asm.add_geometry(box_mesh([0.070, 0.006, 0.070], [TRANS_X, Y_PLATE + 0.003, MAG_Z], alu_dark), node_name="transfer_pedestal__base")
    asm.add_geometry(box_mesh([0.006, 0.012, 0.056], [TRANS_X + 0.027, Y_PLATE + 0.012, MAG_Z], alu_blue), node_name="transfer_pedestal__stop_x")
    asm.add_geometry(box_mesh([0.056, 0.010, 0.006], [TRANS_X, Y_PLATE + 0.011, MAG_Z - 0.027], alu_light), node_name="transfer_pedestal__guide_r")
    asm.add_geometry(box_mesh([0.056, 0.010, 0.006], [TRANS_X, Y_PLATE + 0.011, MAG_Z + 0.027], alu_light), node_name="transfer_pedestal__guide_f")

    # End-position microswitches LS1 & LS2 seated 100% on top of rot_riser + Optical sensor (-BG5)
    add_part(asm, "kit_photoelectric_sensor_limit_switch_small", [ROT_X + 0.048, Y_PLATE + 0.036, MAG_Z + 0.005], prefix="ls1")
    add_part(asm, "kit_photoelectric_sensor_limit_switch_small", [ROT_X - 0.048, Y_PLATE + 0.036, MAG_Z + 0.005], prefix="ls2")
    add_part(asm, "kit_photoelectric_sensor_limit_switch_default", [MAG_X + 0.035, Y_PLATE, MAG_Z + 0.065], rot_xyz=(0, 180, 0), prefix="opt_part")

    # 5. Vacuum Ejector 3V2 + Silencer 3V3 + Pressure Switch 3A (all completely inside mps_plate Z >= -0.198)
    EJECT_X, EJECT_Z = 0.02, -0.128
    add_part(asm, "kit_vacuum_generator_ejector_small", [EJECT_X, Y_PLATE, EJECT_Z], scale=0.60, prefix="vac_ejector_3v2")
    add_part(asm, "silencer_v2_G1-8", [EJECT_X + 0.098, Y_PLATE + 0.020, EJECT_Z], rot_xyz=(0, 0, -90), prefix="vac_silencer_3v3")
    add_part(asm, "kit_pressure_transducer_switch_small", [EJECT_X - 0.105, Y_PLATE, EJECT_Z + 0.005], prefix="vac_switch_3a")

    # 6. FRL (0Z1) + ISO 15407-1 Valve Manifold (-QM0) with 1V1, 2V1, 3V1 + Blank Plate
    FRL_X, FRL_Z = -0.40, 0.115
    add_part(asm, "frl_unit_v2_G1-4", [FRL_X, Y_PLATE + 0.079, FRL_Z], prefix="frl_0z1")
    MAN_X, MAN_Z = -0.22, 0.115
    add_part(asm, "valve_manifold_iso15407_v2_18_S4", [MAN_X, Y_PLATE, MAN_Z], prefix="manifold_qm0")
    st_x = [MAN_X - 0.0285, MAN_X - 0.0095, MAN_X + 0.0095, MAN_X + 0.0285]
    add_part(asm, "valve_52_iso15407_v2_18-D", [st_x[0], Y_PLATE + 0.044, MAN_Z], prefix="valve_1v1")
    add_part(asm, "valve_52_iso15407_v2_18-D", [st_x[1], Y_PLATE + 0.044, MAN_Z], prefix="valve_2v1")
    add_part(asm, "valve_52_iso15407_v2_18-S", [st_x[2], Y_PLATE + 0.044, MAN_Z], prefix="valve_3v1")
    add_part(asm, "valve_blank_plate_v2_18", [st_x[3], Y_PLATE + 0.044, MAN_Z], prefix="blank_4")
    add_part(asm, "silencer_v2_G1-4", [MAN_X + 0.082, Y_PLATE + 0.020, MAN_Z - 0.012], rot_xyz=(0, 0, -90), prefix="man_sil_3")
    add_part(asm, "silencer_v2_G1-4", [MAN_X + 0.082, Y_PLATE + 0.020, MAN_Z + 0.012], rot_xyz=(0, 0, -90), prefix="man_sil_5")

    # 7. PLC Rack (-KF1), grounded DIN rail (Z=0.111) + PSU, MCB, Terminal Strip (Z=0.115), Buttons, E-Stop, Stack Light
    PLC_X, PLC_Z = 0.41, -0.05
    add_part(asm, "kit_plc_rack_default", [PLC_X, 0.0, PLC_Z], prefix="plc_kf1")
    asm.add_geometry(box_mesh([0.26, 0.035, 0.008], [0.39, 0.0455, 0.111], din_mat), node_name="din_rail_ctrl__rail")
    asm.add_geometry(box_mesh([0.016, 0.045, 0.020], [0.27, 0.0225, 0.111], alu_dark), node_name="din_rail_ctrl__foot_l")
    asm.add_geometry(box_mesh([0.016, 0.045, 0.020], [0.51, 0.0225, 0.111], alu_dark), node_name="din_rail_ctrl__foot_r")
    add_part(asm, "psu_24v_2.5A", [0.32, 0.048, 0.115], prefix="psu_tb1")
    add_part(asm, "mcb_C6", [0.28, 0.046, 0.115], prefix="mcb_fc1")
    add_part(asm, "terminal_strip_2x12", [0.43, 0.024, 0.115], prefix="xd1")
    add_part(asm, "button_station_2", [0.34, 0.0, 0.25], prefix="buttons_sf2")
    add_part(asm, "estop_station_1", [0.47, 0.0, 0.25], prefix="estop_sf1")
    add_part(asm, "stack_light_3", [0.51, 0.0, -0.24], prefix="stack_pf1")

    out_glb = ASSETS_DIR / "station.glb"
    out_glb.write_bytes(asm.export(file_type="glb"))
    print(f"[build] Wrote {out_glb} ({out_glb.stat().st_size / 1e6:.2f} MB)")

    ports = {
        "layout": {
            "Y_PLATE": Y_PLATE,
            "MAG_X": MAG_X,
            "PICK_X": PICK_X,
            "CYL_X": CYL_X,
            "CYL_Y": CYL_Y,
            "ROT_X": ROT_X,
            "TRANS_X": TRANS_X,
            "MAG_Z": MAG_Z,
            "ARM_Y": ARM_Y,
            "EJECT_X": EJECT_X,
            "EJECT_Z": EJECT_Z,
            "FRL_X": FRL_X,
            "FRL_Z": FRL_Z,
            "MAN_X": MAN_X,
            "MAN_Z": MAN_Z,
            "PLC_X": PLC_X,
            "PLC_Z": PLC_Z,
            "ARM_R": 0.115,
            "PUCK_H": 0.025,
            "PUCK_R": 0.020,
            "ST_X": st_x,
        },
        "tubes": {
            "T00": [
                [FRL_X + 0.042, Y_PLATE + 0.078, FRL_Z],
                [FRL_X + 0.068, Y_PLATE + 0.024, FRL_Z],
                [MAN_X - 0.062, Y_PLATE + 0.024, MAN_Z],
            ],
            "T01": [
                [st_x[0] - 0.004, Y_PLATE + 0.024, MAN_Z - 0.028],
                [st_x[0] - 0.075, Y_PLATE + 0.008, 0.040],
                [CYL_X + 0.018, CYL_Y + 0.042, MAG_Z],
            ],
            "T02": [
                [st_x[0] + 0.004, Y_PLATE + 0.024, MAN_Z - 0.028],
                [st_x[0] - 0.025, Y_PLATE + 0.008, 0.045],
                [CYL_X + 0.128, CYL_Y + 0.042, MAG_Z],
            ],
            "T03": [
                [st_x[1] - 0.004, Y_PLATE + 0.024, MAN_Z - 0.028],
                [-0.085, Y_PLATE + 0.008, 0.055],
                [ROT_X - 0.016, Y_PLATE + 0.056, MAG_Z + 0.030],
            ],
            "T04": [
                [st_x[1] + 0.004, Y_PLATE + 0.024, MAN_Z - 0.028],
                [-0.035, Y_PLATE + 0.008, 0.055],
                [ROT_X + 0.016, Y_PLATE + 0.056, MAG_Z + 0.030],
            ],
            "T05": [
                [st_x[2], Y_PLATE + 0.024, MAN_Z - 0.028],
                [-0.100, Y_PLATE + 0.008, -0.085],
                [EJECT_X - 0.035, Y_PLATE + 0.022, EJECT_Z],
            ],
            "T06_start": [EJECT_X, Y_PLATE + 0.038, EJECT_Z + 0.012],
            "T07": [
                [EJECT_X - 0.045, Y_PLATE + 0.022, EJECT_Z + 0.005],
                [EJECT_X - 0.095, Y_PLATE + 0.022, EJECT_Z + 0.005],
            ],
        },
        "cables": {
            "W_MAN": [
                [MAN_X + 0.055, Y_PLATE + 0.016, MAN_Z],
                [0.18, Y_PLATE + 0.004, 0.115],
                [0.24, 0.004, 0.08],
                [PLC_X - 0.13, 0.024, PLC_Z + 0.04],
            ],
            "W_BTN": [
                [0.34, 0.012, 0.19],
                [0.34, 0.004, 0.13],
                [PLC_X, 0.012, PLC_Z + 0.06],
            ],
            "W_ESTOP": [
                [0.47, 0.012, 0.214],
                [0.47, 0.004, 0.14],
                [PLC_X + 0.06, 0.012, PLC_Z + 0.06],
            ],
            "W_STACK": [
                [0.51, 0.012, -0.200],
                [0.51, 0.004, -0.14],
                [PLC_X + 0.08, 0.012, PLC_Z - 0.06],
            ],
            "W_SENS": [
                [CYL_X + 0.065, CYL_Y + 0.018, MAG_Z + 0.015],
                [-0.08, Y_PLATE + 0.004, -0.09],
                [0.18, Y_PLATE + 0.004, -0.09],
                [0.24, 0.004, -0.08],
                [PLC_X - 0.13, 0.024, PLC_Z - 0.04],
            ],
        },
    }
    out_ports = ASSETS_DIR / "ports.json"
    out_ports.write_text(json.dumps(ports, indent=2))
    print(f"[build] Wrote {out_ports}")


if __name__ == "__main__":
    build()
