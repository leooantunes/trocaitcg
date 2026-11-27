/**
 * Controla o app no emulador/aparelho Android via adb, para o roteiro de QA.
 * Um comando por chamada; a saída é texto curto para quem está dirigindo ler.
 *
 *   node scripts/qa/android.mjs setup                → confere adb, desliga animações, liga porta do Metro
 *   node scripts/qa/android.mjs open [--reload]      → abre o app (Expo Go por padrão; QA_APP=dev para dev build)
 *   node scripts/qa/android.mjs screen [nome]        → captura de tela em .qa/shots + lista do que está na tela
 *   node scripts/qa/android.mjs tap "<texto>" [n]    → toca no elemento com esse texto/rótulo (n = qual, se repetir)
 *   node scripts/qa/android.mjs tapxy <x> <y>        → toca na coordenada (pixels reais da tela)
 *   node scripts/qa/android.mjs longpress "<texto>"  → toque longo
 *   node scripts/qa/android.mjs type "<texto>"       → digita no campo focado
 *   node scripts/qa/android.mjs clear                → apaga o campo focado
 *   node scripts/qa/android.mjs key back|enter|home|tab
 *   node scripts/qa/android.mjs scroll down|up
 *   node scripts/qa/android.mjs wait "<texto>" [s]   → espera o texto aparecer (padrão 15 s)
 *   node scripts/qa/android.mjs mark                 → zera o log (antes de cada bloco do roteiro)
 *   node scripts/qa/android.mjs logs                 → crashes e erros JS desde o último mark
 *   node scripts/qa/android.mjs net off|on           → derruba/volta wi-fi e dados
 *   node scripts/qa/android.mjs font <escala>        → tamanho da fonte do sistema (1 = normal, 1.3 = grande)
 *   node scripts/qa/android.mjs rotate on|off        → força paisagem / volta retrato
 *   node scripts/qa/android.mjs kill                 → mata o processo do app (simula o sistema matando em 2º plano)
 *   node scripts/qa/android.mjs perm revoke|grant notif → permissão de notificação
 *   node scripts/qa/android.mjs restore              → volta animações, fonte, rede e rotação ao normal
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PKG = process.env.QA_APP === 'dev' ? 'com.sidequeststudio.trocaitcg' : 'host.exp.exponent';
const APP_URL = process.env.QA_APP === 'dev' ? 'trocaitcg://' : `exp://127.0.0.1:${process.env.QA_PORT ?? 8081}`;
const SHOTS = '.qa/shots';

function findAdb() {
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? (process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android', 'Sdk'));
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const p = sdk && join(sdk, 'platform-tools', exe);
  return p && existsSync(p) ? p : 'adb';
}
const ADB = findAdb();

function adb(args, opts = {}) {
  return execFileSync(ADB, args, { encoding: opts.binary ? 'buffer' : 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: opts.timeout ?? 60000 });
}
const shell = (...a) => adb(['shell', ...a]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- leitura da tela ----------
function decode(s) {
  return s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#10;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
}

async function dump() {
  let last = '';
  for (let i = 0; i < 4; i++) {
    try {
      const xml = adb(['exec-out', 'uiautomator', 'dump', '/dev/tty'], { timeout: 30000 });
      if (xml.includes('<hierarchy')) return xml.slice(xml.indexOf('<?xml'), xml.lastIndexOf('</hierarchy>') + 12);
      last = xml.trim();
    } catch (e) {
      last = String(e.message ?? e);
    }
    await sleep(800);
  }
  throw new Error(
    `não consegui ler a tela (${last.slice(0, 120)}). Se for "could not get idle state", rode \`setup\` (desliga animações) e tente de novo.`,
  );
}

function nodes(xml) {
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*?)\/?>/g)) {
    const attr = (k) => decode(m[1].match(new RegExp(`\\b${k}="([^"]*)"`))?.[1] ?? '');
    const b = attr('bounds').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (!b) continue;
    const [x1, y1, x2, y2] = b.slice(1).map(Number);
    if (x2 <= x1 || y2 <= y1) continue;
    out.push({
      text: attr('text'),
      desc: attr('content-desc'),
      hint: attr('hint'),
      cls: attr('class').split('.').pop(),
      pkg: attr('package'),
      clickable: attr('clickable') === 'true',
      focused: attr('focused') === 'true',
      enabled: attr('enabled') === 'true',
      x: Math.round((x1 + x2) / 2),
      y: Math.round((y1 + y2) / 2),
      w: x2 - x1,
      h: y2 - y1,
    });
  }
  return out;
}

const label = (n) => n.text || n.desc || n.hint;
const norm = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

function find(all, query, nth = 1) {
  const q = norm(query);
  const fields = (n) => [n.text, n.desc, n.hint].filter(Boolean).map(norm);
  let hits = all.filter((n) => fields(n).some((f) => f === q));
  if (!hits.length) hits = all.filter((n) => fields(n).some((f) => f.includes(q)));
  // Prefere o elemento tocável mais interno (rótulos acessíveis repetem o texto no pai).
  hits.sort((a, b) => a.w * a.h - b.w * b.h);
  const seen = new Set();
  hits = hits.filter((n) => {
    const k = `${n.x},${n.y}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  // Tocáveis primeiro (ex.: a aba "Perfil" antes do título "Perfil"), depois de cima para baixo.
  hits.sort((a, b) => Number(b.clickable) - Number(a.clickable) || a.y - b.y || a.x - b.x);
  return { hit: hits[nth - 1], count: hits.length };
}

function describe(all) {
  const lines = [];
  const seen = new Set();
  for (const n of all) {
    const l = label(n);
    if (!l) continue;
    const key = `${l}@${Math.round(n.y / 20)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const tags = [n.cls === 'EditText' ? 'campo' : '', n.clickable ? 'tocável' : '', n.focused ? 'focado' : '', n.enabled ? '' : 'desabilitado']
      .filter(Boolean)
      .join(',');
    const extra = n.text && n.desc && n.desc !== n.text ? ` [rótulo: ${n.desc}]` : '';
    lines.push(`  ${String(n.y).padStart(4)}  ${l.slice(0, 90)}${extra}${tags ? `  (${tags})` : ''}`);
  }
  return lines.join('\n');
}

// ---------- comandos ----------
const [cmd, ...rest] = process.argv.slice(2);

const commands = {
  async setup() {
    const devs = adb(['devices']).trim().split('\n').slice(1).filter((l) => l.includes('\tdevice'));
    if (!devs.length) throw new Error('nenhum emulador/aparelho conectado (abra o emulador no Android Studio ou plugue o celular)');
    for (const s of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) shell('settings', 'put', 'global', s, '0');
    try {
      adb(['reverse', `tcp:${process.env.QA_PORT ?? 8081}`, `tcp:${process.env.QA_PORT ?? 8081}`]);
    } catch {}
    // O Reanimated só lê "reduzir movimento" ao iniciar: reabre o app para as animações contínuas pararem.
    shell('am', 'force-stop', PKG);
    shell('am', 'start', '-a', 'android.intent.action.VIEW', '-d', APP_URL);
    const ver = shell('getprop', 'ro.build.version.release').trim();
    const size = shell('wm', 'size').trim().split(':').pop().trim();
    console.log(`ok: ${devs[0].split('\t')[0]} · Android ${ver} · tela ${size} · animações desligadas · app ${PKG} reaberto (aguarde com \`wait\`)`);
  },

  async open() {
    if (rest.includes('--reload')) shell('am', 'force-stop', PKG);
    shell('am', 'start', '-a', 'android.intent.action.VIEW', '-d', APP_URL);
    console.log(`abrindo ${APP_URL} (aguarde o bundle; use \`wait\` com um texto da primeira tela)`);
  },

  async screen() {
    const name = (rest[0] ?? 'tela').replace(/[^\w.-]+/g, '-');
    mkdirSync(SHOTS, { recursive: true });
    const file = join(SHOTS, `${new Date().toISOString().replace(/[:.]/g, '-').slice(11, 19)}-${name}.png`);
    writeFileSync(file, adb(['exec-out', 'screencap', '-p'], { binary: true }));
    const all = nodes(await dump());
    const fg = all.find((n) => n.pkg)?.pkg;
    console.log(`captura: ${file}`);
    if (fg && fg !== PKG) console.log(`ATENÇÃO: o app em primeiro plano é ${fg}, não ${PKG} (o app fechou ou crashou?)`);
    console.log(`na tela (y = altura em pixels):\n${describe(all)}`);
  },

  async tap() {
    const [query, nth] = rest;
    const { hit, count } = find(nodes(await dump()), query, Number(nth ?? 1));
    if (!hit) throw new Error(`"${query}" não está na tela${count ? ` (só há ${count} ocorrência(s))` : ''}`);
    shell('input', 'tap', String(hit.x), String(hit.y));
    console.log(`tocou "${label(hit)}" em ${hit.x},${hit.y}${count > 1 ? ` (${count} ocorrências; use o 2º argumento para escolher)` : ''}`);
  },

  async longpress() {
    const { hit } = find(nodes(await dump()), rest[0]);
    if (!hit) throw new Error(`"${rest[0]}" não está na tela`);
    shell('input', 'swipe', String(hit.x), String(hit.y), String(hit.x), String(hit.y), '900');
    console.log(`toque longo em "${label(hit)}"`);
  },

  async tapxy() {
    shell('input', 'tap', rest[0], rest[1]);
    console.log(`tocou ${rest[0]},${rest[1]}`);
  },

  async type() {
    // `input text` não aceita espaço nem alguns símbolos crus: espaço vira %s e o resto é escapado.
    const text = rest.join(' ');
    for (const chunk of text.match(/.{1,40}/gsu) ?? []) {
      const escaped = chunk.replace(/([\\'"`$&|;<>()*?!#~{}[\]])/g, '\\$1').replace(/ /g, '%s');
      shell('input', 'text', `'${escaped}'`);
    }
    if (/[^\x20-\x7e]/.test(text)) console.log('aviso: `input text` do adb não digita acentos/emoji; confira na captura.');
    console.log(`digitou ${text.length} caracteres`);
  },

  async clear() {
    shell('input', 'keyevent', 'KEYCODE_MOVE_END');
    shell('input', 'keyevent', ...Array(60).fill('KEYCODE_DEL'));
    console.log('campo apagado');
  },

  async key() {
    const map = { back: 'KEYCODE_BACK', enter: 'KEYCODE_ENTER', home: 'KEYCODE_HOME', tab: 'KEYCODE_TAB' };
    shell('input', 'keyevent', map[rest[0]] ?? rest[0]);
    console.log(`tecla ${rest[0]}`);
  },

  async scroll() {
    const size = shell('wm', 'size').trim().split(':').pop().trim().split('x').map(Number);
    const [w, h] = size;
    const [from, to] = rest[0] === 'up' ? [0.3, 0.75] : [0.75, 0.3];
    shell('input', 'swipe', String(w / 2), String(Math.round(h * from)), String(w / 2), String(Math.round(h * to)), '350');
    console.log(`rolou para ${rest[0] ?? 'down'}`);
  },

  async wait() {
    const [query, secs] = rest;
    const end = Date.now() + Number(secs ?? 15) * 1000;
    while (Date.now() < end) {
      try {
        if (find(nodes(await dump()), query).hit) return console.log(`"${query}" apareceu`);
      } catch {}
      await sleep(1000);
    }
    throw new Error(`"${query}" não apareceu em ${secs ?? 15}s — rode \`screen\` para ver o que está na tela`);
  },

  async mark() {
    adb(['logcat', '-c']);
    console.log('log zerado');
  },

  async logs() {
    const out = adb(['logcat', '-d', '-v', 'brief', 'AndroidRuntime:E', 'ReactNativeJS:W', 'ReactNative:E', 'Expo:E', '*:S']);
    const lines = out.split('\n').filter((l) => l.trim() && !l.startsWith('---------'));
    const fatal = lines.filter((l) => /FATAL EXCEPTION|AndroidRuntime/.test(l));
    const jsErr = lines.filter((l) => /^E\/ReactNativeJS/.test(l));
    const jsWarn = lines.filter((l) => /^W\/ReactNativeJS/.test(l));
    console.log(`crash nativo: ${fatal.length ? 'SIM' : 'não'} · erros JS: ${jsErr.length} · avisos JS: ${jsWarn.length}`);
    for (const l of [...fatal, ...jsErr].slice(0, 40)) console.log(`  ${l.slice(0, 300)}`);
    if (jsWarn.length) for (const l of jsWarn.slice(0, 10)) console.log(`  ${l.slice(0, 200)}`);
  },

  async net() {
    const v = rest[0] === 'off' ? 'disable' : 'enable';
    shell('svc', 'wifi', v);
    shell('svc', 'data', v);
    console.log(`rede ${rest[0]}`);
  },

  async font() {
    shell('settings', 'put', 'system', 'font_scale', rest[0] ?? '1');
    console.log(`fonte do sistema ${rest[0] ?? '1'}×`);
  },

  async rotate() {
    shell('settings', 'put', 'system', 'accelerometer_rotation', '0');
    shell('settings', 'put', 'system', 'user_rotation', rest[0] === 'on' ? '1' : '0');
    console.log(rest[0] === 'on' ? 'paisagem forçada' : 'retrato');
  },

  async kill() {
    shell('am', 'kill', PKG);
    shell('am', 'force-stop', PKG);
    console.log(`processo de ${PKG} encerrado`);
  },

  async perm() {
    const [action] = rest;
    shell('pm', action === 'grant' ? 'grant' : 'revoke', PKG, 'android.permission.POST_NOTIFICATIONS');
    console.log(`notificação: ${action}`);
  },

  async restore() {
    for (const s of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) shell('settings', 'put', 'global', s, '1');
    shell('settings', 'put', 'system', 'font_scale', '1');
    shell('settings', 'put', 'system', 'user_rotation', '0');
    shell('svc', 'wifi', 'enable');
    shell('svc', 'data', 'enable');
    console.log('emulador de volta ao normal (animações, fonte, rotação, rede)');
  },
};

if (!commands[cmd]) {
  console.log('comandos: ' + Object.keys(commands).join(', ') + '\nveja o topo de scripts/qa/android.mjs');
  process.exit(cmd ? 1 : 0);
}
try {
  await commands[cmd]();
} catch (e) {
  console.error(`✗ ${e instanceof Error ? e.message : e}`);
  process.exit(1);
}
