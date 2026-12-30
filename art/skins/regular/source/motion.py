"""The jug is served on the flop. Fill, idle movement and the toast can be sought separately."""

from math import atan, cos, exp, pi, radians, sin, sqrt, tan, tau

from mathutils import Quaternion, Vector

FPS = 60
PERIOD = 8
# Frames 1, 73, 181, 289 and 397 are the stable street poses.
STREETS = {"preflop": 0.0, "flop": 1.2, "turn": 3.0, "river": 4.8, "final": 6.6}
HAND_END = 1 + round(FPS * STREETS["final"])
START = HAND_END + 9
DURATION = 1.65
END = START + round(FPS * DURATION)
LAST = PERIOD * FPS + 1
REST = max(LAST, END) + 1


def curve(obj, role, frames, channels, fn, constant=False):
    obj["clock"] = role
    for frame in frames:
        fn(frame)
        for channel in channels:
            obj.keyframe_insert(data_path=channel, frame=frame, group=role)
    action = obj.animation_data.action
    for fc in action.layers[0].strips[0].channelbags[0].fcurves:
        for key in fc.keyframe_points:
            key.interpolation = "CONSTANT" if constant else "LINEAR"


def win(obj, channels, fn):
    curve(obj, "Win", range(START, END + 1), channels, lambda f: fn((f - START) / FPS))


def idle(obj, channels, fn, interval=4):
    curve(obj, "Idle", range(1, LAST + 1, interval), channels, lambda f: fn(tau * (f - 1) / (LAST - 1)))


def position(obj, xyza):
    x, y, z, a, *scale = xyza
    obj.location = Vector((x, y, z)) * 0.01
    obj.rotation_euler.z = radians(a)
    obj.scale = (scale[0] if scale else 1,) * 3


def layout(obj, normal, sit=None):
    if not sit:
        position(obj, normal)
        return
    # The slider is a foreground control. Keep the original Raise sample
    # for callers using layout 1, with the exact same transform as play.
    targets = {1: normal, REST + 1: normal, REST + 2: sit}
    curve(
        obj,
        "Layout",
        targets,
        ["location", "scale", "rotation_euler"],
        lambda frame: position(obj, targets[frame]),
        True,
    )


def pulse(u):
    t = max(0, min(u, 1))
    return 4 * t * (1 - t)


def smooth(u):
    t = max(0, min(u, 1))
    return t * t * (3 - 2 * t)


def settle(t, freq=4.7, damping=7.4):
    return 0 if t <= 0 else sin(tau * freq * t) * exp(-damping * t)


def hand(obj, channels, fn):
    curve(obj, "Hand", range(1, HAND_END + 1), channels, lambda f: fn((f - 1) / FPS))


# A single contact time for each beat drives the handle, shadow, liquid and spray.
STRIKE = 9 / FPS
AIR = 18 / FPS
SERVE = STRIKE + AIR
SIPS = (1.2, 3.0, 4.8)
LAND = 1.35
HITS = (SERVE, *(start + LAND for start in SIPS))


def sip(t):
    for i, start in enumerate(SIPS):
        if start <= t < start + 1.8:
            return i, t - start
    return None, 0


def impact(t):
    return t - max((hit for hit in HITS if hit <= t), default=99)


def shape(x, a, b, c, d):
    # y at normalized x on a unit cubic Bézier.
    if x <= 0 or x >= 1:
        return min(1, max(0, x))
    low, high = 0.0, 1.0
    for _ in range(20):
        u = (low + high) * 0.5
        v = 1 - u
        if u * (3 * v * v * a + 3 * v * u * c + u * u) < x:
            low = u
        else:
            high = u
    return u * (3 * v * v * b + 3 * v * u * d + u * u)


def ease(x):
    return shape(x, 0.23, 1, 0.32, 1)


def turn(x):
    return shape(x, 0.77, 0, 0.175, 1)


def direction(wide):
    return -2.18 if wide else -1.03


def fullness(t):
    # Drink behind the picture edge. Keep the fill static for the
    # complete visible trip out and in, even on the inspection camera.
    return max(0, 1 - sum(turn((t - start - 0.55) / 0.25) for start in SIPS) / 3)


def strike_height(wide):
    return 46 if wide else 91


