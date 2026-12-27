"""python look.py картинка.png id.0 id.1 …  →  лист: волна и спектрограмма каждого звука."""
import sys, os, glob
import numpy as np, soundfile as sf
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
OUT = os.environ.get('OUT', 'out')
names = []
for a in sys.argv[2:]:
    names += sorted(glob.glob(f'{OUT}/one/{a}.wav')) or sorted(glob.glob(f'{OUT}/one/{a}.*.wav'))
c = min(4, len(names)); rows = -(-len(names) // c)
fig, ax = plt.subplots(rows * 2, c, figsize=(5.2 * c, 3.6 * rows), squeeze=False, gridspec_kw=dict(height_ratios=[1, 3] * rows))
for a in ax.flat: a.axis('off')
for k, f in enumerate(names):
    x, sr = sf.read(f)
    w, s = ax[k // c * 2][k % c], ax[k // c * 2 + 1][k % c]
    w.axis('on'); s.axis('on')
    t = np.arange(len(x)) / sr
    w.plot(t, x, lw=.4, color='#c33'); w.set_xlim(0, t[-1]); w.set_xticks([]); w.set_yticks([])
    w.set_title(f'{os.path.basename(f)[:-4]}  {len(x) / sr:.2f}s  pk {20 * np.log10(np.abs(x).max()):.0f}', fontsize=9)
    n = 512 if len(x) < sr else 2048
    P, fr, tt = matplotlib.mlab.specgram(np.pad(x, n // 2), n, sr, noverlap=n - max(n // 8, len(x) // 900))
    D = 10 * np.log10(P + 1e-14); m = D.max()
    s.pcolormesh(tt, fr, D, vmin=m - 72, vmax=m, cmap='magma', shading='nearest', rasterized=True)
    s.set_yscale('symlog', linthresh=400, linscale=.6); s.set_ylim(30, 16000)
    s.set_yticks([100, 400, 1000, 3000, 10000]); s.set_yticklabels(['.1', '.4', '1k', '3k', '10k'], fontsize=7)
plt.tight_layout(pad=.4); plt.savefig(sys.argv[1], dpi=80)
