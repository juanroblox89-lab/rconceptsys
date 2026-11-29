import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium } from 'playwright';

const carpeta = process.argv[2];
assert.ok(carpeta, 'Indica la copia aislada, sin variables ni archivos de entorno, ya compilada.');
const out = resolve('capturas-ajustes-samuel');
mkdirSync(out, { recursive: true });
const base = 'http://127.0.0.1:3377';
const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const env = Object.fromEntries(['PATH','SYSTEMROOT','WINDIR','COMSPEC','SYSTEMDRIVE','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA'].filter(k => process.env[k]).map(k => [k,process.env[k]]));
const server = spawn(process.execPath, [next,'start',resolve(carpeta),'-p','3377','-H','127.0.0.1'], { cwd: resolve(carpeta), windowsHide:true, stdio:'inherit', env:{...env, BACKEND_URL:'http://127.0.0.1:1',NEXT_TELEMETRY_DISABLED:'1'} });
const salida = once(server, 'exit');
console.log(`QA Next PID ${server.pid} (oculto)`);
const medidas = [];
const admin = {id:'admin-qa',nombre:'Alicia · Administración',es_admin:true,roles:[],estado:'aprobado'};
const rol = {id:1,clave:'camarografo',nombre:'Camarógrafo',activo:true};
const cam = {id:'cam-qa',nombre:'Eva · Cámara',es_admin:false,roles:[rol],estado:'aprobado'};
const tipo = {id:1,clave:'grabacion_video',nombre:'Grabación de video',rol_id:1,rol,unidad:'trabajo',activo:true};
const cliente = {id:7,nombre:'Café Álamo',activo:true,descripcion:'Tostaduría de café de origen.',notas:'Video vertical para campaña de fin de año.'};
const ahora = new Date();
const fecha = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(ahora);
const entrega = {id:10,tipo_id:1,tipo,cliente_id:7,cliente,asignado_a:cam.id,asignado:cam,creado_por:admin.id,estado:'pendiente',titulo:'Video de la nueva cosecha',fecha_limite:fecha,hora_limite:'18:00',creada_en:ahora.toISOString(),drive_referencias:[]};
const aviso = {id:1,tipo:'vence-manana',url:'/trabajos/10',titulo:'Vence mañana a las 10:00 a. m.',cuerpo:cliente.nombre,creada_en:ahora.toISOString()};
const enlace = {url:'https://www.instagram.com/reel/demo',red:'Instagram'};
const fondo = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800"><rect width="100%" height="100%" fill="#263449"/><circle cx="850" cy="150" r="120" fill="#687e9b"/><path d="M0 800V570l400-220 270 170 350-300 260 290v290Z" fill="#455e78"/></svg>`;
const mockPicker = `
window.gapi={};
class Vista { setParent(v){ this.parent=v; return this } setLabel(v){this.label=v;return this} setEnableDrives(){this.parent=undefined;return this} setIncludeFolders(){return this} setSelectFolderEnabled(){return this} }
class Picker {
 constructor(){this.vistas=[]} addView(v){this.vistas.push(v);return this} enableFeature(){return this} setOAuthToken(){return this} setMaxItems(){return this} setOrigin(){return this} setDeveloperKey(){return this} setAppId(){return this} setLocale(){return this} setCallback(c){this.cb=c;return this}
 build(){const d=document.createElement('dialog');d.setAttribute('aria-label','Google Picker simulado');d.style.cssText='background:var(--rc-superficie);color:var(--rc-texto);border:1px solid var(--rc-gris-100);border-radius:16px;padding:20px;width:min(580px,calc(100% - 32px));box-sizing:border-box';const titulo=document.createElement('h2');titulo.textContent='Google Drive · Simulado';d.append(titulo);const fila=document.createElement('div');fila.style.cssText='display:flex;gap:6px;flex-wrap:wrap';const lista=document.createElement('ul');for(const v of this.vistas){const b=document.createElement('button');b.textContent=v.label;b.className='rc-btn rc-btn--secundario';b.onclick=()=>mostrar(v);fila.append(b)}const mostrar=v=>{lista.replaceChildren();for(const nombre of (v.parent==='cliente' ? ['Campaña de diciembre','Material de cámara'] : v.parent==='equipo' ? ['Clientes','Recursos del equipo'] : ['Unidad compartida'])){const li=document.createElement('li');li.textContent=nombre;lista.append(li)}};mostrar(this.vistas[0]);d.append(fila,lista);const b=document.createElement('button');b.textContent='Cerrar selector';b.className='rc-btn rc-btn--secundario';b.onclick=()=>this.cb({action:'cancel'});d.append(b);return {setVisible:v=>{if(v){document.body.append(d);d.showModal()}else{d.close();d.remove()}},dispose:()=>d.remove()}}
}
window.google={picker:{DocsView:Vista,PickerBuilder:Picker,ViewId:{DOCS:'docs'},Action:{CANCEL:'cancel',PICKED:'picked'},Feature:{SUPPORT_DRIVES:'drives'}}};`;

