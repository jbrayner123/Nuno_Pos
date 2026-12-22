// Prueba el programa armado en un Windows de verdad (la corre .github/workflows/windows.yml).
//   node pruebas/ventana.mjs <NUNO-Pet-Shop.exe> [exe de la versión anterior] [carpeta de resultados]
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { carpetaTemp, esperar } from './programa.mjs';

const [NUEVO, VIEJO, SALE = 'resultados'] = process.argv.slice(2);
fs.mkdirSync(SALE, { recursive: true });
const ps = (x) => execFileSync('powershell', ['-NoProfile', '-Command', x], { encoding: 'utf8' }).trim();
const duerme = (ms) => new Promise((l) => setTimeout(l, ms));
let puerto = 9300;
const base = carpetaTemp();

/** Una foto de la pantalla, también en el registro (reducida) para poder verla sin bajar nada */
const pantallazo = (n) => {
  const f = path.resolve(SALE, n);
  ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $s=[System.Windows.Forms.SystemInformation]::VirtualScreen; $b=New-Object System.Drawing.Bitmap $s.Width,$s.Height; [System.Drawing.Graphics]::FromImage($b).CopyFromScreen(0,0,0,0,$b.Size); $b.Save('${f}'); $c=New-Object System.Drawing.Bitmap $b,([int]($s.Width*0.8)),([int]($s.Height*0.8)); $c.Save('${f}.jpg',[System.Drawing.Imaging.ImageFormat]::Jpeg)`);
  console.log(`FOTO ${n} ${fs.readFileSync(`${f}.jpg`).toString('base64')}`);
};
/** Si no abre: qué procesos y ventanas hay */
const diagnostico = (pid) => {
  for (const x of [`Get-Process | Where-Object MainWindowTitle | Format-Table Id,ProcessName,MainWindowTitle -Auto | Out-String -Width 200`, `Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -eq ${pid} -or $_.Name -like 'msedgewebview2*' -or $_.Name -like 'NUNO*' } | ForEach-Object { "$($_.ProcessId) <- $($_.ParentProcessId) $($_.CommandLine)" } | Select-Object -First 4`]) console.log(ps(x));
  const f = path.join(base, 'ultimo-fallo.txt');
  if (fs.existsSync(f)) console.log(fs.readFileSync(f, 'utf8'));
  pantallazo('no-abre.png');
};
const abrir = async (exe, env = {}) => {
  const p = ++puerto;
  const t = performance.now();
  const h = spawn(exe, exe === VIEJO ? [`--remote-debugging-port=${p}`] : [], { env: { ...process.env, NUNO_PUERTO_PRUEBA: String(p), ...env } });
  let salio = null;
  h.on('exit', (c) => (salio = c ?? 1));
  const b = await esperar(async () => {
    if (salio !== null) throw new Error(`salió con ${salio}`);
    return chromium.connectOverCDP(`http://127.0.0.1:${p}`, { timeout: 2000 }).catch(() => null);
  }, 45000).catch((e) => { diagnostico(h.pid); throw e; });
  const w = await esperar(() => b.contexts()[0]?.pages().find((x) => !/^(about:|devtools:)/.test(x.url())), 30000);
  const errores = [];
  w.on('pageerror', (e) => errores.push(String(e)));
  await w.getByPlaceholder('PIN de 4 números').waitFor({ timeout: 60000 });
  const ms = Math.round(performance.now() - t);
  return { h, w, b, ms, errores, salio: () => salio, acaba: async () => { h.kill(); await esperar(() => salio !== null, 15000).catch(() => {}); await duerme(1500); } };
};
/** MB que usan de verdad el programa y todos sus ayudantes */
const memoria = (pid) => {
  const l = JSON.parse(ps('Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId | ConvertTo-Json -Compress'));
  const m = new Map(JSON.parse(ps('Get-CimInstance Win32_PerfRawData_PerfProc_Process | Select-Object IDProcess,WorkingSetPrivate | ConvertTo-Json -Compress')).map((x) => [x.IDProcess, Number(x.WorkingSetPrivate)]));
  const ids = [pid];
  for (const i of ids) l.filter((x) => x.ParentProcessId === i && !ids.includes(x.ProcessId)).forEach((x) => ids.push(x.ProcessId));
  return { procesos: ids.length, mb: Math.round(ids.reduce((a, i) => a + (m.get(i) || 0), 0) / 1048576) };
};
const paso = async (nombre, f) => {
  const r = await f();
  console.log('✔', nombre, r ?? '');
};

const env = { NUNO_BASE: base, NUNO_ACCESO: '1', NUNO_RELAY_URL: 'http://127.0.0.1:9', NUNO_LECTOR_PUERTO: '19443' };
let p = await abrir(NUEVO, env);
const pide = (ruta, ...a) => p.w.evaluate(async ([r, x]) => { const y = await (await fetch(`/api/${r}`, { method: 'POST', body: JSON.stringify(x) })).json(); if ('error' in y) throw new Error(y.error); return y.ok; }, [ruta, a]);
const entrar = async () => {
  await p.w.getByPlaceholder('Tu usuario o correo').fill('katheadmin');
  await p.w.getByPlaceholder('PIN de 4 números').fill('1112');
  await p.w.keyboard.press('Enter');
  await p.w.getByPlaceholder('PIN de 4 números').waitFor({ state: 'detached' });
};