def leg(t):
    i, u = sip(t)
    if i is None:
        return SERVE - t, False, i, 0
    leaving = u < LAND / 2
    return (u if leaving else LAND - u), leaving, i, u


def wrist(t, wide):
    dt, leaving, i, u = leg(t)
    if dt <= 0:
        return 0, 0
    # The handle leads on pickup. Set the grip back while the vessel
    # is beyond the frame, then guide the foot over the same footprint.
    p = max(0, min(1, (dt - STRIKE) / AIR))
    grip = 0 if i is None else 1 - turn((u - SERVE) / (LAND - 2 * SERVE))
    ready = ease((u - 0.05) / 0.20) * grip
    lean = 3.6 * ready + (10 + 9 * grip) * p
    # With a right-facing grip, curl in slightly on the portrait pickup.
    # Keep the handle inside the camera until the arc out of frame.
    yaw = (7.5 if wide else -4.5) * ready + (31 + 2.5 * grip) * p
    if i is not None:
        lean += (13, 24, 35)[i] * turn((u - 0.41) / 0.25) * (1 - turn((u - 0.72) / 0.25))
    return radians(lean), radians(yaw)


def bearing(t, wide):
    return wrist(t, wide)[0]


def takeup(t, h, terminal):
    # A gripped object accelerates from rest. Match the velocity of the
    # carry at the end of the lift, before it leaves the table's footprint.
    change = 5 / FPS
    brake = STRIKE - change
    peak = (2 * h - terminal * brake) / STRIKE
    if t < change:
        return 0.5 * peak * t * t / change
    remaining = STRIKE - t
    return h - terminal * remaining - 0.5 * (peak - terminal) * remaining**2 / brake


def first_height(wide):
    return 49 if wide else 94


def table_impulse(obj):
    # The legs and tabletop give a little on the full jug's first landing.
    # The jug and table ride one damped displacement. The lens and HUD are fixed.
    def shake(t):
        age = t - SERVE
        if age < 0 or age > 0.18:
            obj.location.z = 0
        else:
            obj.location.z = -0.059 * exp(-22.5 * age) * sin(tau * 13.0 * age + 0.68)

    hand(obj, ["location"], shake)


def carry(t, wide):
    dt, leaving, _, _ = leg(t)
    d = impact(t)
    first = t < SIPS[0]
    if dt <= 0:
        # A firm grip arrests the first blow. Let the foam take the momentum.
        if first:
            return 0, 0, 1.02 * pulse(d / 0.057), 0, 0
        return 0, 0, 3.5 * pulse(d / 0.10) + 0.41 * pulse((d - 0.10) / 0.067), 0, 0
    h = first_height(wide) if first else strike_height(wide)
    speed = 40 / AIR
    side = -1 if wide else 1
    lean, yaw = wrist(t, wide)
    if dt < STRIKE:
        # Take up the weight first. On the way back transfer the downward
        # velocity from the reach into an accelerated rigid-body strike.
        if leaving:
            return 0, 0, takeup(dt, h, speed), lean, side * yaw
        age = STRIKE - dt
        if first:
            # Brace above the landing point, then drive through the stroke.
            # Increasing acceleration concentrates travel in the last few frames.
            u = age / STRIKE
            return 0, 0, h * (1 - u * u * (0.14 + 0.86 * u * u)), 0, 0
        gravity = 2 * (h - speed * STRIKE) / (STRIKE * STRIKE)
        return 0, 0, h - speed * age - 0.5 * gravity * age * age, 0, 0
    p = min(1, (dt - STRIKE) / AIR)
    # The outer part of the reach passes above the corner of the HUD.
    x = side * ((300 if wide else 230) * p * p + 84 * p**5)
    z = h + 40 * p + 130 * p * p + 390 * p**5
    if first:
        # Arrest the reach before committing to the vertical strike.
        z = h + 20 * p + 68 * p * p + 450 * p**5
    y = -(13 * p + 100 * p * p) + 156 * p**3 + 250 * p**9 if wide else 132 * p * p
    return x, y, z, lean, side * yaw


