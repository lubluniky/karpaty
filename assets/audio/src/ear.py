"""Нейросеть-слухач: что слышно в клипе. python ear.py [ast|clap] id-шаблоны…
Это не оценка красоты, а проверка, что костёр похож на костёр, а не на дождь."""
import glob, os, sys, warnings
import numpy as np, soundfile as sf, torch
from scipy.signal import resample_poly
warnings.filterwarnings('ignore')
OUT = os.environ.get('OUT', 'out')
torch.set_num_threads(int(os.environ.get('TH', 1)))
PROMPTS = """a crackling campfire|a fire igniting with a whoosh|water sizzling on hot coals|footsteps on grass|footsteps in dry leaves|footsteps crunching in snow|squelching footsteps in mud|footsteps on stone|footsteps on wooden boards|chopping wood with an axe|a tree falling|a pickaxe hitting rock|rocks crumbling|a twig snapping|hammering wood|wood breaking apart|a metal trap snapping|a sword swing whoosh|a punch impact|a wet splat|ice shattering|glass breaking|a man grunting in pain|a woman gasping in pain|a cute cartoon creature babbling|a cute creature giggling|a small animal squeaking|a creature purring|a person snoring|creepy whispering voices|a ghost whispering|heavy breathing|a snake hissing|a monster growling|a wooden door creaking|a tree creaking in the wind|bones cracking|water bubbling|a monster gurgling underwater|water splashing|wolves howling|wind howling in a blizzard|wind blowing through trees|a deep ominous drone|a whale singing|a sad choir|an owl hooting|crickets at night|a quiet forest at night|a swamp with frogs|ocean waves on a shore|rain falling|a thunderstorm|birds singing at dawn|soft piano music|a lullaby on a music box|a plucked folk string instrument|sad orchestral strings|tense horror music|war drums|a flute melody|a user interface click|a magical chime|white noise|static electrical noise|an electronic synthesizer beep|a laser gun|a car engine|cloth rustling|keys jingling""".split('|')


def load(f, sr):
    x, s = sf.read(f)
    x = x / (np.abs(x).max() + 1e-9) * .5
    if len(x) < s:
        x = np.concatenate([x, np.zeros(s // 4)])
        x = np.tile(x, int(np.ceil(2.5 * s / len(x))))
    x = x[:s * 10]
    return resample_poly(x, sr, s).astype(np.float32)


def main():
    mode = sys.argv[1]
    fs = []
    for a in sys.argv[2:]:
        fs += sorted(glob.glob(f'{OUT}/one/{a}.wav')) or sorted(glob.glob(f'{OUT}/one/{a}*.wav'))
    with torch.inference_mode():
        if mode == 'ast':
            from transformers import ASTForAudioClassification, AutoFeatureExtractor
            m = 'MIT/ast-finetuned-audioset-10-10-0.4593'
            M, E = ASTForAudioClassification.from_pretrained(m).eval(), AutoFeatureExtractor.from_pretrained(m)
            for f in fs:
                p = torch.sigmoid(M(**E(load(f, 16000), sampling_rate=16000, return_tensors='pt')).logits[0])
                v, k = p.topk(4)
                print(f'{os.path.basename(f)[:-4]:20}', ' | '.join(f'{M.config.id2label[int(b)]} {float(a):.2f}' for a, b in zip(v, k)), flush=True)
        else:
            from transformers import ClapModel, ClapProcessor
            m = 'laion/larger_clap_general'
            M, P = ClapModel.from_pretrained(m).eval(), ClapProcessor.from_pretrained(m)
            ex = PROMPTS
            t = P(text=['This is a sound of ' + p for p in ex], return_tensors='pt', padding=True)
            o = M.get_text_features(**t)
            T = o if torch.is_tensor(o) else o.pooler_output
            T = T / T.norm(dim=-1, keepdim=True)
            for f in fs:
                try:
                    q = P(audio=load(f, 48000), sampling_rate=48000, return_tensors='pt')
                except Exception:
                    q = P(audios=load(f, 48000), sampling_rate=48000, return_tensors='pt')
                o = M.get_audio_features(**{k: v for k, v in q.items() if k in ('input_features', 'is_longer')})
                A = o if torch.is_tensor(o) else o.pooler_output
                s = (T @ (A / A.norm(dim=-1, keepdim=True)).T)[:, 0]
                v, k = s.topk(4)
                print(f'{os.path.basename(f)[:-4]:20}', ' | '.join(f'{ex[int(b)]} {float(a):.2f}' for a, b in zip(v, k)), flush=True)


main()
