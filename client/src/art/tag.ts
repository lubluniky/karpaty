/** Бирка на ручке чемодана: бумага на бечёвке, две размытые строки. По ней он отличается от остальных. */
import { BufferGeometry, CanvasTexture, CatmullRomCurve3, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TubeGeometry, Vector3 } from 'three';

const W = 0.13, H = 0.19;
let paper: MeshStandardMaterial | null = null, cord: MeshStandardMaterial | null = null, sheet: BufferGeometry | null = null, string: BufferGeometry | null = null;
function draw(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 192; const g = c.getContext('2d')!;
  g.fillStyle = '#d9c9a2'; g.fillRect(0, 0, 128, 192); g.strokeStyle = '#7d6440'; g.lineWidth = 4; g.strokeRect(7, 7, 114, 178);
  g.fillStyle = '#4a3820'; g.beginPath(); g.arc(64, 24, 8, 0, 7); g.fill();
  // Два имени смыло: чернила потекли вниз, прочесть нельзя.
  for (const [y, w] of [[74, 82], [122, 70]] as const) for (let i = 0; i < 9; i++) { const x = 22 + i * w / 9; g.fillStyle = `rgba(38,44,84,${0.62 - (i % 3) * 0.13})`; g.fillRect(x, y + (i * 5) % 7, w / 12, 13); g.fillStyle = 'rgba(38,44,84,0.16)'; g.fillRect(x, y + 12, w / 11, 14 + (i * 7) % 17); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}
/** top — верх ручки, front — передняя стенка чемодана (+z). */
export function createTag(top: number, front: number): Group {
  paper ??= new MeshStandardMaterial({ name: 'tag', map: draw(), roughness: 0.9, side: DoubleSide }); cord ??= new MeshStandardMaterial({ name: 'cord', color: 0x8a7350, roughness: 1 });
  sheet ??= new PlaneGeometry(W, H).translate(0, -H / 2 + 0.024, 0);
  string ??= new TubeGeometry(new CatmullRomCurve3([new Vector3(0, top - 0.012, -0.012), new Vector3(0.012, top + 0.004, 0.012), new Vector3(0.03, top - 0.07, front + 0.012), new Vector3(0.045, top - 0.15, front + 0.016)]), 14, 0.0035, 5);
  const o = new Group(), p = new Mesh(sheet, paper); p.position.set(0.045, top - 0.15, front + 0.018); p.rotation.set(-0.09, 0, 0.13); p.castShadow = p.receiveShadow = true; o.add(new Mesh(string, cord), p); return o;
}
