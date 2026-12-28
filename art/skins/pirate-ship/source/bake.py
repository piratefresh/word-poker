"""Bake the deck from above and unwrap the reusable props into one Cycles pass."""
import json
from math import radians
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from build import HERE, WORK, Table, one, find, bake_settings

def label(ob):
    return ob.name.split(".")[0]

def overhead(t,samples):
    """Flat artwork and cast shadows share a planar UV chart, with the torn contour kept in 3D."""
    s = t.scene
    s.frame_set(1)
    wood = ("Gaps","Deck plank","Wood grain","Deck nail")
    for c in s.collection.children:
        for ob in c.objects:
            if ob.type in ("MESH","CURVE") and not c.name.startswith("03") and label(ob) not in wood:
                ob.visible_camera = False
    # Move the dynamic keys out of the bake, including the point light inside the lid.
    one(s,"Gold light").hide_render=True
    r = s.render
    w,h,span = (2024,864,19.8) if t.wide else (1136,2024,9.03)
    top = one(s,"Deck").location.y+.31
    camera = s.camera
    camera.data.type="ORTHO"
    camera.data.sensor_fit="HORIZONTAL"
    camera.data.ortho_scale=span
    r.resolution_x,r.resolution_y,r.resolution_percentage = w,h,100
    camera.location=(0,top-h/w*span/2,27)
    camera.rotation_euler=(0,0,0)
    info = {"top":top, "span":span, "width":w, "height":h}
    (WORK/(t.layout+"-uv.json")).write_text(json.dumps(info))
    bake_settings(s,samples)
    # The top of the bake is already under the dark rail. Do not double-vignette it.
    s.render.filepath=str(WORK/(t.layout+"-wood.png"))
    bpy.ops.render.render(write_still=True)

def bake_parts(s):
    """Each moving part keeps its own pivot. The planks use a separate top-down bake."""
    coffer = one(s,"Coffer")
    lid = one(s,"Barrel lid · hinge")
    pile = one(s,"Treasure")
    lamp = one(s,"Brass lantern")
    scope = one(s,"Spyglass")
    balls = sorted(find(s,"Cannonball"),key=lambda ob: ob.name)
    flight = [o for o in pile.children if o.animation_data and label(o)=="Doubloon"]
    flight.sort(key=lambda ob:ob.name)
    def under(root):
        return [root,*root.children_recursive]
    air = {v for o in flight for v in under(o)}
    special = set(under(lid)+under(pile)+find(s,"Glint"))
    return {
        "Coffer": (coffer,[o for o in under(coffer) if o not in special]),
        "Hinge": (lid,under(lid)),
        "Treasure": (pile,[o for o in under(pile) if o not in air]),
        **{"Flight"+str(i):(v,under(v)) for i,v in enumerate(flight)},
        "Lantern": (lamp,[o for o in under(lamp) if o not in balls]),
        **{"Ball"+str(i):(o,[o]) for i,o in enumerate(balls)},
        "Spyglass": (scope,under(scope)),
        "Mooring": (find(s,"End post")[0],under(find(s,"End post")[0])),
    }

def surface(s,parts):
    """Assemble one UV receiver. Retain each sculpt's generated coordinates for the grain."""
    vertices,faces,indices,normals,paint,materials,owners=[],[],[],[],[],[],[]
    dg=bpy.context.evaluated_depsgraph_get()
    for k,(name,(pivot,objects)) in enumerate(parts.items()):
        for ob in objects:
            if ob.type not in {"MESH","CURVE"}: continue
            obj=ob.evaluated_get(dg)
            mesh=obj.to_mesh()
            mat=obj.matrix_world
            normal=mat.to_3x3().inverted().transposed()
            p=np.array([tuple(v.co) for v in mesh.vertices])
            offset=len(vertices)
            vertices.extend([mat@v.co for v in mesh.vertices])
            owners.extend([k]*len(mesh.vertices))
            paint.extend(((p-p.min(0))/np.maximum(1e-5,np.ptp(p,axis=0))).tolist())
            normals.extend([(normal@cn.vector).normalized() for cn in mesh.corner_normals])
            for poly in mesh.polygons:
                faces.append(tuple(offset+i for i in poly.vertices))
                m=mesh.materials[poly.material_index]
                if m not in materials: materials.append(m)
                indices.append(materials.index(m))
            obj.to_mesh_clear()
            ob.hide_render=True
    receiver = bpy.data.meshes.new("Castings")
    receiver.from_pydata(vertices,[],faces)
    receiver.update()
    receiver.shade_smooth()
    receiver.normals_split_custom_set(normals)
    receiver.attributes.new("Part","INT","POINT").data.foreach_set("value",np.array(owners,dtype=np.int32))
    receiver.attributes.new("Local","FLOAT_VECTOR","POINT").data.foreach_set("vector",np.array(paint,dtype=np.float32).ravel())
    for m in materials:
        shader=m.copy()
        tree=shader.node_tree
        for node in list(tree.nodes):
            if node.type!="TEX_COORD": continue
            attr=tree.nodes.new("ShaderNodeAttribute")
            attr.attribute_name="Local"
            for link in list(node.outputs["Generated"].links):
                tree.links.new(attr.outputs["Vector"],link.to_socket)
        receiver.materials.append(shader)
    receiver.polygons.foreach_set("material_index",np.array(indices,dtype=np.int32))
    ob=bpy.data.objects.new("Castings",receiver)
    s.collection.objects.link(ob)
    return ob

