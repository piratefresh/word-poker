"""Make the portable portrait + landscape GLB. Run from pirate-ship.blend after bake.py."""
import sys
from pathlib import Path
import json
import math
from math import tau, sin, cos

import bpy
import numpy as np
from mathutils import Matrix

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from build import Table, one, find, HERE, WORK
from bake import bake_parts
from glb import Model

def pixels(img):
    w,h=img.size
    a=np.empty((h,w,4),np.float32)
    img.pixels.foreach_get(a.ravel())
    return np.rint(np.clip(a[::-1,:,:3]*255,0,255)).astype(np.uint8)

def atlas_materials(model):
    # glTF has a top-left UV origin. Rotate the wide surface once in the atlas, keeping its grain.
    albedo=np.zeros((2048,2048,3),np.uint8)
    for x,name in ((12,"portrait"),(1172,"landscape")):
        img=pixels(bpy.data.images.load(str(WORK/(name+"-wood.png"))))
        if name=="landscape":
            # Extend the rail's cool shadow across the lit paper edge, fading before the route.
            fade=np.clip((133-np.arange(133))/53,0,1)
            shadow=(fade*fade*(3-2*fade))[:,None,None]
            img[:133]=np.rint(img[:133]*(1-shadow*np.array([.40,.36,.21])))
            img=np.rot90(img,-1)
        h,w,_=img.shape
        albedo[:h+24,x-12:x+w+12]=np.pad(img,((12,12),(12,12),(0,0)),mode="edge")
    deck=model.material("Timbers and ink",albedo)
    albedo[:1432]=pixels(bpy.data.images.load(str(WORK/"props.png")))
    wave=pixels(bpy.data.images["Dusk on the water"])
    albedo[1432:]=np.pad(wave,((24,8),(8,8),(0,0)),mode="edge")
    props=model.material("Brass and tide",albedo)
    enamel=model.material("Baked colour")
    halo=model.material("Firelight",alpha=True)
    return deck, props, enamel, halo

def transform(buf,m):
    a=buf.copy()
    a[:,:3]=a[:,:3]@np.array(m.to_3x3()).T+np.array(m.translation)
    return a

def deck_mesh(t):
    s=t.scene
    data=[]
    info=json.loads((WORK/(t.layout+"-uv.json")).read_text())
    def atlas(p):
        x,y,z=p
        u=(.5+x/info["span"])*info["width"]
        v=(info["top"]-y)/info["span"]*info["width"]
        return ((1172+864-v)/2048,(12+u)/2048) if t.wide else ((12+u)/2048,(12+v)/2048)
    # Keep the actual planks and paper. The grain, print, and contact shadows are in the planar bake.
    dg=bpy.context.evaluated_depsgraph_get()
    for name in ["Deck plank","Gaps","Torn map","Dyed chart","Vermilion cross","Compass dial","Needle","Centre"]:
        for o in find(s,name):
            ob=o.evaluated_get(dg)
            mat=ob.matrix_world
            mesh=ob.to_mesh()
            xyz=[mat@v.co for v in mesh.vertices]
            half=info["span"]*.499
            lower=info["top"]-info["height"]*info["span"]/info["width"]+.008
            if max(p.x for p in xyz)<-half or min(p.x for p in xyz)>half:
                ob.to_mesh_clear()
                continue
            for p in xyz:
                p.x=max(-half,min(half,p.x))
                p.y=max(lower,p.y)
            for tri in mesh.loop_triangles:
                for i in tri.vertices:
                    p=xyz[i]
                    data.append((*p,*atlas(p)))
            ob.to_mesh_clear()
    return np.array(data)

def rail(t):
    s=t.scene
    data=[]
    dg=bpy.context.evaluated_depsgraph_get()
    for name,rgb in [("Low handrail",[54,29,46]),("Copper edge",[109,49,52]),("Dark gunwale",[36,16,34])]:
        ob=one(s,name).evaluated_get(dg)
        mesh=ob.to_mesh()
        for tri in mesh.loop_triangles:
            for j,i in zip(tri.loops,tri.vertices):
                p=ob.matrix_world@mesh.vertices[i].co
                n=mesh.corner_normals[j].vector
                shade=.54+.44*max(0,n.z)+.18*max(0,-n.y)
                k=.075*max(0,1-abs(n.z-.72)*3.5)
                tint=np.array(rgb)/255*shade+k*np.array([1,.55,.45])
                data.append((*p,*np.power(tint,2.2)))
        ob.to_mesh_clear()
    return np.array(data)

