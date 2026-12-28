"""Левко, связист, 26: короткая серо-синяя куртка, плоская кепка, бухта провода у плеча. Лицо молодое, круглее, нос короткий, уши торчат, веснушки."""
WHO = dict(sex="male", age=.0, height=1.75, weight=-.22, muscle=-.05, skin="young_caucasian_male", lines=0., cloth=(.290, .345, .405),
 units={"browInnerUp": .30, "browOuterUpRight": .22, "eyeWideLeft": .10, "eyeWideRight": .06, "mouthSmileLeft": .10, "mouthSmileRight": .22, "mouthPressLeft": .06},
 face={
   "head/head-round": .30, "head/head-oval": .25, "head/head-fat-decr": .10, "head/head-scale-vert-decr": .12, "forehead/forehead-nubian-decr": .15, "eyebrows/eyebrows-angle-up": .20, "eyebrows/eyebrows-trans-up": .12,
   "nose/nose-hump-decr": .30, "nose/nose-scale-vert-decr": .22, "nose/nose-point-up": .32, "nose/nose-point-width-incr": .28, "nose/nose-width2-incr": .15, "nose/nose-scale-depth-decr": .10, "nose/nose-volume-incr": .05,
   "eyes/l-eye-scale-incr": .14, "eyes/r-eye-scale-incr": .12, "eyes/l-eye-bag-incr": .15, "eyes/r-eye-bag-incr": .22, "eyes/l-eye-corner2-up": .08, "eyes/r-eye-corner2-down": .10, "eyes/r-eye-eyefold-down": .15,
   "mouth/mouth-scale-horiz-incr": .16, "mouth/mouth-upperlip-volume-decr": .15, "mouth/mouth-lowerlip-volume-incr": .10, "mouth/mouth-cupidsbow-incr": .15, "mouth/mouth-philtrum-volume-incr": .20,
   "chin/chin-width-decr": .20, "chin/chin-height-decr": .22, "chin/chin-jaw-drop-decr": .20, "cheek/l-cheek-volume-incr": .12, "cheek/r-cheek-volume-incr": .05, "cheek/l-cheek-bones-incr": .10,
   "ears/l-ear-wing-incr": .75, "ears/r-ear-wing-incr": .60, "ears/l-ear-scale-incr": .15, "neck/neck-scale-horiz-decr": .45, "neck/neck-scale-vert-incr": .15,
   "asym/asym-nose-1-r": .30, "asym/asym-mouth-1-l": .40, "asym/asym-jaw-1-r": .30, "asym/asym-brown-1-l": .45, "asym/asym-eye-4-r": .30, "asym/asym-cheek-1-r": .30, "asym/asym-top-2-r": .3},
 brow=("eyebrows/eyebrow001", (.27, .185, .11), .80), beard=dict(k=.25, hair=(.29, .20, .12)),
 look=dict(knit=(.255, .250, .235), pack=(.30, .27, .20), denim=(.130, .145, .175), boot=(.150, .135, .125), line=(.20, .19, .17), eye=(.30, .27, .16), hair=(.33, .235, .145), button=(.60, .46, .20)),
 jacket=dict(style="plain", hem=.985, ease=.030, sleeve=.019, depth=.122, collar=.058, collar_r=.083, close="buttons", rib=False, pockets=((.085, 1.265, .046, .050),), grow=.026, press=0., bend=7.),
 waist=.166, parts=dict(hood=None, hat="wear:flatcap", pack=None), cut=(.041, .21), loose=.027, hairlen=1.6, legs=dict(style="uniform", wide=.024, bend=9., grow=.045), paint=dict(jeans="wear:trousers", jacket="wear:cotton", hat="wear:tweed", wire="wear:wire_paint"),
 extra=[dict(name="wire", make="wear:wire", tris=620, dens=.8, weights="wear:shoulder_weights")], tris=dict(hat=620, jacket=2500))
