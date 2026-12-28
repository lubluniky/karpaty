"""Остап, кочегар, 47: широкая выцветшая охряная телогрейка, сутулый, усы с проседью, закопчённая правая рукавица. Лицо тяжёлое, широкий сломанный нос, мешки под глазами."""
WHO = dict(sex="male", age=.34, height=1.75, weight=.42, muscle=.15, skin="middleage_caucasian_male", lines=.85, cloth=(.600, .455, .235), posture=dict(spine=7, chest=17, neck=20, head=2),
 units={"browDownLeft": .10, "browInnerUp": .28, "eyeBlinkLeft": .06, "eyeBlinkRight": .10, "mouthFrownLeft": .14, "mouthFrownRight": .08, "cheekSquintLeft": .10},
 face={
   "head/head-square": .35, "head/head-round": .15, "head/head-fat-incr": .22, "head/head-age-incr": .20, "forehead/forehead-nubian-decr": .10, "forehead/forehead-trans-backward": .15, "eyebrows/eyebrows-trans-down": .30, "eyebrows/eyebrows-angle-down": .25,
   "nose/nose-width1-incr": .25, "nose/nose-width2-incr": .45, "nose/nose-width3-incr": .40, "nose/nose-point-width-incr": .50, "nose/nose-volume-incr": .28, "nose/nose-hump-incr": .30, "nose/nose-scale-vert-incr": .10, "nose/nose-point-down": .12,
   "eyes/l-eye-bag-incr": .80, "eyes/r-eye-bag-incr": .90, "eyes/l-eye-corner2-down": .50, "eyes/r-eye-corner2-down": .42, "eyes/l-eye-eyefold-down": .60, "eyes/r-eye-eyefold-down": .72, "eyes/l-eye-scale-decr": .10, "eyes/r-eye-scale-decr": .12,
   "mouth/mouth-scale-horiz-incr": .15, "mouth/mouth-upperlip-volume-decr": .35, "mouth/mouth-lowerlip-volume-decr": .05, "mouth/mouth-laugh-lines-in": .50, "chin/chin-width-incr": .40, "chin/chin-jaw-drop-incr": .25, "chin/chin-bones-incr": .20, "neck/neck-double-incr": .35, "neck/neck-scale-horiz-incr": .30,
   "cheek/l-cheek-volume-incr": .20, "cheek/r-cheek-volume-incr": .28, "cheek/l-cheek-trans-down": .30, "cheek/r-cheek-trans-down": .22, "ears/l-ear-scale-incr": .30, "ears/r-ear-scale-incr": .25,
   "asym/asym-nose-1-l": .70, "asym/asym-nose-3-r": .40, "asym/asym-mouth-2-r": .35, "asym/asym-jaw-1-l": .35, "asym/asym-brown-2-r": .45, "asym/asym-eye-6-l": .35, "asym/asym-cheek-1-l": .40, "asym/asym-top-1-r": .3},
 brow=("eyebrows/eyebrow009", (.25, .21, .175), .95), beard=dict(k=1.5, grey=.45, hair=(.30, .27, .24), face="stache", cards=54, length=.022, stache=1., gap=.0036),
 look=dict(knit=(.165, .160, .155), pack=(.26, .22, .16), denim=(.190, .185, .180), boot=(.135, .120, .110), line=(.19, .16, .12), eye=(.30, .34, .36), hair=(.36, .33, .295), button=(.13, .11, .09)),
 jacket=dict(style="quilt", hem=.800, ease=.052, sleeve=.030, depth=.172, collar=.046, collar_r=.090, close="buttons", rib=False, row=.047, pockets=((.105, .930, .064, .070),), grow=.060, press=4., bend=.25, shoulder=.012),
 waist=.222, parts=dict(hood=None, pack=None), hair="wear:both", paint=dict(jacket="wear:quilt", mitt="wear:mitt_paint"), hide=("hand_r",), cut=(.050, .34),
 extra=[dict(name="mitt", make="wear:mitt", tris=420, dens=.9, weights="wear:mitt_weights")], tris=dict(jacket=2900, head=2600))
