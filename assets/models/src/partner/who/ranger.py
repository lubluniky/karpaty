"""Назар, лесник, 35: мшистый брезентовый плащ, поднятый капюшон, короткая борода. Лицо сухое, обветренное, нос с горбинкой, глаза узкие."""
WHO = dict(sex="male", age=.14, height=1.83, weight=-.10, muscle=.12, skin="middleage_caucasian_male", lines=.45, cloth=(.300, .312, .222),
 units={"browDownLeft": .22, "browDownRight": .12, "eyeSquintLeft": .30, "eyeSquintRight": .20, "mouthPressLeft": .10, "mouthSmileRight": .06},
 face={
   "head/head-rectangular": .45, "head/head-oval": .15, "head/head-fat-decr": .30, "forehead/forehead-nubian-decr": .20, "forehead/forehead-temple-decr": .20, "eyebrows/eyebrows-trans-down": .25, "eyebrows/eyebrows-angle-down": .15,
   "nose/nose-hump-incr": .62, "nose/nose-scale-depth-incr": .25, "nose/nose-scale-vert-incr": .30, "nose/nose-width1-decr": .15, "nose/nose-point-down": .25, "nose/nose-volume-decr": .10,
   "eyes/l-eye-bag-incr": .35, "eyes/r-eye-bag-incr": .45, "eyes/l-eye-corner2-down": .35, "eyes/r-eye-corner2-down": .28, "eyes/l-eye-eyefold-down": .55, "eyes/r-eye-eyefold-down": .40, "eyes/l-eye-height2-decr": .12, "eyes/r-eye-height2-decr": .06,
   "mouth/mouth-scale-horiz-incr": .10, "mouth/mouth-upperlip-volume-decr": .40, "mouth/mouth-lowerlip-volume-decr": .25, "mouth/mouth-laugh-lines-in": .30,
   "chin/chin-width-incr": .15, "chin/chin-jaw-drop-incr": .10, "cheek/l-cheek-bones-incr": .45, "cheek/r-cheek-bones-incr": .38, "cheek/l-cheek-volume-decr": .50, "cheek/r-cheek-volume-decr": .42, "ears/l-ear-scale-incr": .10,
   "asym/asym-nose-2-r": .45, "asym/asym-mouth-2-l": .30, "asym/asym-jaw-2-r": .35, "asym/asym-brown-2-l": .50, "asym/asym-eye-2-r": .30, "asym/asym-cheek-2-r": .35, "asym/asym-temple-1-l": .3},
 brow=("eyebrows/eyebrow006", (.17, .12, .08), .92), beard=dict(k=1.8, grey=.08, hair=(.135, .105, .080), face="full", cards=133, length=.019, gap=.0044),
 look=dict(knit=(.3, .3, .3), pack=(.300, .265, .190), denim=(.330, .290, .215), boot=(.180, .150, .120), line=(.17, .17, .13), eye=(.33, .38, .28), hair=(.180, .142, .108), button=(.17, .125, .08)),
 jacket=dict(style="plain", hem=.775, ease=.036, sleeve=.022, depth=.160, collar=.078, collar_r=.086, close="buttons", rib=False, pockets=((.098, .965, .062, .082), (.088, 1.255, .048, .052)), belt=1.075, grow=.018, press=0., bend=12.),
 waist=.206, parts=dict(hood="wear:hood_up", hat=None, pack=None), hoodgrp=3, weights=dict(hood="wear:hood_weights"), cut="wear:hidden", hair="wear:beard", paint=dict(jacket="wear:canvas", hood="wear:canvas", jeans="wear:trousers"), loose=.018, legs=dict(style="canvas", wide=.016, low=.150, tuck=True, bend=7., grow=.05), shaft=.205,
 tris=dict(head=2540, hood=1250, jacket=3000))
