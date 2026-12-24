// Pruebas del vocabulario contra el temario oficial HSK 3.0 (niveles 1 y 2).
// Fixture: tests/fixtures/hsk30-niveles-1-2.json, tomado de
// https://github.com/itsyujay/hsk3-vocabulary (CC BY 4.0).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(
  fs.readFileSync(path.join(root, 'vocab.js'), 'utf8') +
  '\n;this.VOCAB = VOCAB; this.UNIDADES = UNIDADES; this.HSK30 = HSK30; this.unitWords = unitWords; this.nivelRuta = nivelRuta;',
  ctx, { filename: 'vocab.js' }
);
const { VOCAB, UNIDADES, HSK30, unitWords, nivelRuta } = ctx;
const temario = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'hsk30-niveles-1-2.json'), 'utf8'));

const nivel = lv => VOCAB.filter(w => w.hsk === lv);
const unicos = arr => new Set(arr.map(w => w.hanzi));
// los arrays creados dentro de vm son de otro realm: se comparan por longitud/contenido
const vacio = (arr, msg) => assert.equal(arr.length, 0, (msg || 'esperaba lista vacía') + ': ' + JSON.stringify([...arr]));

test('el fixture del temario tiene 300 palabras de HSK1 y 200 de HSK2', () => {
  assert.equal(temario.words.filter(w => w.level === 1).length, 300);
  assert.equal(temario.words.filter(w => w.level === 2).length, 200);
  assert.deepEqual({ ...HSK30.temario }, { 1: 300, 2: 200 });
  assert.deepEqual({ ...HSK30.acumulado }, { 1: 300, 2: 500 });
});

test('HSK1 tiene exactamente las 300 palabras únicas del temario', () => {
  const app = unicos(nivel(1));
  const oficial = new Set(temario.words.filter(w => w.level === 1).map(w => w.hanzi));
  assert.equal(app.size, 300);
  assert.equal(nivel(1).length, 300, 'sin tarjetas repetidas en HSK1');
  vacio([...oficial].filter(h => !app.has(h)), 'faltan palabras de HSK1');
  vacio([...app].filter(h => !oficial.has(h)), 'sobran palabras en HSK1');
});

test('HSK2 cubre las 200 entradas nuevas del temario (500 acumuladas)', () => {
  const todas = new Set(VOCAB.map(w => w.hanzi));
  const l2 = temario.words.filter(w => w.level === 2);
  const faltan = l2.filter(w => !todas.has(w.hanzi)).map(w => w.hanzi);
  vacio(faltan, 'faltan palabras de HSK2');
  // Cada palabra de HSK2 en la app está en el nivel 2 del temario
  const oficial2 = new Set(l2.map(w => w.hanzi));
  vacio(nivel(2).map(w => w.hanzi).filter(h => !oficial2.has(h)));
  // 200 entradas = 197 tarjetas: 过 y 花 traen dos acepciones cada uno; 点 (pedir) ya es tarjeta de HSK1
  const acepcionesExtra = l2.length - new Set(l2.map(w => w.hanzi)).size;
  const yaEnHsk1 = [...oficial2].filter(h => nivel(1).some(w => w.hanzi === h)).length;
  assert.equal(nivel(2).length, 200 - acepcionesExtra - yaEnHsk1);
  assert.equal(unicos(nivel(2)).size, nivel(2).length, 'sin tarjetas repetidas en HSK2');
  // Acumulado del temario: 500 entradas cubiertas
  const cubiertas = temario.words.filter(w => todas.has(w.hanzi)).length;
  assert.equal(cubiertas, 500);
});

test('ningún hanzi se repite en todo el vocabulario (es la clave del progreso guardado)', () => {
  assert.equal(unicos(VOCAB).size, VOCAB.length);
});

test('las 150 palabras originales siguen presentes (no se pierde progreso)', () => {
  const originales = ['一', '你好', '谢谢', '我', '爸爸', '水', '学校', '是', '好', '今天', '什么', '人',
    '学习', '工作', '考试', '音乐', '西班牙', '唱歌', '打篮球', '红', '白', '黑', '分钟', '狗'];
  const todas = new Set(VOCAB.map(w => w.hanzi));
  for (const h of originales) assert.ok(todas.has(h), 'falta ' + h);
});

test('las palabras fuera de HSK 1–2 llevan su nivel real o "extra"', () => {
  const niveles = new Map();
  for (const w of VOCAB) if (nivelRuta(w) === 'extra') niveles.set(w.hanzi, w.hsk);
  assert.equal(niveles.get('音乐'), 3);
  assert.equal(niveles.get('红'), 5);
  assert.equal(niveles.get('西班牙'), 'extra');
  for (const v of niveles.values()) assert.ok(v === 'extra' || (Number.isInteger(v) && v >= 3), 'nivel inválido ' + v);
});

test('cada palabra tiene pinyin con tono, significado y categoría', () => {
  const tono = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/;
  for (const w of VOCAB) {
    assert.ok(w.hanzi && w.hanzi.trim(), 'hanzi vacío');
    assert.ok(w.pinyin && w.pinyin.trim(), 'sin pinyin: ' + w.hanzi);
    assert.ok(w.es && w.es.trim(), 'sin significado: ' + w.hanzi);
    assert.ok(w.cat, 'sin categoría: ' + w.hanzi);
    // palabras sólo en tono neutro (partículas) son la excepción
    if (!/^(ba|de|le|ma|ne|men|a|zhe|guo)$/.test(w.pinyin)) assert.match(w.pinyin, tono, 'pinyin sin tono: ' + w.hanzi);
  }
});

test('ningún significado se repite (las opciones del quiz no son ambiguas)', () => {
  const vistos = new Map();
  for (const w of VOCAB) {
    assert.ok(!vistos.has(w.es), `"${w.es}" repetido en ${vistos.get(w.es)} y ${w.hanzi}`);
    vistos.set(w.es, w.hanzi);
  }
});

test('la ruta no cuenta palabras dos veces: cada palabra está en una sola unidad', () => {
  const conteo = new Map();
  for (const u of UNIDADES) for (const w of unitWords(u.id)) conteo.set(w.hanzi, (conteo.get(w.hanzi) || 0) + 1);
  const sinUnidad = VOCAB.filter(w => !conteo.has(w.hanzi)).map(w => w.hanzi);
  const repetidas = [...conteo].filter(([, n]) => n > 1).map(([h]) => h);
  vacio(sinUnidad);
  vacio(repetidas);
  const total = UNIDADES.reduce((s, u) => s + unitWords(u.id).length, 0);
  assert.equal(total, VOCAB.length);
});

test('las unidades HSK1 suman 300 palabras y las HSK2 suman el resto del nivel 2', () => {
  const suma = lv => UNIDADES.filter(u => u.hsk === lv).reduce((s, u) => s + unitWords(u.id).length, 0);
  assert.equal(suma(1), 300);
  assert.equal(suma(2), nivel(2).length);
  for (const u of UNIDADES) assert.ok(unitWords(u.id).length >= 4, `unidad ${u.id} con menos de 4 palabras`);
});

test('se conservan los id de las unidades antiguas (progreso de la ruta)', () => {
  const ids = UNIDADES.map(u => u.id);
  for (const id of ['saludos', 'numeros', 'familia', 'comida', 'escuela', 'verbos', 'describe', 'hsk2']) {
    assert.ok(ids.includes(id), 'falta unidad ' + id);
  }
  assert.equal(new Set(ids).size, ids.length);
});
