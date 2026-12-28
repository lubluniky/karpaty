"""Марта, 32, фельдшерка. Лицо собрано из черт здесь, ничей не портрет: длинный овал, прямой нос с горбинкой, скулы, тёмные ровные брови."""
WHO = dict(sex="female", age=.10, height=1.67, weight=-.12, muscle=0., skin="young_caucasian_female", lines=.08,
  units={"browInnerUp": .30, "browDownLeft": .05, "browDownRight": .03, "eyeWideLeft": .02, "mouthPressLeft": .10, "mouthPressRight": .16, "mouthSmileLeft": .10, "mouthSmileRight": .04},
  face={"head/head-oval": .55, "head/head-scale-vert-incr": .12, "head/head-fat-decr": .20, "forehead/forehead-nubian-decr": .15, "eyebrows/eyebrows-trans-down": .06, "eyebrows/eyebrows-angle-up": .12,
   "nose/nose-hump-incr": .16, "nose/nose-scale-vert-incr": .22, "nose/nose-width1-decr": .28, "nose/nose-width2-decr": .12, "nose/nose-scale-depth-incr": .14, "nose/nose-point-down": .06,
   "eyes/l-eye-bag-incr": .28, "eyes/r-eye-bag-incr": .36, "eyes/l-eye-height2-decr": .16, "eyes/r-eye-height2-decr": .22, "eyes/l-eye-corner2-up": .10, "eyes/r-eye-corner2-up": .04, "eyes/l-eye-eyefold-down": .20, "eyes/r-eye-eyefold-down": .28,
   "mouth/mouth-scale-horiz-incr": .16, "mouth/mouth-upperlip-volume-decr": .08, "mouth/mouth-lowerlip-volume-incr": .18, "mouth/mouth-philtrum-volume-incr": .15,
   "chin/chin-width-decr": .18, "chin/chin-bones-decr": .35, "chin/chin-height-incr": .02, "chin/chin-jaw-drop-decr": .10, "cheek/l-cheek-bones-incr": .27, "cheek/r-cheek-bones-incr": .22, "cheek/l-cheek-volume-decr": .14, "cheek/r-cheek-volume-decr": .09, "neck/neck-scale-horiz-decr": .20,
   "asym/asym-nose-1-l": .35, "asym/asym-mouth-1-r": .30, "asym/asym-jaw-1-l": .35, "asym/asym-brown-2-r": .45, "asym/asym-eye-4-l": .30, "asym/asym-cheek-1-r": .35, "asym/asym-top-1-l": .3},
  brow=("eyebrows/eyebrow004", (0.115, 0.075, 0.052), 1.), look=dict(knit=(.80, .76, .67), pack=(.33, .27, .19), denim=(.150, .165, .195), boot=(.235, .175, .135), line=(.23, .17, .16), eye=(.30, .33, .27), hair=(.235, .150, .100)), cloth=(.300, .100, .128),
 jacket=dict(style="plain", hem=.950, ease=.040, sleeve=.024, depth=.138, collar=.044, collar_r=.080, close="buttons", rib=False, pockets=((.086, 1.040, .044, .052),), grow=.012, press=1.2, bend=14., grav=.15), waist=.176,
 parts=dict(hood=None, hat=None, pack=None, jeans="wear_f:trousers"), loose=.009, cut=None, hair="wear_f:tail", picture="wear_f:pic_medic",
 extra=[dict(name="fleece", make="wear_f:fleece", tris=620, dens=.95, weights="wear_f:fleece_w", grp=3), dict(name="bag", make="wear_f:bag", tris=960, dens=.9, weights="wear_f:bag_w", grp=4)],
 scalp="wear_f:scalp", tan=(.85, .77, .67), paint=dict(jacket="wear_f:wool_medic", jeans="wear_f:slacks", fleece="wear_f:fleece_c", bag="wear_f:bag_c"), tris=dict(head=2650, jacket=2250, jeans=880, boots=720))