def arrival(obj, wide, shadow=None):
    axis = direction(wide)

    def pose(t):
        x, y, z, angle, yaw = carry(t, wide)
        if shadow == "foot":
            # Once airborne, the tight shadow disappears under the base.
            s = max(0.00001, 1 - smooth(z / 18) + 0.055 * pulse(impact(t) / 0.068))
            obj.location = (x * 0.01, y * 0.01, 0.0012)
            obj.scale = (s, s, 1)
        elif shadow == "diffuse":
            # The broad shadow lags the reach and arrives under the
            # jug before contact. Projection stays on the table plane.
            s = 1 + 0.08 * smooth(z / strike_height(wide))
            # A closely placed key light casts the airborne jug forward.
            # Draw the shadow back to the foot as the vessel comes down.
            reach = min(first_height(wide), z)
            dx = (0.46 if wide else 0.20) * reach
            dy = -0.63 * reach
            obj.location = (x * 0.0074 + dx * 0.01, y * 0.004 + dy * 0.01, 0.0006)
            obj.scale = (s, s, 1)
        else:
            obj.location = Vector((x, y, z)) * 0.01
            obj.rotation_quaternion = (
                Quaternion((0, 0, 1), yaw + axis)
                @ Quaternion((0, 1, 0), angle)
                @ Quaternion((0, 0, 1), -axis)
            )

    obj.rotation_mode = "QUATERNION"
    hand(obj, ["location", "scale" if shadow else "rotation_quaternion"], pose)


def condensation(obj):
    # The foot leaves a broken damp ring after contact. Keep it under
    # the board before that point, including the entire preflop hold.
    def stain(t):
        obj.location.z = 0.0011 if t >= SERVE + 0.25 else -0.19

    hand(obj, ["location"], stain)


def drink(column, pivot, waterline, head, beads, wide):
    from tankard import FLOOR, FULL, INNER

    axis = direction(wide)

    def height(t):
        return max(0.02, (FULL - FLOOR) * fullness(t))

    def slope(t):
        h = height(t)
        w = 0.14 * settle(impact(t), 3.75, 7.8)
        amount = tan(bearing(t, wide)) + w
        # Limit the free surface near the lip and the floor.
        limit = min((h + 1.4) / INNER, (FULL - h + 4.1) / INNER)
        return min(limit, max(-limit, amount))

    def fluid(t):
        # Exact shear z += slope*x in the tip direction. Two rotations
        # and one nonuniform scale preserve the circular waterline inside
        # a leaning cylinder, using standard animatable glTF transforms.
        m = slope(t) * 0.5
        s = sqrt(1 + m * m) + m
        pivot.scale = (s, 1, 1 / s)
        pivot.location.z = (FLOOR + height(t) - 5.9 * (1 - smooth(fullness(t) / 0.053))) * 0.01
        pivot.rotation_quaternion = Quaternion((0, 0, 1), axis) @ Quaternion(
            (0, 1, 0), -pi / 4 - atan(m) / 2
        )

    def level(t):
        waterline.rotation_quaternion = Quaternion(
            (0, 1, 0), pi / 4 - atan(slope(t) * 0.5) / 2
        ) @ Quaternion((0, 0, 1), -axis)

    def body(t):
        column.scale = (1, 1, max(0.01, height(t) - INNER * abs(slope(t))) / (FULL - FLOOR))
        column.location.z = 0.01 * (FLOOR - 2 * (1 - smooth(fullness(t) / 0.053)))

    pivot.rotation_mode = waterline.rotation_mode = "QUATERNION"
    hand(column, ["scale", "location"], body)
    hand(pivot, ["location", "scale", "rotation_quaternion"], fluid)
    hand(waterline, ["rotation_quaternion"], level)

    def crest(t):
        amount = fullness(t)
        energy = 0
        if t < SIPS[0]:
            # A rolling wave follows the lip, then folds back over itself.
            d = impact(t)
            energy = -0.42 * pulse(d / 0.065) + 0.83 * pulse((d - 0.155) / 0.22)
        head.scale = (
            1,
            1,
            max(0.03, 0.2 + 0.8 * amount + energy + 0.74 * settle(impact(t), 3.75, 8.1)),
        )
        head.location.z = -0.052 * (1 - smooth(amount / 0.62))

    hand(head, ["scale", "location"], crest)
    hand(
        beads,
        ["location"],
        lambda t: setattr(beads, "location", (0, 0, -0.036 * (1 - smooth(fullness(t) / 0.24)))),
    )