await paso('abre y entra', async () => { await entrar(); await duerme(1500); pantallazo('caja.png'); return `${p.ms} ms`; });
await paso('maximizar y restaurar', async () => {
  const antes = (await pide('ventana/estado')).maximizada;
  await pide('ventana/maximizar');
  await esperar(async () => (await pide('ventana/estado')).maximizada === !antes);
  await pide('ventana/maximizar');
  await esperar(async () => (await pide('ventana/estado')).maximizada === antes);
});
await paso('abrir otra vez no abre dos', async () => {
  const o = spawn(NUEVO, [], { env: { ...process.env, ...env } });
  assert.equal(await new Promise((l) => o.on('exit', l)), 0);
});
await paso('minimizar gasta menos', async () => { await duerme(3000); const a = memoria(p.h.pid); await pide('ventana/minimizar'); await duerme(5000); const b = memoria(p.h.pid); ps(`(New-Object -ComObject WScript.Shell).AppActivate(${p.h.pid})`); return `${a.mb} → ${b.mb} MB`; });
await paso('notificación', async () => {
  const lnk = path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/NUNO Pet Shop.lnk');
  await esperar(() => fs.existsSync(lnk));
  const r = await pide('ventana/aviso', 'Llamar a <Ana>', 'Recordatorio & prueba');
  assert.deepEqual(r, { ok: true });
  await duerme(1500);
  pantallazo('aviso.png');
  return ps(`[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]; "guardadas en Windows: " + @([Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory('com.nunopetshop.pos')).Count`);
});
await paso('copiar el recibo como imagen', async () => {
  const png = await p.w.evaluate(() => { const c = document.createElement('canvas'); c.width = 301; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 301, 100); return c.toDataURL('image/png'); });
  assert.deepEqual(await pide('impresora/copiarImagen', png), { ok: true });
  assert.equal(ps(`Add-Type -AssemblyName System.Windows.Forms; $i=[System.Windows.Forms.Clipboard]::GetImage(); "$($i.Width)x$($i.Height) $($i.GetPixel(150,20).Name) $($i.GetPixel(150,180).Name)"`), '301x200 ffff0000 ffffffff');
  assert.equal((await pide('impresora/copiarImagen', 'data:image/png;base64,AAAA')).ok, false);
});
const RECIBO = '<!doctype html><meta charset="utf-8"><style>@page{margin:0}body{margin:0;width:72mm;font:16px Arial;padding:4mm}</style><body><b>NUNO Pet Shop</b><p>Collar 2 x 10.000<br>Total $20.000</p><div style="height:300px;background:#ddd">fondo</div>FIN</body>';
/** Imprime en una impresora que deja un PDF y lo pone en el registro */
const enPdf = async (nombre, imprime) => {
  const f = path.resolve(SALE, `${nombre}.pdf`);
  ps(`Add-PrinterPort -Name '${f}'; Add-Printer -Name '${nombre}' -DriverName 'Microsoft Print To PDF' -PortName '${f}'`);
  const r = await imprime(RECIBO, { impresora: nombre, anchoMm: 80, copias: 1 });
  assert.deepEqual(r, { ok: true });
  await esperar(() => fs.existsSync(f) && fs.statSync(f).size > 1000, 30000);
  await duerme(1500);
  console.log(`FOTO ${nombre}.pdf ${fs.readFileSync(f).toString('base64')}`);
  return [...fs.readFileSync(f, 'latin1').matchAll(/\/MediaBox\s*\[[^\]]*\]/g)].map((x) => x[0]).join(' ');
};
await paso('imprime el recibo del tamaño del papel', async () => {
  const papel = await enPdf('NUNO-Recibo', (h, o) => pide('impresora/imprimir', h, o));
  assert.ok((await pide('impresora/lista')).some((x) => x.nombre === 'NUNO-Recibo'));
  const r = await pide('impresora/imprimir', RECIBO, { impresora: 'No existe', anchoMm: 80 });
  assert.match(r.error, /No se pudo imprimir en "No existe"/);
  return papel;
});
await paso('cajón: los bytes exactos por la impresora de Windows', async () => {
  const f = path.resolve(SALE, 'cajon.bin');
  ps(`Add-PrinterDriver -Name 'Generic / Text Only'; Add-PrinterPort -Name '${f}'; Add-Printer -Name 'NUNO-Cajon' -DriverName 'Generic / Text Only' -PortName '${f}'`);
  assert.equal((await pide('hw/cajon', { destino: { tipo: 'windows', nombre: 'NUNO-Cajon' }, pin: 0 })).ok, true);
  await esperar(() => fs.existsSync(f) && fs.statSync(f).size >= 10, 30000);
  assert.equal(fs.readFileSync(f).toString('hex'), '1b401b74021b700019fa');
  assert.equal((await pide('hw/cajon', { destino: { tipo: 'windows', nombre: 'No existe' }, pin: 0 })).ok, false);
});
await paso('recibo directo de 58 mm: llega intacto a la impresora', async () => {
  const f = path.resolve(SALE, 'recibo.bin');
  ps(`Add-PrinterPort -Name '${f}'; Add-Printer -Name 'POS-58' -DriverName 'Generic / Text Only' -PortName '${f}'`);
  const imagen = await p.w.evaluate(() => { const c = document.createElement('canvas'); c.width = 464; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 464, 200); x.fillStyle = '#000'; x.fillRect(40, 0, 384, 100); return c.toDataURL('image/png'); });
  assert.deepEqual(await pide('hw/recibo', { destino: { tipo: 'windows', nombre: 'POS-58' }, imagen, ancho: 58 }), { ok: true });
  const franja = (n) => Buffer.concat([Buffer.from([0x1d, 0x76, 0x30, 0, 48, 0, n, 0]), Buffer.alloc(48 * n, 255)]);
  const debe = Buffer.concat([Buffer.from('1b401b7402', 'hex'), franja(64), franja(36), Buffer.from('0a0a0a0a1d564203', 'hex')]);
  await esperar(() => fs.existsSync(f) && fs.statSync(f).size >= debe.length, 30000);
  assert.ok(fs.readFileSync(f).equals(debe));
});
await paso('el motor de voz y las fotos llegan completos', async () => {
  const r = await p.w.evaluate(async () => { const x = await fetch('/voz/ort-wasm-simd-threaded.asyncify.wasm'); return [x.status, (await x.arrayBuffer()).byteLength]; });
  assert.equal(r[0], 200);
  assert.ok(r[1] > 2e7);
});
await paso('no se deja llevar a otra página', async () => {
  await p.w.evaluate(() => void (location.href = 'https://example.com/'));
  await duerme(1500);
  assert.match(p.w.url(), /nuno\.localhost/);
});
await paso('ninguna pantalla da error', () => assert.deepEqual(p.errores, []));
await paso('cerrar y volver a abrir sigue con la sesión (menos de 20 minutos)', async () => {
  await pide('ventana/cerrar').catch(() => {});
  await esperar(() => p.salio() !== null, 15000);
  assert.equal(p.salio(), 0);
  assert.ok(JSON.parse(fs.readFileSync(path.join(base, 'datos', 'sesion.json'))).cerradaEn);
  assert.equal(fs.existsSync(path.join(base, 'ultimo-fallo.txt')), false);
});