try {
 for(let i=0;;i++){ if(i===80 || server.exitCode!==null) throw new Error('Next no arrancó');if((await fetch(`${base}/login`,{signal:AbortSignal.timeout(2000)}).catch(()=>null))?.ok) break;await esperar(250); }
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-gpu','--renderer-process-limit=2']});
 try {
  for(const width of [375,1280]) for(const slug of ['claro','oscuro','glass']) {
   if(process.env.QA_WIDTH && Number(process.env.QA_WIDTH)!==width) continue;
   if(process.env.QA_TEMA && process.env.QA_TEMA!==slug) continue;
   const modo=slug==='claro'?'claro':'oscuro';
   const tema=slug==='glass'?'glass':slug==='oscuro'?'rconcept-dark':'rconcept';
   const caso=`${width}-${slug}`;
   console.log(caso);
   let perfil=admin, actual={...entrega}, faltaCarpeta=false;
   const ctx=await browser.newContext({viewport:{width,height:width===375?812:800},colorScheme:modo==='claro'?'light':'dark',reducedMotion:'reduce',serviceWorkers:'block'});
   try {
    await ctx.addCookies([{name:'rc_access_token',value:'qa-falso',url:base}]);
    await ctx.route('**/*', route=>{
     const req=route.request(), u=new URL(req.url()), p=u.pathname;
     if(req.url()==='https://apis.google.com/js/api.js')return route.fulfill({contentType:'application/javascript',body:mockPicker});
     if(u.origin!==base)return route.abort();
     if(!p.startsWith('/api/'))return route.continue();
     const json=(json,status=200)=>route.fulfill({json,status});
     if(p==='/api/yo')return json(perfil);
     if(p==='/api/yo/celular')return json({celular:'+573005550100'});
     if(p==='/api/yo/apariencia')return json({tema,modo,movimiento:'reducido',oscurecido:25,imagen:slug==='glass'?'42424242424242424242424242424242.png':undefined});
     if(p.startsWith('/api/yo/apariencia/fondo/'))return route.fulfill({contentType:'image/svg+xml',body:fondo});
     if(p==='/api/notificaciones')return json({notificaciones:[aviso,{...aviso,id:2,tipo:'corte-pagado',titulo:'Aviso anterior'}],no_leidas:2});
     if(p==='/api/equipo/resumen')return json({nombre:'Equipo QA',enlaces:[],actividad:{}});
     if(p==='/api/admin/miembros'||p==='/api/equipo')return json([cam]);
     if(p==='/api/admin/roles')return json([rol]);
     if(p==='/api/admin/trabajos')return json([tipo]);
     if(p==='/api/admin/clientes'||p==='/api/clientes')return json([cliente]);
     if(p==='/api/clientes/7')return json({cliente,trabajos:[actual],estadisticas:{total:1,activos:0,entregados:1,por_revisar:0,aprobados:1,cancelados:0,ultima_entrega:ahora.toISOString()}});
     if(p==='/api/admin/clientes/7'&&req.method()==='DELETE')return json({error:{mensaje:'Este cliente tiene trabajos pendientes o devueltos.'}},409);
     if(p==='/api/admin/drive')return json({conectado:true,organizado:true});
     if(p==='/api/admin/drive/picker-token')return json({access_token:'falso',clave:'falsa',proyecto_id:'falso',expires_in:3600,carpeta_id:faltaCarpeta?'equipo':'cliente',raiz_id:'equipo'});
     if(p==='/api/admin/tareas/10'||p==='/api/tareas/10/detalle')return json(actual);
     if(p==='/api/tareas/10/publicaciones'){assert.ok(req.postDataJSON().enlaces.includes(enlace.url));actual={...actual,publicaciones:[enlace]};return json(actual.publicaciones);}
     if(p==='/api/tareas/10/archivo'){const valor=req.postDataJSON().archivar?ahora.toISOString():undefined;actual={...actual,[perfil.es_admin?'archivado_en':'archivado_asignado_en']:valor};return json({archivado:!!valor});}
     if(p==='/api/admin/tareas')return json({tareas:[actual],por_revisar:actual.estado==='hecha'?1:0});
     if(p==='/api/admin/asignaciones'||p==='/api/admin/asignaciones/recientes')return json({asignaciones:Boolean(actual.archivado_en)===u.searchParams.has('archivadas')?[{tarea:actual}]:[]});
     if(p==='/api/tareas')return json(Boolean(actual.archivado_asignado_en)===u.searchParams.has('archivadas')?[actual]:[]);
     if(p==='/api/facturas/mia')return json({abierta:{id:2,lineas:[],total:0},pagadas:[]});
     return json([]);
    });
    const page=await ctx.newPage();
    const errores=[];page.on('pageerror',e=>errores.push(e.message));page.setDefaultTimeout(8000);
    const goto=p=>page.goto(base+p,{waitUntil:'domcontentloaded'});
    async function captura(nombre, el) {
     await el.waitFor({state:'visible'});
     await el.evaluate(e=>e.scrollIntoView({block:'center'}));
     await page.waitForFunction(({tema,modo})=>document.documentElement.dataset.rcTema===tema&&document.documentElement.dataset.rcModo===modo&&(tema!=='glass'||Boolean(document.documentElement.style.getPropertyValue('--rc-personal-imagen'))),{tema,modo});
     const medida=await el.evaluate(e=>({ancho:document.documentElement.scrollWidth,ventana:innerWidth,x:e.getBoundingClientRect().x,derecha:e.getBoundingClientRect().right}));
     assert.equal(medida.ancho,width,`${caso}/${nombre} desborda`);
     assert.ok(medida.x>=-0.5&&medida.derecha<=width+0.5,`${caso}/${nombre}: ${JSON.stringify(medida)}`);
     await page.screenshot({path:`${out}/${caso}-${nombre}.png`,animations:'disabled'});
     medidas.push({caso,nombre,...medida});
    }
    await goto('/trabajos/nuevo');
    const hora=page.getByRole('group',{name:'Hora límite (Bogotá)'});
    await captura('01-plazo-formulario',hora);
    await goto('/trabajos/10');
    await page.getByRole('button',{name:'Añadir carpeta'}).click();
    await page.getByRole('button',{name:"Abrir Google Drive"}).click();
    const picker=page.getByRole('dialog',{name:'Google Picker simulado'});
    await picker.getByText('Campaña de diciembre').waitFor();
    assert.deepEqual((await picker.getByRole('button').allTextContents()).slice(0,2),['Carpeta del cliente','Carpeta del equipo']);
    await captura('02-picker',picker);
    await picker.getByRole('button',{name:'Cerrar selector'}).click();
    faltaCarpeta=true;
    await page.getByRole('button',{name:'Añadir carpeta'}).click();
    await page.getByRole('button',{name:"Abrir Google Drive"}).click();
    await picker.getByText('Recursos del equipo').waitFor();
    await picker.getByRole('button',{name:'Cerrar selector'}).click();
    await page.getByText(/no tiene una carpeta propia/).waitFor();
    actual={...actual,estado:'aceptada',publicaciones:[]};
    await goto('/trabajos/10');
    await page.getByRole('button',{name:'Añadir enlaces'}).click();
    await page.getByLabel('Enlaces de publicación (opcional)').fill(enlace.url);
    await page.getByRole('button',{name:'Guardar enlaces'}).click();
    await captura('04-publicaciones',page.getByRole('region',{name:'Publicaciones'}));
    await page.getByRole('link',{name:/Instagram/}).waitFor();
    await page.getByRole('button',{name:'Pedir de nuevo'}).click();
    await captura('01-pedir-de-nuevo',page.getByRole('dialog'));
    await page.keyboard.press('Escape');
    await goto('/asignaciones');
    await page.getByRole('button',{name:'Archivar',exact:true}).click();
    await page.getByRole('button',{name:'Archivados',exact:true}).click();
    await page.getByRole('button',{name:'Desarchivar',exact:true}).waitFor();
    await page.getByRole('button',{name:'Desarchivar',exact:true}).click();
    await goto('/clientes/7');
    await page.getByRole('link',{name:/Instagram/}).waitFor();
    await page.getByRole('button',{name:'Eliminar cliente',exact:true}).click();
    const borrar=page.getByRole('dialog',{name:'¿Eliminar cliente?'});
    assert.ok(await borrar.getByRole('button',{name:'Confirmar eliminación'}).isDisabled());
    await borrar.getByLabel('Nombre exacto del cliente').fill(cliente.nombre);
    await captura('05-confirmar-cliente',borrar);
    await borrar.getByRole('button',{name:'Confirmar eliminación'}).click();
    await borrar.getByRole('alert').getByText(/trabajos pendientes/).waitFor();
    await page.keyboard.press('Escape');
    await goto('/admin');
    await page.getByRole('tab',{name:'Facturas',exact:true}).waitFor({state:'attached'});
    assert.equal(await page.getByRole('tab',{name:'Cortes',exact:true}).count(),0);
    await captura('07-gestion',page.getByRole('main'));
    perfil=cam;actual={...actual,estado:'pendiente'};await goto('/tareas');
    await captura('01-plazo-tarjeta',page.getByText('Entrega hoy a las 6:00 p. m.'));
    await page.getByRole('button',{name:/^Notificaciones/}).filter({visible:true}).click();
    const vencimiento=page.getByText('Vence mañana a las 10:00 a. m.',{exact:true});
    await captura('01-plazo-bandeja',vencimiento);
    assert.equal(await page.getByText('Aviso anterior',{exact:true}).count(),0);
    await page.keyboard.press('Escape');
    if(width===375)await page.getByRole('button',{name:'Abrir menú'}).click();
    const nav=page.getByRole('navigation',{name:'Secciones'});
    await nav.getByRole('link',{name:'Pagos'}).waitFor();
    assert.deepEqual(await nav.getByRole('link').allTextContents().then(x=>x.map(v=>v.trim().replace(/\d+$/,'').trim())),['Mis tareas','Chat','RIA','Pagos','Perfil','Configuración']);
    assert.equal(await nav.getByRole('link',{name:/Mis tareas/}).getAttribute('aria-current'),'page');
    assert.equal(await nav.evaluate(e=>e.scrollHeight-e.clientHeight),0);
    await captura('06-menu-camara',nav);
    await nav.getByRole('link',{name:'Pagos'}).click();
    await page.getByText('Factura abierta',{exact:true}).waitFor();
    assert.equal(await page.getByText('Mi corte',{exact:true}).count(),0);
    await captura('07-pagos',page.getByText('Factura abierta',{exact:true}));
    assert.deepEqual(errores,[],caso);
   } finally { await ctx.close(); }
  }
 } finally { await browser.close(); }
} finally {
 if(server.exitCode===null) server.kill();
 await salida;
 console.log(`Next PID ${server.pid} cerrado`);
 writeFileSync(`${out}/mediciones.json`,JSON.stringify(medidas,null,2));
}