def foam_flecks(obj):
    from tankard import FLOOR, FULL

    def jump(t):
        qty = fullness(t) if t >= SIPS[0] else 0.0
        u = impact(t) / 0.365
        arc = pulse(u)
        size = max(0.0001, min(1, arc * 2.5) * qty**0.56)
        obj.scale = (size, size, size)
        obj.location.z = (FLOOR + qty * (FULL - FLOOR) - 8 + arc * 25) * 0.01
        obj.rotation_euler.z = 0.65 * smooth(u)

    hand(obj, ["location", "rotation_euler", "scale"], jump)


def idle_foam(obj, beads):
    def breath(t):
        obj.rotation_euler.z = 0.038 * sin(2 * t) + 0.008 * sin(5 * t + 0.6)
        obj.scale = (1, 1, 1 + 0.044 * sin(3 * t) + 0.025 * cos(5 * t + 0.2))

    def bubbles(t):
        beads.rotation_euler.z = 0.15 * sin(t * 2) + 0.022 * cos(6 * t)
        beads.location.z = 0.009 * (0.59 * sin(t * 5) + 0.39 * sin(t * 10))

    idle(obj, ["rotation_euler", "scale"], breath)
    idle(beads, ["location", "rotation_euler"], bubbles)


def ripples(obj):
    def wave(t):
        # The surface rings spread to the wall as the jug touches down.
        u = max(0, impact(t) / 0.43)
        r = 0.04 + 1.06 * (1 - (1 - min(1, u)) ** 2)
        obj.scale = (r, r, 1)
        obj.location.z = (
            (0.37 + 0.18 * sin(u * pi) - 1.5 * smooth((u - 0.65) / 0.35)) * 0.01 if 0 < u < 1 else -0.05
        )

    hand(obj, ["location", "scale"], wave)


def cheer(obj):
    def pose(t):
        k = pulse((t - 0.47) / 0.99)
        obj.scale = (0.006 + 0.99 * k**0.91,) * 2 + (1,)
        obj.location.z = (43 + 51 * k) * 0.01

    win(obj, ["scale", "location"], pose)


def toast(obj, shadow):
    def lift(t):
        # Compress into the handle, lift, tip toward the player, then land heel first.
        height = 18.6 * pulse((t - 0.093) / 0.603) + 2.31 * pulse((t - 0.696) / 0.138)
        tilt = radians(
            9 * pulse((t - 0.145) / 0.55) - 2.4 * pulse(t / 0.113) + 1.7 * settle(t - 0.697, 5.2, 8.1)
        )
        lean = -0.074 * pulse((t - 0.08) / 0.612)
        obj.location = (
            0,
            0.025 * pulse((t - 0.09) / 0.61),
            0.01 * (height + 45 * (tilt**2 + lean**2) ** 0.5),
        )
        obj.rotation_euler = (tilt, lean, -0.092 * pulse((t - 0.08) / 0.66))

    win(obj, ["location", "rotation_euler"], lift)

    def catch(t):
        size = 1 - 0.16 * pulse((t - 0.1) / 0.6)
        shadow.scale = (size, size, 1)

    win(shadow, ["scale"], catch)


def mist(obj):
    def spray(t):
        f = (t - 0.711) / 0.488
        amount = pulse(f)
        obj.scale = (0.54 + 0.82 * smooth(f),) * 2 + (max(0.0001, amount),)
        if not 0 < f < 1:
            obj.scale = (0.0001,) * 3
        obj.location.z = (75 + 61 * amount) * 0.01
        obj.rotation_euler.z = 0.29 * smooth(f)

    win(obj, ["location", "scale", "rotation_euler"], spray)


def glint(obj):
    def flash(t):
        f = (t - 0.631) / 0.778
        s = max(0.0001, pulse(f) ** 1.78)
        obj.scale = (s, s, s)
        obj.rotation_euler.y = radians(-29 + 53 * smooth(f))
        obj.location.z = (101 + 25 * smooth(f)) * 0.01

    win(obj, ["location", "scale", "rotation_euler"], flash)