def molded(model,name,ob,material,is_water=False):
    mesh=ob.data
    blocks=mesh.shape_keys.key_blocks
    base=[tuple(v.co) for v in blocks[0].data]
    targets={key.name:[tuple(v.co) for v in key.data] for key in list(blocks)[1:]}
    topology=[tuple(tri.vertices) for tri in mesh.loop_triangles]
    if is_water:
        tex=mesh.uv_layers.active.data
        uvs=np.empty((len(base),2))
        shade=np.empty((len(base),3))
        for loop in mesh.loops:
            u,v=tex[loop.index].uv
            uvs[loop.vertex_index]=((8+2032*u)/2048,(1456+584*(1-v))/2048)
            shade[loop.vertex_index]=np.array([.63,.68,.81])*(.99-.24*abs(2*u-1)**2)
            if name.startswith("Wide"):
                # Keep reflected gold in the distance, away from the seat names.
                fade=min(1,max(0,(v-.515)/.19))
                shade[loop.vertex_index]*=.5+.5*fade*fade*(3-2*fade)
        return model.mesh(name,material,base,topology,uv=uvs,rgb=shade,shapes=targets)
    colors=[tuple(v.color) for v in mesh.color_attributes["Pigment"].data]
    return model.mesh(name,material,base,topology,rgb=colors,shapes=targets)

def glow(model,material):
    # A transparent, vertex-lit halo. No post pass, shadow maps or real-time lights.
    vertices,faces,colors=[],[],[]
    for j,(radius,alpha,col) in enumerate([(.003,.08,(1,.97,.51)),(.37,.19,(1,.79,.17)),(.68,.28,(1,.43,.027)),
                                           (.83,.205,(1,.36,.01)),(1.09,.095,(1,.192,.01)),(1.6,0,(1,.15,.01))]):
        for i in range(28):
            a=i*tau/28
            vertices.append((cos(a)*radius,sin(a)*radius*.84,sin(a)*radius*.37))
            colors.append((*col,alpha))
            if j:
                a,b=j*28+i,j*28+(i+1)%28
                faces.extend(((a-28,a,b),(a-28,b,b-28)))
    return model.mesh("Halo",material,vertices,faces,rgb=colors)

def contact(model,t,name,material):
    """Soft baked contact under the curl, following each arm with one shared draw."""
    base,expanded,faces,colors=[],[],[],[]
    marks=[(194,115,31,16,-.76),(669,94,35,15,.61)] if t.wide else [
        (27,214,34,15,-.55),(369,206,28,15,.65)]
    for x,y,w,h,angle in marks:
        centre=t.point(x,y,.31)
        length=t.point(x+w*cos(angle),y-w*sin(angle),.31)-centre
        width=t.point(x-h*sin(angle),y-h*cos(angle),.31)-centre
        for j,(r,a) in enumerate([(.002,.58),(.39,.49),(.72,.21),(1,0)]):
            for i in range(18):
                phi=i*tau/18
                k=len(base)
                base.append(tuple(centre))
                expanded.append(tuple(centre+r*(cos(phi)*length+sin(phi)*width)))
                colors.append((.003,.001,.016,a))
                if j:
                    nxt=k+1 if i<17 else k-17
                    faces.extend([(k-18,k,nxt),(k-18,nxt,nxt-18)])
    n=len(base)//2
    poses={"Left":expanded[:n]+base[n:],"Right":base[:n]+expanded[n:]}
    return model.mesh(name,material,base,faces,rgb=colors,shapes=poses)

def glints(model,s,material):
    stars=find(s,"Glint")
    base,faces,colors=[],[],[]
    offsets=[]
    for ob in stars:
        me=ob.data
        start=len(base)
        base.extend([tuple(ob.location)]*len(me.vertices))
        faces.extend([tuple(i+start for i in tri.vertices) for tri in me.loop_triangles])
        colors.extend([(1,.89,.48)]*len(me.vertices))
        offsets.append([ob.rotation_euler.to_matrix()@v.co for v in me.vertices])
    shapes={}
    for k,group in enumerate(offsets):
        a=np.array(base)
        start=sum(map(len,offsets[:k]))
        a[start:start+len(group)]+=np.array(group)
        shapes["Spark"+str(k)]=a
    return model.mesh("Sparkle",material,base,faces,rgb=colors,shapes=shapes)

def reusable(model,s,props,halo,enamel,cast):
    for name in ["Coffer","Hinge","Treasure","Flight0","Flight1","Flight2"]:
        model.batch(name,props,[cast[name]])
    glow(model,halo)
    glints(model,s,enamel)

