"""Run with Blender in background mode. Coordinates here are east, north, altitude."""
from math import cos, sin, pi, radians, tau
from pathlib import Path
from random import Random
import bpy
from mathutils import Matrix, Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
import gzip
import sys

lite = "--lite" in sys.argv
rng = Random(420)
identity = Matrix.Identity(4)
templates = {}
placements = []
ivory, gold, coral, ruby = "ffebbc", "ffb448", "f65130", "c72344"
glass, teal, ink, white = "41869a", "128375", "102438", "fff9ee"
verts, faces, colors, soft = [], [], [], []
basis = Matrix.Identity(4)


def build(name, prototype=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    if mesh.validate():
        raise ValueError(f"Invalid mesh in {name}")
    mesh.update()
    palette = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    mesh.color_attributes.active_color = palette
    for item, rgb in zip(palette.data, colors):
        item.color_srgb = (*[v / 255 for v in bytes.fromhex(rgb)], 1)
    for poly, flag in zip(mesh.polygons, soft):
        poly.use_smooth = flag
    if prototype:
        templates[name] = mesh
    else:
        link(name, mesh, identity)
    for data in (verts, faces, colors, soft):
        data.clear()


def link(name, mesh, matrix):
    obj = bpy.data.objects.new(name, mesh)
    obj.matrix_world = matrix
    bpy.context.collection.objects.link(obj)
    return obj


def stamp(name, scale=1):
    # A shared Blender mesh becomes one instanced draw in the exported scene.
    placements.append((name, basis @ Matrix.Scale(scale, 4)))


def point(x, y, z, color):
    verts.append(basis @ Vector((x, y, z)))
    colors.append(color)
    return len(verts) - 1


def face(ids, smooth=False):
    faces.append(tuple(ids))
    soft.append(smooth)


def connect(a, b, smooth=False):
    for i in range(len(a)):
        face((a[i-1], a[i], b[i], b[i-1]), smooth)


def ring(x, y, z, rx, ry, color, n, angle=0):
    return [point(x + rx*cos(tau*i/n+angle), y + ry*sin(tau*i/n+angle), z, color) for i in range(n)]


def shaft(x, y, z, r, top, h, color, n=10, smooth=True):
    a = ring(x, y, z, r, r, color, n)
    b = ring(x, y, z+h, top, top, color, n)
    connect(a, b, smooth)
    face(a[::-1])
    face(b)


def oval(x, y, z, w, d, h, color, n=10, bands=6, power=1):
    if lite:
        n, bands = max(5, n*2//3), max(4, bands*2//3)
    def curve(v):
        return (-1 if v < 0 else 1) * abs(v)**power
    bottom = point(x, y, z-h, color)
    top = point(x, y, z+h, color)
    last = []
    for j in range(1, bands):
        a = pi*(j/bands - .5)
        r = curve(cos(a))
        row = [point(x+w*r*curve(cos(i*tau/n)), y+d*r*curve(sin(i*tau/n)),
                     z+h*curve(sin(a)), color) for i in range(n)]
        if last:
            connect(last, row, True)
        else:
            for i in range(n):
                face((bottom, row[i], row[i-1]), True)
        last = row
    for i in range(n):
        face((last[i-1], last[i], top), True)


def box(x, y, z, w, d, h, color, taper=1):
    def row(k, height):
        return [point(x+a*w*k/2, y+b*d*k/2, height, color)
                for a,b in [(-1,-1), (1,-1), (1,1), (-1,1)]]
    a, b = row(1, z), row(taper, z+h)
    face(a[::-1])
    connect(a, b)
    face(b)


def rod(start, end, radius, color, n=8):
    global basis
    original = basis
    axis = Vector(end) - Vector(start)
    basis = basis @ Matrix.Translation(start) @ axis.to_track_quat("Z","Y").to_matrix().to_4x4()
    shaft(0, 0, 0, radius, radius, axis.length, color, n)
    basis = original


def globe(lon, lat):
    return Matrix.Rotation(radians(lon), 4, "Z") @ Matrix.Rotation(radians(90-lat), 4, "X")


def place(frame, x, y, height=.093, yaw=0):
    global basis
    basis = (frame @ Matrix.Rotation(x, 4, "Y") @ Matrix.Rotation(-y, 4, "X")
             @ Matrix.Translation((0,0,1+height)) @ Matrix.Rotation(yaw,4,"Z"))



def darken(color, k):
    return "".join(f"{min(255, round(b*k)):02x}" for b in bytes.fromhex(color))


def gradient(start, low, high, amount):
    for i in range(start, len(verts)):
        t = max(0, min(1, (verts[i].z-low)/(high-low)))
        colors[i] = darken(colors[i], 1-amount*(1-t))


def forest_assets():
    # Model in local space. Darker lower branches keep depth in shaded clusters.
    for name, leaf in [("Cypress","218a75"), ("Spruce","50c59f"), ("Oak","83b444"),
                       ("Canopy","398956"), ("Bloom","ff9c9a")]:
        shaft(0,0,-.15,.075,.027,.98,"75432d",6)
        if name in ["Spruce","Cypress"]:
            for j in range(3 if lite else 5):
                f = j/(3 if lite else 5)
                last = []
                for level, width in [(0,1),(.07,.87),(.39,.01)]:
                    row = []
                    n = 8 if lite else 16
                    for k in range(n):
                        a = tau*k/n+j
                        wave = .65 if k%2 else 1
                        r = (.355-.21*f)*width*wave
                        tint = darken(leaf,.78+.25*f+.17*(k%2))
                        row.append(point(r*cos(a),r*sin(a),.245+.58*f+level+.12*(1-wave),tint))
                    if last:
                        connect(last,row,True)
                    else:
                        face(row[::-1])
                    last = row
                face(last)
        else:
            oval(0,0,.72,.355,.34,.36,leaf,9,6)
            if not lite:
                for j in range(11):
                    a = j*2.4
                    r = .22 if j<7 else .14
                    oval(cos(a)*r,sin(a)*r,.52+.041*j,.153,.157,.169,
                         darken(leaf,.84+j*.02),6,4)
        gradient(0,.25,1,.4)
        build(name,True)
    for name,col in [("Limestone","d8b789"),("Reef","a6957c")]:
        shaft(0,0,-.8,1,.81,1.34,col,7,False)
        shaft(0,0,.54,.81,.58,.19,darken(col,1.14),7,False)
        gradient(0,-.54,.72,.39)
        build(name,True)


def arch(x,y,z,w,h,col):
    # Round-headed lintel, glazing and sandstone sill.
    box(x,y,z,w,.004,h,col)
    oval(x,y,z+h,w*.5,.002,w*.5,col,10,6)
    box(x,y,z-.003,w+.007,.009,.004,"e6b880")
    if not lite:
        box(x,y-.003,z,.0016,.003,h+.004,"ebba79")


def villa(tower):
    wall = "ffdfab" if tower else "fff0d5"
    box(0,0,-.017,.206,.163,.03,"be885e")
    box(0,0,.008,.202,.158,.008,ivory)
    box(0,0,.015,.164,.125,.136,wall)
    for z in [.019,.079,.14,.15]:
        box(0,0,z,.173,.136,.006,"edb879" if z<.1 else ivory)
    box(0,0,.154,.19,.153,.058,"c43a19",.29)
    box(0,0,.21,.062,.048,.006,"fd793d")
    if not lite:
        for j in range(1,7):
            k = 1-.71*j/7
            box(0,0,.154+.058*j/7,.194*k,.157*k,.003,"f47136",.98)
    for x in [-.059,-.02,.02,.059]:
        arch(x,-.064,.094,.019,.024,"ffb042" if x<0 else "794d37")
        arch(x,-.064,.029,.021,.031,"426665")
    for side in [-1,1]:
        for y in [-.038,0,.038]:
            for z in [.034,.096]:
                box(.082*side,y,z,.003,.017,.027,"ef9035" if y else "846353")
        for y in [-.064,.064]:
            box(.078*side,y,.015,.012,.011,.135,ivory)
    if tower:
        x,y=.046,-.062
        box(x,y,.011,.064,.05,.183,ivory)
        for z in [.024,.131,.192]:
            box(x,y,z,.072,.057,.007,"e6a65b")
        for offset in [-.022,.022]:
            shaft(x+offset,y-.027,.022,.004,.004,.16,white,7)
        arch(x,y-.026,.05,.022,.049,"79432c")
        arch(x,y-.026,.147,.018,.019,"f9a835")
        shaft(x,y,.193,.027,.025,.028,ivory,8)
        oval(x,y,.218,.026,.026,.025,"ffc073")
        shaft(x,y,.229,.003,.002,.044,gold,6)
        for j in range(6):
            box(x,y-.033-.007*j,-.01,.061,.009,.032-.005*j,"e8c8a2")
    else:
        box(-.047,.01,.17,.023,.03,.064,ivory)
        box(-.047,.01,.233,.027,.034,.006,"ae5e35")
    gradient(0,0,.15,.23)
    build("Villa" if tower else "Lodge",True)


# A hand-drawn, deliberately simplified coastline in geographic degrees.
# Fiji / the Chukchi coast can cross the date line. Project each landmass
# around its own centre before triangulating, including the polar ice cap.
regions = [
    ("Asia", (101,47), [(59,70),(82,73),(103,77),(118,71),(142,73),(165,69),(189,67),
        (178,61),(164,59),(157,49),(154,60),(139,54),(134,43),(128,39),(126,34),
        (120,37),(124,30),(118,23),(107,19),(109,10),(104,8),(100,14),(102,1),
        (96,6),(93,18),(86,22),(79,6),(75,9),(69,22),(59,25),(54,30),(56,19),
        (45,12),(40,25),(34,31),(27,38),(35,42),(46,41),(52,47),(64,51),(58,58)]),
    ("Europe",(16,54),[(-10,36),(-10,44),(-3,44),(-5,49),(4,52),(10,55),(15,54),
        (23,57),(28,62),(19,64),(12,57),(5,59),(7,64),(18,70),(30,72),(42,67),
        (49,70),(59,68),(56,58),(61,51),(49,46),(37,47),(30,43),(24,38),(19,41),
        (13,45),(17,39),(12,40),(7,44),(2,42),(-1,36)]),
    ("Africa",(18,5),[(-17,15),(-12,28),(-6,36),(10,37),(16,32),(26,34),(33,31),
        (38,19),(43,12),(52,12),(48,4),(42,-3),(40,-13),(34,-22),(33,-29),
        (24,-35),(17,-34),(11,-21),(13,-11),(9,3),(2,6),(-10,5),(-16,10)]),
    ("NorthAmerica",(-102,47),[(-168,65),(-158,71),(-136,68),(-115,72),(-96,70),(-84,66),
        (-93,59),(-83,53),(-76,56),(-76,63),(-62,57),(-53,50),(-66,47),(-70,42),
        (-79,35),(-81,25),(-86,30),(-95,29),(-97,20),(-87,22),(-89,17),(-78,10),
        (-83,8),(-91,14),(-103,18),(-111,26),(-117,32),(-124,42),(-125,51),
        (-135,58),(-148,61),(-164,55),(-159,61)]),
    ("SouthAmerica",(-60,-18),[(-80,8),(-72,12),(-62,10),(-51,4),(-49,-1),(-35,-6),
        (-39,-16),(-43,-23),(-51,-28),(-57,-38),(-64,-42),(-66,-51),(-69,-56),
        (-75,-51),(-74,-37),(-71,-19),(-79,-8),(-82,-2)]),
    ("Australia",(134,-25),[(112,-22),(123,-15),(130,-11),(138,-17),(143,-10),(150,-21),
        (154,-26),(149,-37),(140,-38),(134,-32),(126,-33),(115,-35)]),
    ("Antarctica",(0,-90),[(i,-71+4*sin(i*.082)+1.5*cos(i*.19)) for i in range(-180,180,10)]),
    ("Greenland",(-43,73),[(-73,78),(-54,82),(-24,82),(-17,75),(-27,68),(-44,59),(-54,67),(-55,74)]),
    ("Britain",(-4,55),[(-8,51),(-5,59),(0,57),(1,51)]),
    ("Japan",(139,36),[(129,32),(136,36),(142,44),(145,42),(141,34),(133,30)]),
    ("Borneo",(114,0),[(108,1),(117,7),(120,0),(115,-5),(110,-3)]),
    ("Sumatra",(103,-1),[(94,4),(101,2),(108,-6),(103,-6)]),
    ("Java",(113,-8),[(106,-7),(117,-7),(116,-10),(108,-10)]),
    ("NewGuinea",(143,-5),[(131,-1),(144,-3),(151,-10),(141,-9)]),
    ("Zealand",(171,-42),[(165,-46),(174,-39),(176,-35),(178,-38),(169,-47)]),
    ("Madagascar",(47,-20),[(44,-23),(46,-15),(51,-13),(48,-25)]),
    ("Iceland",(-20,65),[(-26,65),(-18,67),(-13,64),(-23,63)]),
    ("Cuba",(-79,21),[(-85,23),(-79,23),(-74,20),(-80,20)])]


def earth(lon, lat):
    # The opening shot looks towards the western Pacific.
    return globe(lon-128,lat)


def direction(lon, lat):
    return earth(lon,lat) @ Vector((0,0,1))


def land(name, center, outline):
    from mathutils.geometry import tessellate_polygon
    global basis
    basis = identity
    frame = earth(*center)
    inverse = frame.inverted()
    ice = name in ("Greenland","Antarctica")
    sand = name=="Africa"
    major = name in ("Asia","Europe","NorthAmerica","SouthAmerica","Africa","Australia","Antarctica")
    depth = .079 if major else .065
    def project(p):
        v = inverse @ p
        return Vector((2*v.x/(1+v.z),2*v.y/(1+v.z)))
    def surface(p):
        d = p.length_squared*.25
        return frame @ (Vector((p.x,p.y,1-d))/(1+d))
    def normal(v):
        return Vector((-v.y,v.x)).normalized()

    loop = [project(direction(*pair)) for pair in outline]
    if sum(a.cross(b) for a,b in zip(loop,loop[1:]+loop[:1]))<0:
        loop.reverse()
    shore = []
    for a,b in zip(loop,loop[1:]+loop[:1]):
        n = max(1,round((b-a).length/(.109 if lite else .058)))
        for k in range(n):
            p = a.lerp(b,k/n)
            if k:
                p += normal(b-a)*.007*sin(len(shore)*8.7)
            shore.append(p)
    normals = [(normal(p-shore[i-1])+normal(shore[(i+1)%len(shore)]-p)).normalized()
               for i,p in enumerate(shore)]
    # Narrow bevels follow the real coastline, even in concave gulfs.
    scale = 1 if major else .55
    layers = [(-.032,-.012,"3cbabb"),(-.021,.002,"fff5c3"),(-.01,.015,"ffca78"),
              (-.002,.048,"af7957"),(.003,.058,"568444"),(.009,.069,"7fb241"),
              (.017,.079,"96bb4d")]
    if ice:
        layers = [(r,h,c) for (r,h,_),c in zip(layers,["238caf","67ccde","97daed","98cbeb","c8fcfc","f2feff","eefaff"])]
    last = []
    for k,(offset,height,tint) in enumerate(layers):
        if lite and k in (2,5):
            continue
        inset = [v+n*offset*scale for v,n in zip(shore,normals)]
        row = [point(*(surface(p)*(1+height*depth/.079)),darken(tint,1+.046*sin(i*.84))) for i,p in enumerate(inset)]
        if last:
            connect(last,row,True)
        last = row

    # Split long edges identically on both adjacent triangles so the round
    # terrain never cuts through sea level between distant coastal vertices.
    cache = {}
    def terrain(p):
        v = surface(p)
        tint = "f1ffff" if ice else ("efb862" if sand and v.z>.17 else "87b84b")
        return point(*(v*(1+depth)),darken(tint,.98+.067*sin(v.y*19+v.x*14)*cos(v.z*24)))
    def fill(a,b,c):
        edges = [(a,b,c),(b,c,a),(c,a,b)]
        i,j,k = max(edges,key=lambda e:(inset[e[0]]-inset[e[1]]).length_squared)
        if (inset[i]-inset[j]).length < (.162 if lite else .108):
            face((row[a],row[b],row[c]),True)
            return
        edge = min(i,j),max(i,j)
        if edge not in cache:
            cache[edge] = len(row)
            inset.append((inset[i]+inset[j])*.5)
            row.append(terrain(inset[-1]))
        m = cache[edge]
        fill(i,m,k)
        fill(m,j,k)
    for tri in tessellate_polygon([[v.to_3d() for v in inset]]):
        fill(*tri)

    for i,p in enumerate(shore):
        if i%(4 if lite else 2) or ice:
            continue
        up = surface(p)
        size = .014+.007*sin(i*23)
        basis = Matrix.Translation(up*1.033) @ up.to_track_quat("Z","Y").to_matrix().to_4x4()
        basis = basis @ Matrix.Diagonal((size,size*.9,.03,1))
        stamp("Reef" if i%3 else "Limestone")
    if not major or ice:
        return
    # Scatter trees inside the polygon, leaving the shore and landmarks clear.
    xs,ys = zip(*shore)
    for j in range(int((max(xs)-min(xs))*(max(ys)-min(ys))*260)):
        x,y = rng.uniform(min(xs),max(xs)),rng.uniform(min(ys),max(ys))
        p = Vector((x,y))
        if sum((a.y>y)!=(b.y>y) and x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x
               for a,b in zip(loop,loop[1:]+loop[:1]))%2==0:
            continue
        v = surface(p)
        if min((q-p).length_squared for q in shore)<.004 or (sand and v.z>.15):
            continue
        if any((v-q).length_squared<r*r for q,r in occupied):
            continue
        occupied.append((v,.071))
        size = rng.uniform(.05,.112)
        basis = Matrix.Translation(v*1.072) @ v.to_track_quat("Z","Y").to_matrix().to_4x4()
        kind = rng.choice(["Spruce","Cypress","Canopy","Oak","Bloom" if name=="Asia" else "Spruce"])
        if not lite or j%3:
            stamp(kind,size)


def monument(lon,lat,angle=0):
    place(earth(lon,lat),0,0,.078,angle)


def landmarks():
    global basis
    # Paris. A flared four-footed lattice with two lookout platforms.
    monument(2,49,.23)
    bronze = "b86539"
    for side in range(4):
        basis = basis @ Matrix.Rotation(pi/2,4,"Z")
        for (h,w),(h2,w2) in zip([(0,.112),(.137,.063),(.232,.036)],[(.137,.063),(.232,.036),(.47,.011)]):
            rod((w,w,h),(w2,w2,h2),.013 if h<.15 else .008,bronze)
            for sign in (-1,1):
                rod((sign*w,w,h),(-sign*w2,w2,h2),.004,bronze,5)
        for i in range(8):
            def arc(t):
                return (.104*cos(t),.093,.016+.092*sin(t))
            rod(arc(i*pi/8),arc((i+1)*pi/8),.008,bronze,6)
    for h,w in [(.134,.164),(.225,.109),(.468,.047)]:
        box(0,0,h,w,w,.016,bronze)
        box(0,0,h+.013,w,w,.004,gold)
    shaft(0,0,.48,.006,.003,.074,bronze)

    # Giza. A stepped base and pale capstones.
    monument(27,26,-.24)
    for x,y,r in [(0,.018,.26),(-.214,-.048,.173),(.177,-.09,.118)]:
        for i in range(6):
            width = r*(1-i/6)
            box(x,y,-.015+i*r*.13,width,width,r*.132,["df9243","f6b951","ffc36a","ffbd59","ffca62",ivory][i],max(.02,1-1/(6-i)))

    # Liberty Island and the lower Manhattan skyline.
    monument(-76,41,.24)
    patina = "4ac3a7"
    box(0,0,-.012,.174,.156,.043,"bc744b")
    box(0,0,.03,.126,.11,.095,"ffc383",.72)
    box(0,0,.123,.128,.112,.024,ivory)
    shaft(0,0,.147,.074,.035,.173,patina,9,False)
    oval(0,0,.32,.05,.034,.045,teal)
    oval(0,0,.383,.041,.038,.05,patina)
    shaft(0,0,.4,.055,.054,.012,teal)
    for i in range(7):
        a = i*pi/6
        rod((.035*cos(a),0,.405+.01*sin(a)),(.078*cos(a),0,.409+.061*sin(a)),.005,patina,5)
    rod((-.033,0,.325),(-.083,-.01,.481),.018,patina)
    shaft(-.083,-.01,.46,.009,.013,.055,bronze)
    shaft(-.083,-.01,.51,.016,.03,.017,gold)
    oval(-.083,-.01,.553,.019,.02,.032,"ff9425")
    rod((.043,0,.323),(.061,-.039,.271),.023,teal)
    box(.057,-.047,.269,.061,.025,.084,"7be0bc")
    for x,y,h in [(-.21,.084,.162),(-.143,.143,.27),(-.066,.159,.16)]:
        box(x,y,-.036,.062,.07,h,glass)
        box(x,y,h-.036,.048,.056,.032,ivory)
        shaft(x,y,h-.004,.004,.001,.058,gold,5)
        for k in range(1,int(h/.036)):
            box(x,y-.036,k*.036-.025,.05,.003,.009,ivory)

    # Rio de Janeiro. Stone figure above a forested peak.
    monument(-46,-21,.15)
    oval(0,0,.016,.149,.124,.138,"42835a",12,7)
    shaft(0,0,.14,.057,.051,.032,"6a736e")
    box(0,0,.17,.084,.074,.192,white,.74)
    for side in (-1,1):
        rod((0,0,.335),(side*.171,0,.355),.022,white)
        oval(side*.181,0,.357,.023,.014,.013,ivory)
    oval(0,0,.392,.032,.027,.043,white)

    # Sydney. Shell ribs rise from staggered podiums.
    monument(145,-31,-.18)
    box(0,0,-.047,.335,.207,.068,"b66943")
    box(0,0,.021,.355,.218,.015,ivory)
    # A fan of ruled shells. Give each sail a glazed, sloping end face.
    for x,y,h,sign in [(-.115,.04,.146,-1),(-.025,.04,.211,-1),(.085,.04,.168,1),
                       (-.09,-.045,.086,-1),(-.006,-.045,.137,-1),(.09,-.045,.104,1)]:
        last = []
        for j in range(10):
            t = j/9
            row = []
            for k in range(13):
                a = k*pi/12
                row.append(point(x+sign*h*(.53*t-.17)+.062*cos(a)*(1-.95*t),
                                 y-.055*sin(a)*(1-.84*t),.034+h*t*(.81+.19*sin(a)),
                                 white if k%3 else "d6e7f8"))
            if last:
                for k in range(12):
                    face((last[k],last[k+1],row[k+1],row[k]),True)
            last = row
        tip = point(x+sign*h*.36,y,.034+h*.895,glass)
        face([point(x-.056,y,.033,ink),point(x+.056,y,.033,glass),tip])
        for k in range(12):
            face((last[k],last[k+1],tip))

    # Polar research station with a radio mast, stilted cabins and a radome.
    monument(-53,-76,.25)
    for x in (-.104,.104):
        for y in (-.048,.048):
            shaft(x,y,-.028,.008,.008,.104,ink)
    box(0,0,.057,.29,.148,.108,coral)
    box(0,0,.164,.305,.16,.023,ivory)
    for i in range(-2,3):
        box(i*.052,-.075,.09,.035,.004,.044,ink)
    shaft(-.093,0,.178,.006,.004,.162,ink)
    box(-.046,0,.277,.093,.008,.053,coral)
    oval(.075,0,.193,.063,.063,.063,white)
    build("Landmarks")


def houses():
    # Each village shares a footprint and a palette with the nearby landmark.
    for name,wall,roof in [("Courtyard","fae3ac","1b525e"),("Cabin","bb5737","493d4b"),
                           ("Casita","63b6ba","cf5421")]:
        box(0,0,-.025,.217,.161,.035,"996443")
        box(0,0,.008,.18,.131,.12,wall)
        for x in (-.055,.055):
            arch(x,-.066,.049,.029,.035,"ffbc46")
        box(0,-.066,.009,.033,.005,.077,ink)
        for sign in (-1,1):
            for y in (-.033,.021):
                box(sign*.091,y,.042,.004,.029,.046,ivory)
        if name=="Courtyard":
            for x in (-.082,.082):
                shaft(x,-.074,.011,.008,.008,.123,"ad3227",6)
                oval(x,-.079,.098,.017,.016,.022,coral)
            for i in range(4):
                box(0,0,.128+i*.015,.246-.046*i,.187-.033*i,.016,roof,.79)
            rod((-.088,0,.19),(.088,0,.19),.007,gold)
        else:
            for i in range(7):
                box(0,0,.124+.012*i,.214,.176-.023*i,.012,roof if i%2 else darken(roof,1.17))
            box(-.061,0,.168,.028,.028,.065,ivory)
        build(name,True)
    shaft(0,0,-.022,.112,.109,.031,"a36641")
    shaft(0,0,.009,.092,.084,.108,"f7a854",12)
    box(0,-.087,.007,.048,.009,.083,ink)
    for i in range(5):
        shaft(0,0,.113+.022*i,.125-.023*i,.098-.023*i,.026,"d48a32" if i%2 else "ffb947",14,False)
    build("Roundhouse",True)


def pearl():
    for i in range(3):
        x,y = cos(tau*i/3),sin(tau*i/3)
        rod((.096*x,.096*y,-.005),(.015*x,.015*y,.16),.012,ivory)
        rod((.02*x,.02*y,.13),(.02*x,.02*y,.415),.009,ivory)
    shaft(0,0,.09,.018,.006,.53,ivory)
    for z,r in [(.126,.076),(.383,.058),(.515,.022)]:
        oval(0,0,z,r,r,r,"ec3557",20,12)
        shaft(0,0,z-.012,r*1.01,r*1.01,.021,ruby,24)
        for dz in [-.014,.011]:
            shaft(0,0,z+dz,r,r,.005,gold,24)
        shaft(0,0,z-r,.62*r,.62*r,.014,ivory,20)
        if not lite:
            for i in range(26):
                a = i*tau/26
                oval((r+.001)*cos(a),(r+.001)*sin(a),z,.003,.003,.003,ivory,6,4)
    for z in [.22,.25,.28,.31]:
        shaft(0,0,z,.032,.032,.012,"db8262",12)
    oval(0,0,.616,.011,.011,.011,coral)


def district(x,y):
    global basis
    place(city,x*.66-.036,y*.78,.073)
    basis = basis @ Matrix.Scale(.79,4)


def skyline():
    district(-.069,.008)
    pearl()
    district(.235,.146)
    # Rounded triangular floor plates progressively turn around the tower core.
    last = []
    for i in range(0,65,4 if lite else 1):
        row = []
        for j in range(16 if lite else 32):
            a = tau*j/(16 if lite else 32)
            r = (.063-.00042*i)*(1+.123*cos(3*a))
            angle = a+i*.032
            tint = "f4daba" if i%8 == 0 else ("90acae" if j%3 == 0 else "41677a")
            row.append(point(.00029*i+r*cos(angle),r*sin(angle),i*.0085,tint))
        if last:
            connect(last,row,True)
        last = row
    face(last)
    district(.119,.151)
    box(0,0,0,.092,.07,.347,"417994",.78)
    for sign in [-1,1]:
        box(sign*.031,0,.345,.013,.056,.077,glass)
        rod((sign*.045,-.036,0),(sign*.035,-.028,.417),.004,ivory)
    box(0,0,.412,.078,.06,.015,"98d6da")
    for i in range(11):
        box(0,-.035+i*.00065,.03*i,.085-.001*i,.004,.004,"86babc")
    for x,y,h in [(-.29,.129,.19),(-.205,.09,.17),(.035,.115,.283),(.341,.08,.143),(.195,.043,.143)]:
        district(x,y)
        box(0,0,0,.083,.073,h,"ffe0a0")
        box(0,0,h,.066,.056,.039,ivory)
        box(0,0,h+.039,.052,.044,.029,"d99653",.45)
        for u in [-.025,0,.025]:
            box(u,-.037,.02,.012,.003,h-.041,"35748a")
        for j in range(1,int(h/.035),2 if lite else 1):
            box(0,0,.035*j,.087,.078,.006,white)
        for side in [-1,1]:
            for z in range(2 if lite else 6):
                box(side*.042,0,.025+z*.028,.003,.06,.013,"bc924f")
        shaft(0,0,h+.06,.004,.002,.044,gold)



def lighthouse():
    shaft(0,0,-.015,.089,.082,.037,"ead5b6",16)
    for i in range(5):
        shaft(0,0,.022+i*.047,.066-i*.005,.061-i*.005,.047,coral if i%2 else ivory,20)
    shaft(0,0,.257,.064,.065,.014,ink,24)
    shaft(0,0,.271,.043,.043,.061,gold,12)
    for j in range(8):
        x,y=.044*cos(j*pi/4),.044*sin(j*pi/4)
        shaft(x,y,.27,.004,.004,.065,ink,6)
    shaft(0,0,.332,.06,.01,.044,ruby,16)
    shaft(0,0,.376,.003,.002,.072,gold)
    for z in [.04,.13,.214]:
        box(0,-.067+z*.10,z,.013,.004,.021,ink)
    build("BeaconHouse",True)


def bridge():
    global basis
    basis = identity

    def at(t, side=0, lift=0):
        a = earth(119,25) @ Vector((0,0,1))
        b = earth(134,32) @ Vector((0,0,1))
        p = a.slerp(b,t)*(1.073+.021*sin(t*pi)+lift)
        return p + a.cross(b).normalized()*side

    n = 10 if lite else 16
    for i in range(n+1):
        t = i/n
        if i in [0,n]:
            rod(at(t,0,-.15),at(t),.054,ivory)
        for side in [-.037,.037]:
            rod(at(t,side,-.008),at(t,side,.039),.004,ruby,6)
            if i%2==0:
                oval(*at(t,side,.042),.007,.007,.007,gold,7,5)
            if i:
                prev = (i-1)/n
                for h,r in [(-.007,.012),(.033,.005)]:
                    rod(at(prev,side,h),at(t,side,h),r,coral,6)
                def arch_height(v):
                    return -.014-.081*(2*v-1)**2
                rod(at(prev,side,arch_height(prev)),at(t,side,arch_height(t)),.014,ruby)
                if i%2==0:
                    rod(at(t,side,arch_height(t)),at(t,side),.004,ruby,5)
        if i:
            for h,col in [(0,"c0592e"),(-.018,"a4222d")]:
                face([point(*at(s,v,h),col) for s,v in
                      [(prev,-.036),(t,-.036),(t,.036),(prev,.036)]])
    build("Bridge")


def boat():
    # A curved hull and two wind-filled sails, each with a sewn edge.
    last = []
    for z,w,d,tint in [(-.012,.075,.02,"973632"),(.006,.094,.026,"dd4323"),
                       (.015,.098,.027,"ffbe53"),(.02,.10,.028,"992e1b")]:
        row = ring(0,0,z,w,d,tint,16)
        if last:
            connect(last,row)
        last = row
    face(last)
    shaft(0,0,.019,.0027,.0015,.154,"884222",7)
    for side,col in [(-1,"ffcd72"),(1,"fff1c2")]:
        height = .138 if side > 0 else .108
        last = []
        for j in range(9):
            v = j/9
            row = []
            for k in range(7):
                u = k/6
                x = side*(.004+(.076*u+.003)*(1-v)**.77)
                y = -.023*sin(pi*u)*(1-v**2)-.014*sin(v*pi)
                row.append(point(x,y,.032+height*v,darken(col,1-.24*u)))
            if last:
                for k in range(6):
                    face((last[k],last[k+1],row[k+1],row[k]))
            last = row
        tip = point(.004*side,0,.032+height,col)
        for k in range(6):
            face((last[k],last[k+1],tip))
    face([point(x,0,z,coral) for x,z in [(0,.175),(-.042,.17),(0,.157)]])
    build("Yacht",True)


def cloud():
    # Horizontal banks with a curled ridge on the longest lobe.
    for x,y,z,r in [(-.18,0,0,.051),(-.112,0,.019,.077),(-.018,0,.046,.106),
                    (.083,0,.023,.079),(.154,0,.004,.055),(.21,0,-.008,.033),
                    (-.102,-.052,.003,.061),(.061,-.052,.003,.052)]:
        oval(x,y,z,1.29*r,.87*r,.78*r,white,20,12)
    if not lite:
        last = []
        for j in range(38):
            a = j*.22
            r = .004+.009*a
            x,z = -.02+r*cos(a),.042+r*sin(a)
            y = -.092+.03*(r/.08)**2
            row = []
            for k in range(7):
                u = tau*k/7
                v = .003+.0016*a
                row.append(point(x+cos(a)*cos(u)*v,y+sin(u)*v,z+sin(a)*cos(u)*v,white))
            if last:
                connect(last,row,True)
            last = row
    gradient(0,-.045,.095,.12)
    build("Cloud",True)


def scout():
    global basis
    basis = identity
    shell = "fff3db"
    oval(0,0,.091,.188,.142,.14,shell,40,20,.79)
    oval(0,-.09,.089,.163,.079,.106,"e89854",36,16,.74)
    for side in [-1,1]:
        oval(side*.175,0,.071,.043,.071,.069,coral,18,12)
        oval(side*.202,0,.071,.02,.052,.053,ivory,18,12)
        oval(side*.213,0,.071,.011,.037,.037,"b9d1cb",16,10)
    build("Helmet")
    # A woven, upturned brim, domed crown, and scarlet grosgrain band.
    original = basis
    basis = Matrix.Translation((0,.004,.191)) @ Matrix.Rotation(-.154,4,"X") @ Matrix.Rotation(-.055,4,"Y")
    last = []
    n = 40 if lite else 80
    profile = [(.11,-.012,"be7027"),(.24,-.007,"cc8029"),(.298,.013,"e59b35"),
               (.304,.019,"fac958"),(.3,.026,"ffdf82")]
    for i in range(16):
        profile.append((.295-i*.008,.023-.002*i+.000057*i*i,["ffcf67","eaa437"][i%2]))
    for radius,z,tint in profile:
        row = []
        for k in range(n):
            a = k*tau/n
            curl = (.016*cos(2*a+.2)+.005*sin(5*a))*(radius/.3)**3
            row.append(point(radius*cos(a),radius*.931*sin(a),z+curl,darken(tint,1-.05*(k%2))))
        if last:
            connect(last,row,True)
        last = row
    for j in range(21):
        a = j*pi/42
        r = .183*cos(a)
        row = ring(0,0,.03+.145*sin(a),r,r*.955,"ffcf61" if j%2==0 else "e9a43b",n)
        connect(last,row,True)
        last = row
    face(last)
    shaft(0,0,.012,.186,.18,.052,"d62520",n)
    shaft(0,0,.061,.181,.18,.005,"ff5340",n)
    shaft(0,0,.011,.187,.187,.005,"ac201e",n)
    if not lite:
        for k in range(64):
            a = k*tau/64
            rod((.296*cos(a),.276*sin(a),.017+.016*cos(2*a+.2)+.005*sin(5*a)),
                (.304*cos(a+.024),.283*sin(a+.024),.026+.016*cos(2*a+.2)+.005*sin(5*a)),.0019,"cd872b",5)
    build("Hat")
    basis = original
    oval(0,-.097,.089,.158,.081,.101,"102035",36,20,.74)
    build("Visor")
    for sign in [-1,1]:
        for i in range(-2,3):
            box(sign*.063+i*.012,-.178+.002*sign*i,.09-.01*abs(i),.012,.008,.016,"56fbea")
    build("Eyes")
    oval(0,0,-.113,.111,.098,.104,shell,24,14)
    shaft(0,0,-.067,.094,.088,.038,coral,24)
    oval(0,-.092,-.112,.028,.011,.021,coral)
    for side in [-1,1]:
        oval(side*.052,.033,-.212,.046,.065,.058,shell,14,10)
        oval(side*.052,.054,-.247,.039,.052,.023,coral,14,9)
    build("Scout")
    for sign,name in [(-1,"Port"),(1,"Wave")]:
        base = .096*sign
        oval(base,0,-.089,.036,.043,.041,coral,14,10)
        oval(sign*.151,0,-.09,.062,.035,.038,shell,16,10)
        oval(sign*.196,0,-.09,.014,.032,.033,"c98850")
        oval(sign*.221,-.005,-.086,.041,.042,.043,shell,16,10)
        oval(sign*.211,-.029,-.062,.019,.02,.025,shell)
        build(name)


forest_assets()
villa(True)
villa(False)
houses()
lighthouse()
boat()
cloud()
oval(0,0,0,1,1,1,white,96,56)
build("Ocean")

city = earth(121,32)
# Small regional houses surround each distinctive silhouette.
sites = [(105,25,.68,.12,"Lodge"),(111,50,.72,.08,"Villa"),(81,38,.72,.39,"Villa"),
         (64,56,.67,-.18,"Lodge"),(140,53,.72,-.28,"Lodge"),(79,18,.53,.23,"Villa"),
         (21,53,.63,-.12,"Lodge"),(39,57,.61,.13,"Villa"),(-4,40,.47,.21,"Villa"),
         (18,1,.72,-.13,"Lodge"),(30,-15,.88,.18,"Villa"),(-4,16,.66,.27,"Lodge"),
         (-114,38,.7,.16,"Lodge"),(-103,55,.82,-.37,"Villa"),(-135,62,.7,.16,"Lodge"),
         (-64,-8,.76,.18,"Villa"),(-67,-34,.54,.07,"Lodge"),(126,-24,.7,.26,"Lodge"),
         (141,39,.54,0,"BeaconHouse"),(114,-1,.62,0,"BeaconHouse"),
         (25,-32,.79,0,"BeaconHouse"),(-62,50,.85,0,"BeaconHouse"),(-76,-4,.62,0,"BeaconHouse")]
occupied = [(direction(lon,lat),r) for lon,lat,r in [
    (121,34,.285),(2,49,.166),(28,25,.278),(-78,42,.196),(-46,-21,.124),(147,-32,.183)]]
for lon,lat,size,angle,name in sites:
    place(earth(lon,lat),0,0,.076,angle)
    if name!="BeaconHouse":
        if lon>90 and lat>10:
            name = "Courtyard"
        elif lon<-80:
            name = "Cabin"
        elif lon<-45:
            name = "Casita"
        elif -10<lon<40 and lat<30:
            name = "Roundhouse"
    stamp(name,size)
    occupied.append((direction(lon,lat),.129*size))
for region in regions:
    land(*region)
build("Coast")
landmarks()
skyline()
build("Skyline")
# Tiny panes on the sunward facades get their own dusk lighting.
for x,y,h in [(-.29,.129,.19),(-.205,.09,.17),(.035,.115,.283),(.341,.08,.143),(.195,.043,.143)]:
    district(x,y)
    for j in range(1,int(h/.035)):
        for k in [-1,0,1]:
            if (j+2*k)%4:
                box(.025*k,-.039,.035*j+.009,.012,.003,.014,gold)
district(.119,.151)
for i in range(1,11):
    for k in [-1,0,1]:
        if (i+2*k)%3:
            box(.024*k,-.036+i*.00065,.03*i+.006,.013,.003,.012,gold)
district(.235,.146)
for i in range(1,16):
    for j in range(9):
        a = j*.34-2.98
        r = (.064-.00168*i)*(1+.123*cos(3*(a-i*.128)))
        if (j*3+i)%5:
            oval(.00116*i+r*cos(a),r*sin(a),.034*i+.008,.005,.005,.006,gold,5,3)
build("Windows")
bridge()

# Anchor each cloud in the tangent frame above open water. The viewer
# damps foreshortening of the long axis near the limb of the planet.
for lon,lat,size in [(65,4,.72),(87,-36,.94),(165,12,.86),(-163,38,.8),(-142,-12,1.02),
                     (-99,-32,.68),(-34,28,.84),(-18,-19,.97),(12,-52,.64),(-152,-48,.72)]:
    place(earth(lon,lat),0,0,.185)
    stamp("Cloud",size)

for lon,lat,size in [(146,17,.91),(118,-15,.7),(172,-23,.97),(82,-12,.82),
                     (-146,12,1.1),(-108,-8,.89),(-31,4,.99),(5,-35,.94)]:
    place(earth(lon,lat),0,0,.004,-.18)
    basis = basis @ Matrix.Rotation(radians(-39+min(lat,0)),4,"X")
    stamp("Yacht",size)

for name,mesh in templates.items():
    parent = link(name,None,identity)
    for key,transform in placements:
        if key == name:
            link(name+"Part",mesh,transform).parent = parent
scout()

path = Path(__file__).resolve().with_name("world-lite.glb" if lite else "world.glb")
bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_materials="NONE",
                          export_vertex_color="ACTIVE", export_all_vertex_colors=True,
                          export_active_vertex_color_when_no_material=True,
                          export_animations=False, export_yup=True, export_gpu_instances=True)
packed = gzip.compress(path.read_bytes(), compresslevel=9, mtime=0)
path.with_suffix(".glb.gz").write_bytes(packed)
print("Exported", path.name, path.stat().st_size, "bytes. Gzip", len(packed), "bytes.")
