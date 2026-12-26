// Genera static/vendor/three-dudo.min.js: un ES module minificado solo con las
// piezas de Three.js que usa la mesa 3D (static/table3d.js).
// Uso: npm install && npm run build:three
//
// Si table3d.js empieza a usar otra clase de Three.js, agrégala a EXPORTS y
// vuelve a generar el archivo.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const EXPORTS = [
  'WebGLRenderer', 'Scene', 'PerspectiveCamera', 'Group', 'Mesh',
  'HemisphereLight', 'DirectionalLight',
  'BoxGeometry', 'CircleGeometry', 'CylinderGeometry', 'LatheGeometry',
  'PlaneGeometry', 'TubeGeometry', 'CatmullRomCurve3',
  'MeshBasicMaterial', 'MeshLambertMaterial', 'MeshPhongMaterial',
  'CanvasTexture', 'SRGBColorSpace', 'DoubleSide',
  'Vector2', 'Vector3', 'Quaternion', 'Euler', 'Raycaster', 'Plane',
];

const version = JSON.parse(readFileSync('node_modules/three/package.json', 'utf8')).version;

await build({
  stdin: {
    contents: `export { ${EXPORTS.join(', ')} } from 'three';`,
    resolveDir: process.cwd(),
    loader: 'js',
  },
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2020',
  legalComments: 'inline',
  banner: { js: `/* Three.js r${version.split('.')[1]} (MIT), subset para Dudo. Generado con scripts/build-three.mjs */` },
  outfile: 'static/vendor/three-dudo.min.js',
});

console.log(`static/vendor/three-dudo.min.js generado (three ${version})`);
