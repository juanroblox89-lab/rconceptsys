export type Apariencia = {
  modo:'sistema'|'claro'|'oscuro'; tema:'rconcept'|'rconcept-dark'|'glass';
  fondo?:string; texto?:string; acento?:string; interfaz?:number; contenido?:number;
  movimiento:'sistema'|'activado'|'desactivado'; contraste:boolean; oscurecido:number;
  imagen?:string; video?:string; fondo_nombre?:string; fondo_bytes?:number;
};
export const aparienciaInicial:Apariencia={modo:'claro',tema:'rconcept',movimiento:'sistema',contraste:false,oscurecido:5};
export const eventoApariencia='rc-apariencia';
export function aplicarApariencia(v:Apariencia, guardar=false) {
  const root=document.documentElement;
  root.dataset.rcModo=v.modo;root.dataset.rcTema=v.tema;root.dataset.rcMovimiento=v.movimiento;
  root.dataset.rcContraste=String(v.contraste===true);
  for(const [nombre,valor] of Object.entries({fondo:v.fondo,texto:v.texto,acento:v.acento})) {
    if(/^#[\da-f]{6}$/i.test(valor??''))root.style.setProperty(`--rc-personal-${nombre}`,valor!);
    else root.style.removeProperty(`--rc-personal-${nombre}`);
  }
  // Con un acento personal, el texto encima y el acento usado como texto se ajustan a su luminancia
  // (un azul oscuro con texto oscuro encima, o como título sobre fondo oscuro, no se leía).
  const acento=/^#[\da-f]{6}$/i.test(v.acento??'')?v.acento!:null;
  if(acento){
    const lum=[1,3,5].map(i=>{const c=parseInt(acento.slice(i,i+2),16)/255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;}).reduce((s,c,i)=>s+c*[0.2126,0.7152,0.0722][i],0);
    root.style.setProperty('--rc-personal-acento-sobre',lum>0.18?'#0B1626':'#FFFFFF');
    root.style.setProperty('--rc-personal-acento-hover',`color-mix(in oklab, ${acento} 86%, ${lum>0.18?'black':'white'})`);
    const claro=lum>0.3?`color-mix(in oklab, ${acento} 62%, black)`:acento;
    const oscuro=lum<0.25?`color-mix(in oklab, ${acento} 45%, white)`:acento;
    root.style.setProperty('--rc-personal-acento-texto',`light-dark(${claro}, ${oscuro})`);
  }else{root.style.removeProperty('--rc-personal-acento-sobre');root.style.removeProperty('--rc-personal-acento-hover');root.style.removeProperty('--rc-personal-acento-texto');}
  for(const [nombre,valor] of Object.entries({interfaz:v.interfaz,contenido:v.contenido})) {
    if(Number.isInteger(valor)&&valor!>=12&&valor!<=28)root.style.setProperty(`--rc-personal-${nombre}`,`${valor}px`);
    else root.style.removeProperty(`--rc-personal-${nombre}`);
  }
  const img=v.tema==='glass'&&/^[0-9a-f]{32}\.(jpg|png|webp)$/.test(v.imagen??'')?`url('/api/yo/apariencia/fondo/${v.imagen}')`:null;
  if(img)root.style.setProperty('--rc-personal-imagen',img);else root.style.removeProperty('--rc-personal-imagen');
  root.style.setProperty('--rc-personal-oscurecido',`${Math.min(85,Math.max(0,v.oscurecido??5))}%`);
  if(guardar===true){try{localStorage.setItem('rc-apariencia',JSON.stringify(v));}catch{}}
  window.dispatchEvent(new CustomEvent('rc-apariencia',{detail:v}));
}
// La misma función corre como script síncrono en <head> antes del primer paint.
export const scriptApariencia=`try{const v=JSON.parse(localStorage.getItem('rc-apariencia'));if(v)(${aplicarApariencia.toString()})(v)}catch{}`;
export async function preferenciasApariencia(metodo='GET',datos?:Apariencia|FormData):Promise<Apariencia>{
  const multipart=datos instanceof FormData;
  const r=await fetch('/api/yo/apariencia'+(multipart?'/fondo':''),{method:metodo,cache:'no-store',headers:multipart?undefined:{'Content-Type':'application/json'},body:datos&&(multipart?datos:JSON.stringify(datos))});
  const j=await r.json().catch(()=>null);if(!r.ok)throw new Error(j?.error?.mensaje??'No se pudo guardar la apariencia.');return { ...j, oscurecido: j.oscurecido ?? 5 };
}
export async function primerFotograma(f:File):Promise<Blob>{
  const video=document.createElement('video'); const u=URL.createObjectURL(f);
  video.muted=true;video.playsInline=true;video.preload='auto';
  try{
    await new Promise<void>((ok,no)=>{
      const id=setTimeout(()=>no(new Error('No pudimos leer el video.')),6000);
      video.onloadeddata=()=>{clearTimeout(id);ok();};video.onerror=()=>{clearTimeout(id);no(new Error('El navegador no admite este video.'));};video.src=u;
    });
    const c=document.createElement('canvas');const escala=Math.min(1,1000/video.videoWidth);
    c.width=Math.round(video.videoWidth*escala);c.height=Math.round(video.videoHeight*escala);
    const cx=c.getContext('2d');if(!cx)throw new Error('No pudimos extraer el primer fotograma.');cx.drawImage(video,0,0,c.width,c.height);
    return await new Promise<Blob>((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('No pudimos extraer el primer fotograma.')),'image/jpeg',.78));
  }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(u);}
}