def unwrap(obj,w,h):
    me=obj.data
    image = bpy.data.images.new("Brass and oak", w,h,alpha=False,float_buffer=True)
    for material in me.materials:
        nodes=material.node_tree.nodes
        dst = nodes.new("ShaderNodeTexImage")
        dst.image=image
        nodes.active=dst
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    me.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=radians(65),island_margin=0,area_weight=.15,correct_aspect=False,scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True,margin_method="FRACTION",margin=.0027,shape_method="CONVEX")
    bpy.ops.object.mode_set(mode="OBJECT")
    return image

def props(s,samples):
    s.frame_set(40)
    parts=bake_parts(s)
    # The cap is lit from its closed pose. The lining is turned up beside it for the open pose.
    # Each batch is put back in its local space after baking.
    lid=parts["Hinge"][0]
    lid.animation_data_clear()
    lid.rotation_euler.x=0
    lid.location.z+=2.6
    # Light the post's foot clear of the rail so it can sit slightly lower in the other camera.
    parts["Mooring"][0].location.z+=.58
    # A low-power fill inside the lid preserves the gold embossing and lining.
    light=one(s,"Gold light")
    light.data.animation_data_clear()
    light.data.energy=30
    for j in range(3):
        flight=parts["Flight"+str(j)][0]
        flight.animation_data_clear()
        flight.location=((j-1)*.6,.25,1.34)
        flight.rotation_euler=(.25,.3*j,.6)
    bpy.context.view_layer.update()
    ob=surface(s,parts)
    mesh=ob.data
    bake_settings(s,samples)
    print("UNWRAP",len(mesh.vertices),len(mesh.loop_triangles),flush=True)
    image=unwrap(ob,2048,1432)
    print("LIGHT",len(mesh.loops),len(mesh.materials),flush=True)
    # Record the merged geometry once, re-used by both views. UV and position per corner.
    owners=np.array([v.value for v in mesh.attributes["Part"].data])
    uv=mesh.uv_layers.active.data
    data={}
    for k,(name,(pivot,_)) in enumerate(parts.items()):
        inv=pivot.matrix_world.inverted() if pivot else Matrix.Identity(4)
        pos=[inv@v.co for v in mesh.vertices]
        buf=[]
        for tri in mesh.loop_triangles:
            if owners[tri.vertices[0]]!=k: continue
            for vi,li in zip(tri.vertices,tri.loops):
                buf.append((*pos[vi],*uv[li].uv))
        data[name]=np.asarray(buf,np.float32)
    np.savez(WORK/"castings.npz",**data)
    s.cycles.use_denoising=False
    s.cycles.use_adaptive_sampling=False
    s.render.bake.margin=4
    s.render.bake.use_clear=True
    s.render.bake.margin_type="EXTEND"
    bpy.ops.object.bake(type="COMBINED",pass_filter={"EMIT","DIRECT","INDIRECT","COLOR","DIFFUSE","GLOSSY"})
    s.render.image_settings.file_format="PNG"
    s.render.image_settings.color_mode="RGB"
    image.save_render(str(WORK/"props.png"), scene=s)
    print("BAKED",WORK/"props.png",flush=True)

if __name__=="__main__":
    assert Path(bpy.data.filepath)==HERE/"pirate-ship.blend"
    WORK.mkdir(parents=True,exist_ok=True)
    mode,quality=sys.argv[sys.argv.index("--")+1:]
    if mode not in ("deck","props"):
        raise ValueError("Choose deck or props")
    for scene in bpy.data.scenes:
        bpy.context.window.scene=scene
        t=Table(scene)
        if mode=="deck":
            overhead(t,int(quality))
        if mode=="props" and not t.wide:
            props(scene,int(quality))
