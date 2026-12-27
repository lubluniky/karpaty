"""Поиск записей CC0 в FSD50K (зеркало на Hugging Face): python find.py get|rank часть/всего
Берём только клипы, у которых в метаданных стоит CC0. Ранжирует CLAP по описанию нужного звука."""
import json, os, re, shutil, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
HF = 'https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/'
D = os.environ.get('FSD', '/tmp/a/fsd')
W = {
 'loco_run': (r'steam.?train|locomotive|steam.*engine|jacobite|harz|\bloco\b', 'a steam locomotive chugging along the track'),
 'loco_whistle': (r'train.*whistle|steam.?whistle|locomotive.*(horn|whistle)', 'a steam locomotive whistle blowing'),
 'steam': (r'steam|vapor|p[aá]ry|gas_|gas.?escape|air.?brake|depressuri|pressure', 'steam hissing out of a valve'),
 'wagon_in': (r'wagon|train.*(interior|inside|transit|motion|rhythm|rythm|car)|inside.*train|tram.*inside|metro', 'inside an old train carriage, wheels clacking on rail joints'),
 'train_far': (r'distant.?train|train.*distan|train_weird|one train', 'a distant train at night'),
 'squeal': (r'(train|metro|tram|subway).*(brake|screech|squeal)|screech|squeal', 'train brakes squealing metal on metal'),
 'couple': (r'(metal|iron|steel).*(bang|clang|clank|hit|impact|slam|drop|door)|clank|clang', 'heavy metal railway coupling clank'),
 'groan': (r'metal.*(creak|groan|stress|scrap|squeak)|creak.*(ship|boat|metal)|rusty', 'old metal groaning and creaking'),
 'rattle': (r'(glass|window|bottle|cup|plate|cutlery).*(rattl|clink|chink|shak|vibrat)|rattl', 'glass window pane rattling'),
 'hum': (r'\bhum\b|humming|transformer|fluorescent|neon|electric.*buzz', 'an old electric lamp humming'),
 'furnace': (r'furnace|burning.?coal|forge|fire.*(stove|oven|roar)|flame|fireplace|heating', 'fire roaring inside a furnace'),
 'stove_door': (r'stove.*(door|latch)|latch|(oven|metal|iron|gate).*door|door.*(metal|iron)', 'a heavy iron furnace door opening and closing'),
 'coal': (r'coal|shovel|spade|digging', 'shovelling coal'),
 'logs': (r'\blogs?\b|firewood|wood.*(drop|pile|stack|throw|block|plank|hit|knock)|plank|lumber|kindling', 'wooden logs dropped on a pile'),
 'valve': (r'valve|lever|crank|ratchet|winch|wheel.*(turn|squeak)|handle', 'a metal valve wheel turning and squeaking'),
 'static': (r'static|radio.*(nois|wave|tun)|short.?wave|white.?noise|record.*(noise|crackl|static)|interference|hiss', 'radio static between stations'),
 'click': (r'flashlight|(button|switch|toggle).*(click|press)|click.*(button|switch)', 'a flashlight switch click'),
 'wind': (r'wind.*(tree|forest|howl|pine)|howl|\bwind\d*\b', 'wind blowing through pine trees at night'),
 'night': (r'(night|forest|woods).*(ambien|atmos|quiet|amb)|quiet.*(forest|night)|woods', 'a quiet forest at night'),
 'twig': (r'twig|branch|stick.*(snap|break)|snap.*(stick|wood)|wood.*(crack|snap|break)', 'a twig snapping in the forest'),
 'drip': (r'drip|water.?drop|drops', 'single water drops falling'),
 'owl': (r'\bowl\b|hibou|fox\b|deer|wolf|wolves|howl', 'an owl hooting at night'),
 'gravel': (r'gravel|ballast|stones|shingle|rocky', 'footsteps on gravel'),
 'wood_floor': (r'(foot|step|walk).*(wood|dock|deck|stage|hardwood|floor)|(boot).*(wood)', 'boots walking on wooden floor boards'),
 'forest_step': (r'(foot|step|walk|run|jog).*(forest|leaves|undergrowth|grass|dirt|moss|mud)|landing_forest|forestwalk', 'footsteps on forest floor'),
 'metal_step': (r'(foot|step|walk).*metal|metal.*(foot|step|stair)', 'footsteps on a metal floor'),
 'snow_step': (r'snow|sn[öo]\b', 'footsteps crunching in snow'),
 'breath': (r'breath|pant(ing|s)?\b|gasp|exhale|inhale|sigh', 'frightened heavy breathing'),
 'cloth': (r'cloth|jacket|fabric|coat|rustl', 'jacket fabric rustling'),
 'axe': (r'\baxe|chopp?(ing)? ?(wood|kindling)|wood.*chop|hatchet', 'chopping wood with an axe'),
 'swing': (r'swing|whoosh|swish|swoosh', 'a quick whoosh of an axe swing'),
 'thud': (r'thud|body.?fall|flesh|meat|body.*(hit|drop|impact)|punch|heavy.*(impact|hit)', 'a dull heavy body thud'),
 'scratch': (r'scratch|scrap(e|ing)|nails?\b|claw', 'fingernails scratching on metal'),
 'crawl': (r'(hand|palm|slap|tap|knock|bang).*(metal|roof|door|wood|wall|window|glass)|knock', 'hands slapping and knocking on a metal roof'),
 'whisper': (r'whisper|murmur|mumbl|moan', 'people whispering behind a wall'),
 'punch': (r'stapler|staple|hole.?punch|stamp|typewriter|ticket|shutter', 'a mechanical ticket punch click'),
 'piano': (r'piano.*(old|detun|upright|out of tune|note|single|low|key)|(old|detun|broken|upright).*piano', 'a detuned old upright piano'),
 'horror': (r'horror|creepy|scary|eerie|drone|ominous|ghost|haunt', 'a deep ominous drone'),
 'match': (r'match(es)?\b|lighter|zippo', 'striking a match'),
 'clock': (r'clock|pocket.?watch|ticking', 'an old clock ticking'),
 'boil': (r'boil|kettle|bubbl', 'water boiling inside a big kettle'),
 'chain': (r'chain', 'heavy chain rattling'),
 'door': (r'(wood|slid|old|train|heavy).*door|door.*(slid|wood|old|creak|slam)', 'an old wooden sliding train door'),
 'bird': (r'dawn|morning.*bird|bird.*morning|spring.*bird', 'birds singing at dawn'),
 'glass': (r'glass.*(break|smash|shatter|crack)|(break|smash|shatter).*glass|window.*(break|smash)', 'a window breaking'),
 'nailgun': (r'nail.?gun|pneumatic|staple.?gun|hammer', 'a nail gun firing'),
}


