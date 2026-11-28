"""Blender 4.x: blender -b -t 2 --python scripts/import-nsx.py -- SOURCE_DIR OUTPUT.glb"""
from pathlib import Path
from mathutils import Vector
import bpy
import re
import shlex
import sys

source, destination = map(Path, sys.argv[sys.argv.index("--") + 1:])
stem = "sc-murasama-nsx"
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
materials = {}

def material(key, texture=None, roughness=.65, glass=False):
    mat = bpy.data.materials.new(key)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Base Color"].default_value = (.58, .66, .70, 1) if glass else (.22, .22, .22, 1)
    if glass:
        bsdf.inputs["Alpha"].default_value = .085
    elif texture:
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(str(source / texture), check_existing=True)
        if texture.endswith("-int.png"):
            dial_mask = prepare_instruments(tex.image)
            light = mat.node_tree.nodes.new("ShaderNodeTexImage")
            light.image = dial_mask
            mat.node_tree.links.new(light.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = .25
        tex.interpolation = "Linear"
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    materials[key] = mat
    return mat

def prepare_instruments(image):
    # The right-hand conversion mirrors UV islands. Restore readable dial markings.
    width, height = image.size
    original = list(image.pixels)
    pixels = original.copy()
    lights = [0.0, 0.0, 0.0, 1.0] * (width * height)
    dials = [(95, 54, 33, 24), (160, 54, 31, 24), (47, 45, 18, 10),
             (210, 46, 17, 0), (31, 76, 17, 0), (226, 76, 17, 0)]
    for center_x, center_y, radius, needle_radius in dials:
        for y in range(center_y - radius, center_y + radius + 1):
            for x in range(center_x - radius, center_x + radius + 1):
                radial_distance = (x - center_x)**2 + (y - center_y)**2
                if radial_distance > radius**2:
                    continue
                row = (height - 1 - y) * width
                index = (row + x) * 4
                flipped = (row + 2 * center_x - x) * 4
                red, green, blue = original[flipped:flipped + 3]
                # Clean up the baked red pointer while keeping ticks near the dial edge.
                if radial_distance < needle_radius**2 and red > max(green, blue) + .028:
                    red = green = blue = min(green, blue)
                pixels[index:index + 3] = red, green, blue
                lights[index:index + 3] = [max(0, value - .07) for value in (red, green, blue)]
    image.pixels[:] = pixels
    image.pack()
    mask = bpy.data.images.new("Dial illumination", width=width, height=height)
    mask.pixels[:] = lights
    mask.pack()
    return mask

body = material("Body and exterior atlas", f"{stem}.png", .35)
trim = material("Interior and instrument atlas", f"{stem}-int.png", .79)
metal = material("Exhaust and bright metal", f"{stem}.png", .34)
metal.node_tree.nodes.get("Principled BSDF").inputs["Metallic"].default_value = .62
glass = material("Clear window glass", roughness=.22, glass=True)

def axis(values):
    forward, up, lateral = values[:3]
    return (-lateral, forward, up)

def linear_uv(values):
    return float(values[1]), float(values[2])

def import_object(name, block):
    if name.startswith(("HEADS", "DRIVERS")):
        return
    lines = block.splitlines()
    vert_start = next(i for i, line in enumerate(lines) if line.startswith("numvert"))
    count = int(lines[vert_start].split()[1])
    vertices = [tuple(map(float, line.split())) for line in lines[vert_start+1:vert_start+1+count]]
    faces, uv, smooth = [], [], []
    i = vert_start + count + 1
    while i < len(lines):
        if not lines[i].startswith("SURF "):
            i += 1
            continue
        flags = int(lines[i].split()[1], 16)
        length = int(lines[i+2].split()[1])
        refs = [line.split() for line in lines[i+3:i+3+length]]
        i += length + 3
        if flags & 0x0f != 4:
            raise ValueError(f"Expected an AC3Db triangle strip, got {flags}")
        for offset in range(length - 2):
            # Strip winding alternates. The AC-to-Blender transform reflects the lateral axis.
            a, b, c = refs[offset:offset+3]
            tri = (b, c, a) if offset % 2 else (a, c, b)
            ids = tuple(int(p[0]) for p in tri)
            if len(set(ids)) != 3:
                continue
            faces.append(ids)
            uv.append(tuple(linear_uv(p) for p in tri))
            smooth.append(bool(flags & 0x10))

    coordinates = [axis(v) for v in vertices]
    normals = [Vector(axis(v[3:6])).normalized() for v in vertices]
    filename = next((shlex.split(line)[1] for line in lines if line.startswith("texture ")), "")
    mat = glass if name.startswith("WIS") else trim if filename.endswith("-int.png") else metal if name.startswith("EXHAUST") else body
    if name.startswith("MIRROR"):
        # The reflector polygons use a separate highlight island in the exterior atlas.
        housing, left, right = [], [], []
        for index, (face, face_uv) in enumerate(zip(faces, uv)):
            reflector = all(.175 < u < .281 and .87 < v < .93 for u, v in face_uv)
            part = (left if coordinates[face[0]][0] < 0 else right) if reflector else housing
            part.append(index)
        for label, indices in [(name, housing), ("LeftMirrorGlass", left), ("RightMirrorGlass", right)]:
            if not indices:
                raise ValueError(f"No triangles selected for {label}")
            build_mesh(label, coordinates, normals, [faces[i] for i in indices],
                       [uv[i] for i in indices], [smooth[i] for i in indices], mat)
        return
    build_mesh(name, coordinates, normals, faces, uv, smooth, mat)

def build_mesh(name, coordinates, normals, faces, uv, smooth, mat):
    mesh = bpy.data.meshes.new(name)
    pivot = Vector((0, 0, 0))
    if name.startswith("STEERING"):
        pivot = Vector(tuple((min(row[i] for row in coordinates) + max(row[i] for row in coordinates)) / 2 for i in range(3)))
    mesh.from_pydata([Vector(v) - pivot for v in coordinates], [], faces)
    mesh.update()
    layer = mesh.uv_layers.new()
    for polygon, face_uv, is_smooth in zip(mesh.polygons, uv, smooth):
        polygon.use_smooth = is_smooth
        for idx, coords in zip(polygon.loop_indices, face_uv):
            layer.data[idx].uv = coords
    mesh.normals_split_custom_set_from_vertices(normals)
    obj = bpy.data.objects.new("SteeringWheel" if name.startswith("STEERING") else name, mesh)
    scene.collection.objects.link(obj)
    obj.location = pivot
    mesh.materials.append(mat)
    if name.startswith("WIPER"):
        # Park the raised wiper near the cowl for the default experience.
        for vertex in mesh.vertices:
            vertex.co.z = .69 + (vertex.co.z - .69) * .25

data = (source / f"{stem}.acc").read_text()
for match in re.finditer(r'^OBJECT poly\nname "([^"]+)"\n(.*?)(?=^OBJECT |\Z)', data, re.M | re.S):
    import_object(*match.groups())

destination.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(destination), export_format="GLB", export_yup=True)
