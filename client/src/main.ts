/** Сборка целого. Пока каркас: одна сцена, чтобы было видно, что всё собирается. */
import { Color, PerspectiveCamera, Scene, WebGLRenderer } from 'three';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const scene = new Scene();
scene.background = new Color('#102d2b');
const camera = new PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300);
renderer.setSize(innerWidth, innerHeight, false);
renderer.render(scene, camera);
document.documentElement.dataset.ready = '1';