def clip(model,name,s,frame_list,rows):
    clip=model.add("animations",dict(name=name,channels=[],samplers=[]))
    keys=[(f-frame_list[0])/s.render.fps for f in frame_list]
    values={}
    for f in frame_list:
        s.frame_set(f)
        for node,ob,mode in rows:
            pose={}
            if mode in ("body","sea"):
                p,q,k=ob.matrix_basis.decompose()
                pose.update(translation=list(p),rotation=[q.x,q.y,q.z,q.w],scale=list(k))
            if mode in ("arm","sea"):
                pose["weights"]=[key.value for key in list(ob.data.shape_keys.key_blocks)[1:]]
            if mode=="star":
                pose["weights"]=[v.scale.x for v in ob]
            if mode=="contact":
                pose["weights"]=[]
                for arm in ob:
                    keys_arm=arm.data.shape_keys.key_blocks
                    pose["weights"].append(.53*keys_arm["Grip"].value+keys_arm["Curl"].value)
            if mode=="halo":
                pose["scale"]=[max(.001,(ob.data.energy/35)**.5)]*3
            for attr,v in pose.items():
                values.setdefault((node,attr),[]).append(v)
    for (node,attr),v in values.items():
        model.doc["nodes"][node][attr]=v[0]
        model.track(clip,node,attr,keys,v)

def scene(model,t,mats,cast):
    deck,props,enamel,halo=mats
    s=t.scene
    s.frame_set(1)
    prefix="Wide" if t.wide else "Tall"
    root=model.node(prefix,rotation=[-2**-.5,0,0,2**-.5])
    model.add("scenes",dict(name=t.layout.title(),nodes=[root]))
    def component(key,mesh,transform=None,parent=root,**kw):
        return model.node(prefix+key,parent,transform,mesh=mesh,**kw)
    cam=s.camera
    perspective=dict(aspectRatio=t.w/t.h,yfov=2*math.atan(.5*cam.data.sensor_height/cam.data.lens),znear=1,zfar=80)
    camera=model.add("cameras",dict(name=prefix+"Camera",type="perspective",perspective=perspective))
    model.node(prefix+"Camera",root,cam.matrix_world,camera=camera)
    parts=bake_parts(s)
    component("Deck",model.batch(prefix+"Deck",deck,[deck_mesh(t)]))
    component("Rail",model.batch(prefix+"Rail",enamel,[rail(t)],uv=False))
    posts=[transform(cast["Mooring"],o.matrix_world) for o in find(s,"End post")]
    component("Posts",model.batch(prefix+"Posts",props,posts))
    lookout=[transform(cast[k],parts[k][0].matrix_world) for k in ("Spyglass","Lantern","Ball0","Ball1","Ball2")]
    component("Lookout",model.batch(prefix+"Lookout",props,lookout))
    extra=[transform(cast["Flight0"],o.matrix_world) for o in find(s,"Doubloon") if not o.parent]
    if extra: component("Change",model.batch(prefix+"Change",props,extra))
    coffer=component("Coffer",model.assets["Coffer"],parts["Coffer"][0].matrix_world)
    treasure=component("Treasure",model.assets["Treasure"],parent=coffer)
    hinge=component("Hinge",model.assets["Hinge"],parent=coffer)
    win=[(treasure,parts["Treasure"][0],"body"),(hinge,parts["Hinge"][0],"body")]
    for k in ["Flight0","Flight1","Flight2"]:
        win.append((component(k,model.assets[k],parent=treasure),parts[k][0],"body"))
    win.append((component("Sparkle",model.assets["Sparkle"],parent=coffer),find(s,"Glint"),"star"))
    win.append((component("Glow",model.assets["Halo"],parent=coffer,translation=[0,-.37,2.3]),one(s,"Gold light"),"halo"))
    lamp=parts["Lantern"][0]
    component("LanternLight",model.assets["Halo"],lamp.matrix_world@Matrix.Translation((0,-.29,1.28))@Matrix.Scale(.54,4))
    arms=[]
    for k in ("Port","Starboard"):
        ob=one(s,k+" arm")
        arms.append(ob)
        win.append((component(k,molded(model,prefix+k,ob,enamel)),ob,"arm"))
    win.append((component("Contact",contact(model,t,prefix+"Contact",halo)),arms,"contact"))
    sea=one(s,"Evening tide")
    tide=component("Sea",molded(model,prefix+"Sea",sea,props,True))
    clip(model,prefix+"Tide",s,list(range(1,290,3)),[(tide,sea,"sea")])
    clip(model,prefix+"Win",s,list(range(6,41)),win)

def main():
    assert Path(bpy.data.filepath)==HERE/"pirate-ship.blend"
    model=Model()
    mats=atlas_materials(model)
    with np.load(WORK/"castings.npz") as baked:
        cast={key:baked[key] for key in baked.files}
    for buf in cast.values():
        buf[:,4]=(1-buf[:,4])*1432/2048
    for s in sorted(bpy.data.scenes,key=lambda sc:sc.render.resolution_x):
        bpy.context.window.scene=s
        t=Table(s)
        if not t.wide: reusable(model,s,mats[1],mats[3],mats[2],cast)
        scene(model,t,mats,cast)
    model.save(HERE/"pirate-ship.glb")

if __name__=="__main__":
    main()