def cands():
    Z = json.load(open(f'{D}/cc0.json'))
    out = {}
    for k, (rx, _) in W.items():
        R = re.compile(rx, re.I)
        s = []
        for i, v in Z.items():
            n = 3 * bool(R.search(v['title'])) + bool(R.search(' '.join(v['tags']))) + .5 * bool(R.search(v['description'][:200]))
            if n:
                s.append((n, i))
        s.sort(key=lambda q: -q[0])
        out[k] = [i for _, i in s[:70]]
    return Z, out


def get():
    os.makedirs(f'{D}/w', exist_ok=True)
    def meta(s):
        return json.load(urllib.request.urlopen(HF + f'metadata/{s}_clips_info_FSD50K.json'))
    Z = {}
    for s in ('dev', 'eval'):
        for k, v in meta(s).items():
            if 'publicdomain/zero' in v['license']:
                Z[k] = dict(v, split=s)
    json.dump(Z, open(f'{D}/cc0.json', 'w'))
    _, c = cands()
    ids = sorted({i for v in c.values() for i in v})
    def one(i):
        p = f'{D}/w/{i}.wav'
        if not os.path.exists(p):
            for _ in range(3):
                try:
                    urllib.request.urlretrieve(HF + f"clips/{Z[i]['split']}/{i}.wav", p + '.t')
                    os.rename(p + '.t', p)
                    return 0
                except Exception as e:
                    err = e
            print('нет', i, err)
    with ThreadPoolExecutor(24) as p:
        list(p.map(one, ids))
    print(len(Z), 'клипов CC0, скачано', len(os.listdir(f'{D}/w')))


def embed(part, of):
    import torch, soundfile as sf
    from scipy.signal import resample_poly
    from transformers import ClapModel, ClapProcessor
    torch.set_num_threads(1)
    m = 'laion/larger_clap_general'
    M, P = ClapModel.from_pretrained(m).eval(), ClapProcessor.from_pretrained(m)
    ids = sorted(f[:-4] for f in os.listdir(f'{D}/w') if f.endswith('.wav'))[part::of]
    os.makedirs(f'{D}/e', exist_ok=True)
    pick = lambda o: o if torch.is_tensor(o) else o.pooler_output
    with torch.inference_mode():
        if part == 0:
            T = pick(M.get_text_features(**P(text=['This is a sound of ' + v[1] for v in W.values()], return_tensors='pt', padding=True)))
            np.save(f'{D}/text.npy', T.numpy())
        for i in ids:
            if os.path.exists(f'{D}/e/{i}.npy'):
                continue
            x, s = sf.read(f'{D}/w/{i}.wav')
            x = x if x.ndim == 1 else x.mean(1)
            x = resample_poly(x[:s * 10], 160, 147).astype(np.float32)
            q = P(audio=x, sampling_rate=48000, return_tensors='pt')
            np.save(f'{D}/e/{i}.npy', pick(M.get_audio_features(**{k: v for k, v in q.items() if k in ('input_features', 'is_longer')}))[0].numpy())


def rank(top=12, out=None):
    import soundfile as sf
    Z, c = cands()
    T = np.load(f'{D}/text.npy')
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    for j, k in enumerate(W):
        r = []
        for i in c[k]:
            p = f'{D}/e/{i}.npy'
            if os.path.exists(p):
                e = np.load(p)
                r.append((float(T[j] @ e / np.linalg.norm(e)), i))
        r.sort(reverse=True)
        print('##', k)
        for s, i in r[:top]:
            if out:
                shutil.copy(f'{D}/w/{i}.wav', out)
            x, sr = sf.read(f'{D}/w/{i}.wav')
            n = max(sr // 20, 1)
            e = np.sqrt(np.add.reduceat(x * x, np.arange(0, len(x), n)) / n) + 1e-7
            print(f"{s:.2f} {i:7} {len(x) / sr:5.1f}с пик {20 * np.log10(np.abs(x).max() + 1e-7):4.0f} фон {20 * np.log10(np.quantile(e, .1)):4.0f}  {Z[i]['title'][:52]}")


if __name__ == '__main__':
    a = sys.argv[1]
    get() if a == 'get' else rank(int(sys.argv[2]) if len(sys.argv) > 2 else 12, sys.argv[3] if len(sys.argv) > 3 else None) if a == 'rank' else embed(*map(int, sys.argv[2].split('/')))
