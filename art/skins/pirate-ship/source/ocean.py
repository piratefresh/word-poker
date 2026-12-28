"""Paint and rig the sea and the two arms. All effects are standard glTF transforms or morphs."""
from math import sin, cos, pi, tau
import bpy
import numpy as np
from mathutils import Vector

def group(scene, prefix):
    return next(c for c in scene.collection.children if c.name.startswith(prefix))

def replace_parts(scene, prefix):
    c = group(scene, prefix)
    for obj in list(c.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    return c

def mesh_object(name, collection, vertices, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata(vertices, [], faces)
    me.update()
    ob = bpy.data.objects.new(name,me)
    collection.objects.link(ob)
    return ob

def paint_material(name, image=None):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, link = m.node_tree.nodes, m.node_tree.links.new
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    glow = nodes.new("ShaderNodeEmission")
    if image:
        pigment = nodes.new("ShaderNodeTexImage")
        pigment.image = image
    else:
        pigment = nodes.new("ShaderNodeVertexColor")
        pigment.layer_name = "Pigment"
    pigment.location, glow.location, out.location = (-340,0),(0,0),(260,0)
    link(pigment.outputs["Color"],glow.inputs[0])
    link(glow.outputs[0],out.inputs[0])
    return m

def smooth(a,b,v):
    t = np.clip((v-a)/(b-a),0,1)
    return t*t*(3-2*t)

def water_paint():
    """Broad pigment washes. The smaller warm strokes share the chop's direction."""
    name = "Dusk on the water"
    if name in bpy.data.images:
        return bpy.data.images[name]
    w,h = 2032,584
    v,u = np.mgrid[0:h,0:w].astype(np.float32)
    x,y = (u/w-.5)*22, (v/h-.5)*6
    bend = y + .19*np.sin(.98*x+1.62*y) + .11*np.sin(x*1.62-.84*y+.7)
    a = np.sin(bend*5.6+.7*np.cos(x*.57))
    b = np.sin(1.6*x-bend*6.34+1.78)
    c = np.sin(.73*x+3.18*y+np.cos(1.4*x))
    swells = a*.43 + b*.24 + c*.39 + .13*np.sin(3*x+8*bend)
    bands = smooth(-.85,.65,swells)*.7 + .3*smooth(-.16,.02,swells)
    trough = np.array([6.,43.,76.])
    light = np.array([12.,107.,127.])
    rgb = trough + (light-trough) * bands[:,:,None]
    haze = .14 + .19*smooth(-.06,2.8,y)
    rgb = rgb*(1-haze[:,:,None])+np.array([31,89,119])*haze[:,:,None]
    # Long, uneven knife strokes. A few narrow, warm reflected slivers instead of a sun disc.
    glimmer = np.exp(-((x-1.46-.25*b)/1.56)**2) * smooth(-1.3,1.7,y)
    rgb += glimmer[:,:,None]*np.array([22.,22.,9.])
    rng = np.random.default_rng(1337)
    def brush(x0,y0,length,width,theta,curve,col,strength):
        i0=max(0,int((x0-length+11)/22*w)-2)
        i1=min(w,int((x0+length+11)/22*w)+2)
        j0=max(0,int((y0+2.54)/6*h))
        j1=min(h,int((y0+3.46)/6*h))
        if i1<=i0 or j1<=j0: return
        r=np.s_[j0:j1,i0:i1]
        dx=(x[r]-x0)/length
        dy=y[r]-y0-theta*dx-curve*(1-dx*dx)-.008*np.sin(dx*6.+x0)
        thick=width*np.maximum(0,1-dx**2)**.69
        coverage=smooth(-.006,.006,thick-np.abs(dy))*smooth(1,.93,abs(dx))*strength
        rgb[r]+=(np.array(col)-rgb[r])*coverage[:,:,None]
    for _ in range(220):
        x0,y0=rng.uniform(-11,11),rng.uniform(-3,3)
        r=rng.uniform(.13,1.22)
        brush(x0,y0,r,rng.uniform(.006,.043),rng.uniform(-.07,.07),rng.uniform(-.062,.119),
              (88,166,160) if rng.random()<.58 else (4,34,72),rng.uniform(.19,.53))
    for _ in range(28):
        x0,y0=rng.normal(1.48,.79),rng.uniform(-.33,2.39)
        brush(x0,y0,rng.uniform(.052,.61),rng.uniform(.012,.031),rng.uniform(-.044,.044),
              rng.uniform(-.02,.03),(255,169,85),rng.uniform(.39,.84))
    # Keep the seats quiet with a continuous falloff toward the taffrail.
    rgb *= (.81+.36*smooth(-1.78,.67,y))[:,:,None]
    rgb *= (.95-.21*smooth(5,11,abs(x)))[:,:,None]
    pixels = np.ones((h,w,4),np.float32)
    pixels[:,:,:3] = np.clip(rgb/255,0,1)
    image = bpy.data.images.new(name,w,h,alpha=False)
    image.colorspace_settings.name = "sRGB"
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.pack()
    return image

def morph(ob,name,vertices):
    key = ob.shape_key_add(name=name, from_mix=False)
    key.data.foreach_set("co",np.array(vertices,dtype=np.float32).ravel())
    return key

def make_ocean(t):
    s = t.scene
    c = replace_parts(s,"01")
    nx,ny = 40,14
    w,h = (24.8,6.2) if t.wide else (13.6,7.55)
    center = t.point(t.w/2, 30 if t.wide else 82, -1.82)
    base, sin_shape, cos_shape, uv, faces = [],[],[],[],[]
    for j in range(ny+1):
        for i in range(nx+1):
            x,y = (i/nx-.5)*w, (j/ny-.5)*h
            f = .76*x + 2.29*y + .46*sin(.83*x-.95*y)
            g = -1.11*x + 3.07*y
            a = Vector((.037*cos(f),.082*cos(f),.146*sin(f)+.042*cos(g)))
            b = Vector((-.037*sin(f),-.082*sin(f),.146*cos(f)-.042*sin(g)))
            p = Vector((x,y,0))
            base.append(p-a-b)
            sin_shape.append(p+a-b)
            cos_shape.append(p-a+b)
            uv.append((.5+x/24.8,j/ny))
            if i and j:
                k=j*(nx+1)+i
                faces.append((k-nx-2,k-nx-1,k,k-1))
    sea = mesh_object("Evening tide",c,base,faces)
    sea.location = center
    sea.data.materials.append(paint_material("Sea · blue hour", water_paint()))
    layer=sea.data.uv_layers.new(name="UVMap")
    for loop in sea.data.loops:
        layer.data[loop.index].uv=uv[loop.vertex_index]
    sea.shape_key_add(name="Basis")
    sine = morph(sea,"Crest",sin_shape)
    cosine = morph(sea,"Return",cos_shape)
    # Twelve seconds. Two swells pass during one roll. The endpoints have matching velocities.
    for frame in range(1,290,6):
        phase = (frame-1)*tau/288
        sea.rotation_euler.y = .021*sin(phase+.8)
        sea.rotation_euler.x = .016*sin(phase+.06)
        sea.location.x = .24*sin(phase-.7)
        sea.location.y = center.y+.086*cos(phase+.1)
        sea.location.z = center.z+.129*sin(phase+.18)
        sea.keyframe_insert("location",frame=frame)
        sea.keyframe_insert("rotation_euler",frame=frame)
        sine.value = .5+.5*sin(2*phase)
        cosine.value = .5+.5*cos(2*phase)
        sine.keyframe_insert("value",frame=frame)
        cosine.keyframe_insert("value",frame=frame)

def sample(knots, u):
    """Centring the cross sections on a smooth spine keeps the cups attached as it curls."""
    t = max(0, min(.999999, u)) * (len(knots)-1)
    i = int(t)
    f = t-i
    a,b,c,d = (knots[min(len(knots)-1,max(0,j))] for j in (i-1,i,i+1,i+2))
    return b + .5*f*((c-a) + f*(2*a-5*b+4*c-d + f*(3*(b-c)+d-a)))

def arm_pose(t, knots, amount, side):
    verts, colors, faces = [], [], []
    # Arc length, rather than control point index, determines how far the tip has travelled.
    spine = [sample(knots,i/149) for i in range(150)]
    distance = np.cumsum([0]+[(q-p).length*.4 + (Vector(t.screen(q))-Vector(t.screen(p))).length*.022
                               for p,q in zip(spine,spine[1:])])
    distance /= distance[-1]
    def at(f):
        idx = np.interp(f, distance, np.arange(150)/149)
        return sample(knots,float(idx))
    def section(u):
        f = u*amount
        p = at(f)
        axis = (at(f+.003)-at(f-.003)).normalized()
        lateral = axis.cross((t.eye-p).normalized()).normalized()
        front = lateral.cross(axis).normalized()
        r = (.339 if t.wide and side==1 else .296) * (.035+.965*(1-u**2.45)**.73)
        return p,axis,lateral,front,r
    def vertex(p,rgb):
        verts.append(tuple(p))
        colors.append(tuple((max(0,min(255,value))/255)**2.2 for value in rgb)+(1.,))
    def band(last,cur,n):
        for i in range(n):
            j = (i+1)%n
            faces.append((last+i,last+j,cur+j,cur+i))
    n = 12
    for j in range(55):
        u=1-(1-j/54)**1.42
        p,axis,lateral,front,r=section(u)
        idx=len(verts)
        if j: band(idx-n,idx,n)
        for i in range(n):
            a = i*tau/n
            direction = lateral*cos(a)+front*sin(a)
            # A cool wet edge and a warm belly with two painted specular strips.
            belly = max(0,cos(a-1.94))**6
            edge = max(0,cos(a-2.68))**21
            gleam = max(0,cos(a-.82-.23*sin(u*16)))**28
            pool = min(1,max(0,(u-.15)*1.35))
            sheen = 1-.46*max(0,sin(u*18))
            rgb = (45+151*pool + 54*belly + 21*edge + 72*gleam*sheen,
                   13+20*pool + 26*belly + 46*edge + 44*gleam*sheen,
                   99+19*pool + 13*belly + 76*edge + 65*gleam*sheen)
            shade = (.54+.46*max(0,sin(a)))*(.78+min(.22,u*.69))
            vertex(p+r*direction,[ch*shade for ch in rgb])
    faces.append(tuple(range(n-1,-1,-1)))
    faces.append(tuple(range(len(verts)-n,len(verts))))
    # Concentric, cupped rims set into the skin, shrinking towards the tip.
    for j,u in enumerate([.496,.555,.618,.674,.726,.776,.822,.86,.896,.929,.955,.977]):
        p,axis,lateral,front,r = section(u)
        theta = side * (.54*sin(u*12)+.26)
        norm = front*cos(theta)+lateral*sin(theta)
        across = lateral*cos(theta)-front*sin(theta)
        c = p+norm*r*.977
        for k,(radius,depth,rgb) in enumerate([
            (.433,-.113,(137,25,72)), (.418,.059,(251,143,106)),
            (.282,.154,(255,215,153)), (.202,.01,(88,18,69))]):
            idx=len(verts)
            if k: band(idx-8,idx,8)
            for i in range(8):
                a=i*tau/8
                vertex(c + r*(norm*depth+radius*(across*cos(a)+axis*sin(a))),rgb)
        faces.append(tuple(range(idx,idx+8)))
    # Broken curls of foam around the point of entry. These sit in the same submesh and
    # share the arm's breach keys. They stop below the rail after the quick upward splash.
    x0,y0 = t.screen(knots[1])
    rise = min(1,max(0,(amount-.071)/.29))
    spread = rise*(.81+.19*sin((amount-.17)*pi))
    def ripple(dx,dy,width,lift,weight,z,tint,tail):
        for i in range(15):
            f = (i-7)/7
            x = x0+side*spread*(dx+f*width)
            y = y0+spread*(dy+lift*(1-f*f)+.49*sin(f*5)+tail*f)
            r = weight*rise*max(.003,1-f*f)**.77
            k = len(verts)
            vertex(t.point(x,y-r,z+.04),tint)
            vertex(t.point(x,y+r,z),(tint[0]*.50,tint[1]*.80,tint[2]*.93))
            if i: faces.append((k-2,k-1,k+1,k))
    ripple(.5,.1,23.5,5.12,2.4,-1.09,(17,102,130),-.3)
    ripple(-.5,-.4,17.8,4.04,1.18,-1.01,(107,200,194),-.43)
    ripple(-13.3,1.3,6.7,-2.72,1.02,-.97,(119,204,193),.44)
    ripple(12.6,3.9,10.6,-1.32,.74,-.94,(67,157,173),-1.21)
    ripple(-3.7,8.19,12.25,.8,.76,-1.28,(33,134,151),-.38)
    return verts,colors,faces

def make_visitors(t):
    c = replace_parts(t.scene,"06")
    # The dimensional paths are art-directed in camera points and a height off the deck.
    # The first joints are submerged. The high joint clears the rail before the tip falls.
    for side in (-1,1):
        if t.wide and side==-1:
            path=[(207,62,-3.8),(199,33,-1.97),(199,24,-1.13),(191,19,.51),
                  (182,28,1.07),(180,62,1.18),(181,96,1.05),(192,121,.78),
                  (207,124,.56),(210,115,.56),(203,111,.58),(199,117,.61)]
        elif t.wide:
            path=[(653,63,-3.71),(660,43,-1.99),(667,30,-1.42),(680,22,-.1),
                  (696,27,1.23),(703,47,1.54),(698,69,1.36),(680,85,.91),
                  (659,98,.59),(649,91,.56),(654,79,.61),(664,82,.67),(661,89,.7)]
        else:
            path=[(91,82,-3.78),(75,71,-1.89),(56,69,-1.23),(23,83,.17),
                  (10,111,1.15),(7,147,1.24),(10,182,1.11),(20,211,.85),
                  (40,221,.55),(52,214,.49),(45,204,.47),(37,209,.53),(42,213,.54)]
            if side==1:
                path=[(295,85,-3.78),(314,72,-1.89),(337,71,-1.12),(364,85,.22),
                      (378,110,1.11),(381,152,1.2),(380,187,.97),(369,211,.74),
                      (355,213,.51),(351,203,.49),(360,200,.55),(361,206,.58)]
        knots = [t.point(*point) for point in path]
        pts,cols,faces = arm_pose(t,knots,.071,side)
        arm = mesh_object("Port arm" if side==-1 else "Starboard arm", c,pts,faces)
        arm.data.materials.append(paint_material("Kraken · plum and apricot"))
        color = arm.data.color_attributes.new(name="Pigment",type="FLOAT_COLOR",domain="POINT")
        color.data.foreach_set("color",np.array(cols,dtype=np.float32).ravel())
        arm.shape_key_add(name="Basis")
        keys=[]
        for name,value in [("Breach",.39),("Reach",.66),("Grip",.852),("Curl",1.)]:
            pos,_,_ = arm_pose(t,knots,value,side)
            keys.append(morph(arm,name,pos))
        start=10 if side==-1 else 14
        for index,key in enumerate(keys):
            for j,frame in enumerate([0,4,9,13,18,21,26]):
                key.value = float(index==j-1) if j<5 else (1 if index==3 else 0)
                if j==5 and index in (2,3):
                    key.value = .095 if index==2 else .905
                key.keyframe_insert("value",frame=frame+start)