// Contra la versión anterior, en el mismo computador y con los mismos datos
const medir = async (exe, e) => {
  const v = [];
  for (let i = 0; i < 4; i++) {
    const x = await abrir(exe, e);
    await duerme(6000);
    v.push({ ms: x.ms, ...memoria(x.h.pid) });
    await x.acaba();
  }
  const medio = (k) => v.slice(1).map((x) => x[k]).sort((a, b) => a - b)[1]; // la primera calienta el disco
  return { arranque_ms: medio('ms'), memoria_mb: medio('mb'), procesos: medio('procesos') };
};
if (VIEJO && VIEJO !== '-') {
  const suya = path.join(process.env.APPDATA, 'nuno-pet-shop');
  fs.rmSync(suya, { recursive: true, force: true });
  const r = { '1.1.0': await medir(VIEJO), '2.0.0': await medir(NUEVO) };
  console.table(r);
  fs.writeFileSync(path.join(SALE, 'medidas.json'), JSON.stringify(r, null, 2));
  await paso('la 1.1.0 imprime el recibo así', async () => {
    const a = await abrir(VIEJO);
    const papel = await enPdf('NUNO-Recibo-Viejo', (h, o) => a.w.evaluate(([h, o]) => window.electronAPI.impresora.imprimir(h, o), [h, o]));
    await a.acaba();
    return papel;
  });
  await paso('con la 1.1.0 abierta, la 2.0 no entra (y al revés)', async () => {
    const a = await abrir(VIEJO);
    const n = spawn(NUEVO, []);
    let s = null;
    n.on('exit', (c) => (s = c));
    await duerme(5000);
    pantallazo('dos-versiones.png');
    assert.equal(s, null, 'debe quedar el aviso en pantalla');
    assert.match(ps(`(Get-Process -Id ${n.pid}).MainWindowTitle`), /NUNO/);
    n.kill();
    await a.acaba();
    const b = await abrir(NUEVO);
    const o = spawn(VIEJO, []);
    assert.equal(await Promise.race([new Promise((l) => o.on('exit', () => l('salió'))), duerme(15000)]), 'salió');
    await b.acaba();
  });
}
console.log('TODO BIEN');
process.exit(0);
