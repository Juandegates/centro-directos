// Publicación automática (v5), solo con servicios oficiales y gratis:
//  - Buffer (plan gratis, 3 canales): TikTok y YouTube Shorts. Su app está aprobada por TikTok y YouTube,
//    así que los videos salen públicos.
//  - Meta (tu propia app, gratis): Reels en tu Página de Facebook y en tu Instagram de los directos.
//  - Upload-Post (plan gratis, 10 al mes): X.
// Los servicios descargan el video de una dirección pública temporal (ver publico.js).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { publicar as enlacePublico } from './publico.js';
import { correrFfmpeg } from './herramientas.js';
import { infoVideo } from './editor.js';
import { log } from './estado.js';
import { conHorario } from './horario.js';
import * as yt from './youtube.js';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const valor = (k) => {
  const v = process.env[k];
  return v && !v.startsWith('pega_aqui') ? v.trim() : '';
};

// ---------------- Buffer ----------------
const BUFFER = 'https://api.buffer.com';
export const bufferConfigurado = () => Boolean(valor('BUFFER_API_KEY'));

// Límite de uso de Buffer (plan gratis: 150 consultas en 15 min, 600 al día y ~1,000 por red al mes).
// Si Buffer dice "Too many requests", se pausa TODO lo de Buffer hasta la hora que Buffer indica (Retry-After):
// consultar durante la pausa no sirve de nada. La pausa se guarda por si el Centro se reinicia.
const ARCHIVO_PAUSA = new URL('./buffer-pausa.json', import.meta.url);
let pausaBuffer = 0;
try { pausaBuffer = existsSync(ARCHIVO_PAUSA) ? Number(JSON.parse(readFileSync(ARCHIVO_PAUSA, 'utf8')).hasta) || 0 : 0; } catch { pausaBuffer = 0; }
export const bufferPausado = () => (pausaBuffer > Date.now() ? pausaBuffer : 0);
export const LIMITE_BUFFER = /Too many requests|RATE_LIMIT_EXCEEDED|Buffer en pausa/i;
function pausarBuffer(segundos) {
  // Sin Retry-After se espera 1 hora y se vuelve a probar con una sola consulta.
  const s = Number(segundos) > 0 ? Number(segundos) : 3600;
  pausaBuffer = Date.now() + s * 1000 + 60_000;
  try { writeFileSync(ARCHIVO_PAUSA, JSON.stringify({ hasta: pausaBuffer, desde: new Date().toISOString() }, null, 2)); } catch { /* no es grave */ }
  log(`⏸️ Buffer llegó a su límite de uso: pauso todo lo de Buffer hasta ${new Date(pausaBuffer).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`, { nivel: 'aviso' });
}

async function gql(query, variables = {}) {
  const pausa = bufferPausado();
  if (pausa) throw new Error(`Buffer en pausa por su límite de uso hasta ${new Date(pausa).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`);
  const res = await fetch(BUFFER, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${valor('BUFFER_API_KEY')}` },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  const texto = await res.text();
  if (res.status === 429 || /Too many requests|RATE_LIMIT_EXCEEDED/i.test(texto)) {
    pausarBuffer(res.headers.get('retry-after'));
    throw new Error(`Buffer: Too many requests (límite de uso de Buffer; retry-after ${res.headers.get('retry-after') ?? '?'} s)`);
  }
  let d;
  try { d = JSON.parse(texto); } catch { throw new Error(`Buffer respondió ${res.status}: ${texto.slice(0, 200)}`); }
  // Buffer puede devolver datos Y avisos a la vez (por ejemplo, el post sí se creó pero un campo falló).
  // Si trae datos útiles se usan: tirar error aquí haría reintentar y publicar el video DOS veces.
  const hayDatos = Object.values(d.data ?? {}).some(Boolean);
  if (!res.ok || (d.errors?.length && !hayDatos)) throw new Error(`Buffer: ${d.errors?.map((e) => e.message).join('; ') || res.status}`);
  if (d.errors?.length) log('Buffer respondió con avisos: ' + d.errors.map((e) => e.message).join('; ').slice(0, 300), { nivel: 'aviso' });
  return d.data;
}

let bufferCache = { hora: 0, org: null, canales: [] };
export async function canalesBuffer(forzar = false) {
  if (!forzar && Date.now() - bufferCache.hora < 24 * 3600_000 && bufferCache.org) return bufferCache; // Buffer pide refrescarlas 1 vez al día
  const a = await gql('query { account { organizations { id name } } }');
  const org = a.account?.organizations?.[0]?.id;
  if (!org) throw new Error('Buffer: tu cuenta no tiene organización');
  const c = await gql('query C($input: ChannelsInput!) { channels(input: $input) { id name displayName service isDisconnected isLocked } }', { input: { organizationId: org } });
  bufferCache = { hora: Date.now(), org, canales: c.channels ?? [] };
  return bufferCache;
}

const SERVICIOS = { tiktok: ['tiktok'], youtube: ['youtube'], twitter: ['twitter', 'x'] };
function canalDe(servicio, config) {
  const quiero = String(config.autoPublicar?.buffer?.[servicio] ?? '').toLowerCase();
  const opciones = bufferCache.canales.filter((c) => (SERVICIOS[servicio] ?? [servicio]).includes(c.service) && !c.isDisconnected && !c.isLocked);
  return opciones.find((c) => quiero && [c.name, c.displayName].some((n) => String(n ?? '').toLowerCase().includes(quiero))) ?? opciones[0] ?? null;
}

const MUTACION = `mutation P($input: CreatePostInput!) { createPost(input: $input) {
  ... on PostActionSuccess { post { id status externalLink } }
  ... on MutationError { message } } }`;

async function publicarBuffer(servicio, { url, texto, titulo }, config) {
  await canalesBuffer();
  const canal = canalDe(servicio, config);
  if (!canal) throw new Error(`Buffer no tiene conectado ${{ youtube: 'YouTube', tiktok: 'TikTok', twitter: 'X' }[servicio] ?? servicio}`);
  const input = {
    channelId: canal.id, text: texto, schedulingType: 'automatic', mode: 'shareNow', needsApproval: false,
    assets: url ? [{ video: { url } }] : [],
    ...(servicio === 'youtube' ? { metadata: { youtube: { title: titulo.slice(0, 100), categoryId: '20', privacy: 'public', madeForKids: false, notifySubscribers: true } } } : {}),
  };
  const d = await gql(MUTACION, { input });
  const r = d.createPost ?? {};
  if (!r.post) throw new Error(`Buffer no aceptó el video: ${r.message ?? 'sin detalle'}`);
  return { id: r.post.id, canal: canal.id, estado: r.post.status, url: r.post.externalLink ?? null };
}

// X cuenta cada enlace como 23 caracteres. Si el texto no cabe en 280, se quitan hashtags del final y,
// si aún no cabe, se recorta el texto (el enlace nunca se corta).
const largoX = (t) => String(t).replace(/https?:\/\/\S+/g, 'x'.repeat(23)).length;
export function textoParaX(t) {
  let x = String(t ?? '').trim();
  const enlaces = x.match(/https?:\/\/\S+/g) ?? [];
  while (largoX(x) > 280 && /\s#\S+\s*$/.test(x.replace(/\s*https?:\/\/\S+\s*$/, ''))) {
    const fin = x.match(/(\s*https?:\/\/\S+\s*)$/)?.[1] ?? '';
    x = x.slice(0, x.length - fin.length).replace(/\s#\S+\s*$/, '') + fin;
  }
  if (largoX(x) <= 280) return x;
  const sinEnlaces = x.replace(/\s*https?:\/\/\S+/g, '').trim();
  const espacio = 280 - enlaces.reduce((a) => a + 24, 0);
  return `${sinEnlaces.slice(0, Math.max(0, espacio - 1)).replace(/\s+\S*$/, '')}…${enlaces.map((e) => ' ' + e).join('')}`.trim();
}
const textoX = (item) => textoParaX(item.textoX ?? item.titulo);

// Texto de cada red: los videos normales usan el de TikTok para todas (más la línea del horario);
// las promociones pueden traer uno propio por red (por ejemplo, con el enlace directo en YouTube y X).
export function textoDe(destino, item, config) {
  if (destino === 'x') return textoX(item);
  const propio = { tiktok: item.textoTikTok, youtube: item.textoYoutube, facebook: item.textoFacebook, instagram: item.textoInstagram }[destino];
  const t = propio ?? item.textoTikTok ?? item.titulo ?? '';
  return item.sinHorario ? String(t).trim() : conHorario(t, config);
}

// ¿Ya hay en Buffer un post igual (mismo canal, mismo texto, de las últimas 12 h) que no haya fallado?
// Se revisa antes de crear cada post: si un intento anterior sí llegó a Buffer (aunque la respuesta se perdió
// por un corte de internet), se usa ese en lugar de crear otro. Así un video nunca sale dos veces.
const SERVICIO_DE = { tiktok: 'tiktok', youtube: 'youtube', x: 'twitter' };
// YouTube Shorts se sube directo con tu sesión de YouTube del Centro (Buffer gratis ya no publica solo en YouTube).
export const youtubeDirecto = () => yt.configurado() && yt.tieneSesion();
export const esDeBuffer = (destino) => destino === 'tiktok' || (destino === 'youtube' && !youtubeDirecto()) || (destino === 'x' && xPorBuffer());
export async function buscarPostBuffer(destino, item, config) {
  await canalesBuffer();
  const canal = canalDe(SERVICIO_DE[destino], config);
  if (!canal) return null;
  // Mismo texto que se manda (con la línea del horario al final), y se acepta también sin ella (posts de antes).
  const textos = [textoDe(destino, item, config), String(item.textoTikTok ?? item.titulo ?? '').trim()];
  const d = await gql('query B($input: PostsInput!) { posts(first: 25, input: $input) { edges { node { id text status createdAt } } } }',
    { input: { organizationId: bufferCache.org, filter: { channelIds: [canal.id] } } });
  const nodos = d.posts?.edges?.map((e) => e.node).filter(Boolean) ?? [];
  const limite = Date.now() - 12 * 3600_000;
  const igual = nodos.find((n) => textos.includes(String(n.text ?? '').trim()) && n.status !== 'error'
    && (!n.createdAt || new Date(n.createdAt).getTime() >= limite));
  return igual ? { id: igual.id, canal: canal.id, estado: igual.status, url: null } : null;
}

// ¿Ya salió? Busca el post entre los últimos del canal.
let avisoConsulta = false;
async function estadoBuffer({ id, canal }) {
  const { org } = await canalesBuffer();
  const formas = [
    async () => (await gql('query E($input: PostInput!) { post(input: $input) { id status externalLink error { message } } }', { input: { id } })).post,
    async () => {
      const d = await gql('query E($input: PostsInput!) { posts(first: 50, input: $input) { edges { node { id status externalLink error { message } } } } }',
        { input: { organizationId: org, filter: { channelIds: [canal] } } });
      return d.posts?.edges?.map((e) => e.node).find((x) => x.id === id) ?? null;
    },
  ];
  for (const f of formas) {
    try {
      const n = await f();
      if (n) return { estado: n.status, url: n.externalLink ?? null, error: n.error?.message ?? null };
    } catch (e) {
      if (!avisoConsulta) { avisoConsulta = true; log('Buffer: no pude consultar un post (' + e.message + ')', { nivel: 'aviso' }); }
    }
  }
  return { estado: 'desconocido' };
}

// ¿Tienes X conectado en Buffer? Entonces X va por Buffer (sin el límite de 10 al mes de Upload-Post).
export const xPorBuffer = () => bufferConfigurado() && bufferCache.canales.some((c) => SERVICIOS.twitter.includes(c.service) && !c.isDisconnected && !c.isLocked);
// Post de solo texto en X (por ejemplo, "ya estoy en vivo").
export async function postTextoX(texto, config) {
  await canalesBuffer();
  return publicarBuffer('twitter', { url: null, texto: textoParaX(texto) }, config);
}

// ---------------- Meta (Facebook e Instagram) ----------------
const GRAPH = 'https://graph.facebook.com/v25.0';
const ARCHIVO_META = new URL('./meta-tokens.json', import.meta.url);
let meta = null;
try { meta = existsSync(ARCHIVO_META) ? JSON.parse(readFileSync(ARCHIVO_META, 'utf8')) : null; } catch { meta = null; }
export const metaConfigurado = () => Boolean(valor('META_APP_ID') && valor('META_APP_SECRET'));
export const metaListo = () => Boolean(meta?.paginaId && meta?.token);
export const metaInfo = () => (meta ? { pagina: meta.paginaNombre, instagram: meta.igUsuario ?? null } : null);

async function graph(ruta, { metodo = 'GET', params = {}, token } = {}) {
  const u = new URL(ruta.startsWith('http') ? ruta : GRAPH + ruta);
  const cuerpo = new URLSearchParams({ ...params, ...(token ? { access_token: token } : {}) });
  const res = await fetch(metodo === 'GET' ? `${u}${u.search ? '&' : '?'}${cuerpo}` : u, {
    method: metodo,
    ...(metodo === 'GET' ? {} : { body: cuerpo }),
    signal: AbortSignal.timeout(60_000),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.error) throw new Error(`Meta ${ruta.split('?')[0]}: ${d.error?.message ?? res.status}`);
  return d;
}

// Paso 1 de la configuración: el token corto del Explorador → largo → tus Páginas.
export async function metaPaginas(tokenCorto) {
  const largo = await graph('/oauth/access_token', { params: { grant_type: 'fb_exchange_token', client_id: valor('META_APP_ID'), client_secret: valor('META_APP_SECRET'), fb_exchange_token: tokenCorto.trim() } });
  const p = await graph('/me/accounts', { params: { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '50' }, token: largo.access_token });
  return (p.data ?? []).map((x) => ({ id: x.id, nombre: x.name, token: x.access_token, ig: x.instagram_business_account ?? null }));
}

// Paso 2: guardas la Página de tus directos (su token de Página no caduca).
export function metaGuardar(pagina) {
  meta = { paginaId: pagina.id, paginaNombre: pagina.nombre, token: pagina.token, igId: pagina.ig?.id ?? null, igUsuario: pagina.ig?.username ?? null, guardado: new Date().toISOString() };
  writeFileSync(ARCHIVO_META, JSON.stringify(meta, null, 2));
  return metaInfo();
}

async function reelFacebook({ archivo, texto }) {
  if (!metaListo()) throw new Error('Falta conectar tu Página de Facebook (http://localhost:3000/meta en la PC)');
  const t = meta.token;
  const ini = await graph(`/${meta.paginaId}/video_reels`, { metodo: 'POST', params: { upload_phase: 'start' }, token: t });
  // Se sube el archivo directo desde la PC (Facebook a veces se niega a descargarlo de una dirección).
  const datos = readFileSync(archivo);
  const sub = await fetch(`https://rupload.facebook.com/video-upload/v25.0/${ini.video_id}`, {
    method: 'POST',
    headers: { Authorization: `OAuth ${t}`, offset: '0', file_size: String(datos.length), 'Content-Type': 'application/octet-stream' },
    body: datos,
    signal: AbortSignal.timeout(10 * 60_000),
  });
  const s = await sub.json().catch(() => ({}));
  if (!sub.ok || s.success === false || s.error) throw new Error(`Facebook no aceptó el video: ${s.error?.message ?? s.debug_info?.message ?? sub.status}`);
  await graph(`/${meta.paginaId}/video_reels`, { metodo: 'POST', params: { upload_phase: 'finish', video_id: ini.video_id, video_state: 'PUBLISHED', description: texto.slice(0, 2000) }, token: t });
  return { id: ini.video_id, url: `https://www.facebook.com/reel/${ini.video_id}` };
}

// Post de texto con enlace en tu Página (por ejemplo, "entro en vivo en 15 min").
export async function postTextoFacebook(texto, link) {
  if (!metaListo()) throw new Error('Falta conectar tu Página de Facebook');
  const r = await graph(`/${meta.paginaId}/feed`, { metodo: 'POST', params: { message: String(texto).slice(0, 2000), ...(link ? { link } : {}) }, token: meta.token });
  return { id: r.id, url: r.id ? `https://www.facebook.com/${r.id}` : null };
}

// Instagram Reels. Primero por enlace (Meta descarga el video de tu PC por el Funnel); si Meta no puede
// descargarlo (p. ej. error 2207077), se sube el archivo directo ("resumable upload") sin depender del enlace.
async function esperarContenedor(id, t) {
  for (let i = 0; i < 20; i++) {
    await esperar(30_000);
    const s = await graph(`/${id}`, { params: { fields: 'status_code,status' }, token: t });
    if (s.status_code === 'FINISHED') return { ok: true };
    if (['ERROR', 'EXPIRED'].includes(s.status_code)) return { ok: false, error: s.status ?? s.status_code };
  }
  return { ok: false, error: 'Instagram tardó más de 10 min en procesar el video', tiempo: true };
}

async function publicarContenedor(id, t) {
  const p = await graph(`/${meta.igId}/media_publish`, { metodo: 'POST', params: { creation_id: id }, token: t });
  const link = await graph(`/${p.id}`, { params: { fields: 'permalink' }, token: t }).catch(() => ({}));
  return { id: p.id, url: link.permalink ?? null };
}

async function reelInstagramDirecto({ archivo, texto }, t) {
  const c = await graph(`/${meta.igId}/media`, { metodo: 'POST', params: { media_type: 'REELS', upload_type: 'resumable', caption: texto.slice(0, 2200), share_to_feed: 'true' }, token: t });
  const datos = readFileSync(archivo);
  const destino = c.uri || `https://rupload.facebook.com/ig-api-upload/v25.0/${c.id}`;
  const res = await fetch(destino, {
    method: 'POST',
    headers: { Authorization: `OAuth ${t}`, offset: '0', file_size: String(datos.length), 'Content-Type': 'application/octet-stream' },
    body: datos,
    signal: AbortSignal.timeout(300_000),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.success === false) throw new Error(`Instagram no recibió el archivo (${res.status}): ${JSON.stringify(d).slice(0, 200)}`);
  const r = await esperarContenedor(c.id, t);
  if (!r.ok) throw new Error(`Instagram no aceptó el video (subida directa): ${r.error}`);
  return publicarContenedor(c.id, t);
}

async function reelInstagram({ url, texto, archivo }) {
  if (!metaListo() || !meta.igId) throw new Error('Falta tu Instagram profesional vinculado a la Página (http://localhost:3000/meta en la PC)');
  const t = meta.token;
  let error = '';
  if (url) {
    try {
      const c = await graph(`/${meta.igId}/media`, { metodo: 'POST', params: { media_type: 'REELS', video_url: url, caption: texto.slice(0, 2200), share_to_feed: 'true' }, token: t });
      const r = await esperarContenedor(c.id, t);
      if (r.ok) return publicarContenedor(c.id, t);
      if (r.tiempo) throw new Error(r.error);
      error = r.error;
    } catch (e) {
      if (/tardó más de 10 min/.test(e.message)) throw e;
      error = e.message;
    }
    log(`Instagram no pudo bajar el video por el enlace (${String(error).slice(0, 120)}); lo subo directo`, { nivel: 'aviso' });
  }
  if (!archivo) throw new Error(`Instagram no aceptó el video: ${error}`);
  return reelInstagramDirecto({ archivo, texto }, t);
}

// ---------------- Upload-Post (X) ----------------
export const uploadPostConfigurado = () => Boolean(valor('UPLOADPOST_API_KEY'));

async function postX({ url, texto }, config) {
  const f = new FormData();
  f.append('user', String(config.autoPublicar?.uploadPost?.usuario ?? 'juandegamers'));
  f.append('platform[]', 'x');
  f.append('title', texto.slice(0, 270));
  f.append('video', url);
  f.append('async_upload', 'true');
  const res = await fetch('https://api.upload-post.com/api/upload', {
    method: 'POST', headers: { Authorization: `Apikey ${valor('UPLOADPOST_API_KEY')}` }, body: f, signal: AbortSignal.timeout(180_000),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.success === false) throw new Error(`Upload-Post respondió ${res.status}: ${d.message ?? d.error ?? JSON.stringify(d).slice(0, 200)}`);
  const x = d.results?.x;
  if (x && x.success === false) throw new Error(`X no aceptó el video: ${x.error ?? 'sin detalle'}`);
  if (d.request_id && !x) {
    for (let i = 0; i < 30; i++) {
      await esperar(10_000);
      const s = await fetch(`https://api.upload-post.com/api/uploadposts/status?request_id=${encodeURIComponent(d.request_id)}`, { headers: { Authorization: `Apikey ${valor('UPLOADPOST_API_KEY')}` } }).then((r) => r.json()).catch(() => ({}));
      const r = (s.results ?? []).find((y) => y.platform === 'x');
      if (r?.success) return { url: r.post_url ?? null, usados: d.usage?.count ?? null };
      if (r && r.success === false) throw new Error(`X no aceptó el video: ${r.message ?? ''}`);
      if (s.status === 'failed') throw new Error('Upload-Post: la subida falló');
    }
  }
  return { url: x?.url ?? null, usados: d.usage?.count ?? null };
}

// ---------------- Todo junto ----------------
export const DESTINOS = ['tiktok', 'youtube', 'facebook', 'instagram', 'x'];
export const NOMBRES = { tiktok: 'TikTok', youtube: 'YouTube Shorts', facebook: 'Facebook', instagram: 'Instagram', x: 'X' };

// Qué destinos están listos para usarse ahora mismo.
export function destinosListos(config) {
  const quiero = { tiktok: true, youtube: true, facebook: true, instagram: true, x: true, ...(config.autoPublicar?.destinos ?? {}) };
  return DESTINOS.filter((d) => quiero[d] && (
    d === 'tiktok' ? bufferConfigurado()
      : d === 'youtube' ? youtubeDirecto() || bufferConfigurado()
      : d === 'facebook' ? metaListo()
        : d === 'instagram' ? metaListo() && Boolean(meta?.igId)
          : xPorBuffer() || uploadPostConfigurado()));
}

// Facebook acepta Reels de máximo 90 s: si el video es más largo, se hace una copia recortada.
async function versionFacebook(config, vertical) {
  const { duracion } = await infoVideo(config, vertical);
  if (duracion <= 89.5) return vertical;
  const corto = vertical.replace(/\.mp4$/, '-fb.mp4');
  if (!existsSync(corto)) await correrFfmpeg(config, ['-i', vertical, '-t', '89', '-c', 'copy', '-movflags', '+faststart', corto]);
  return corto;
}

// Publica un video (item de la bandeja) en UN destino. Devuelve { url?, id?, canal?, pendiente? }.
export async function publicarEn(destino, item, { config, carpetaClips }) {
  const vertical = join(carpetaClips, item.archivos.vertical);
  if (!existsSync(vertical)) throw new Error('El video ya no existe en la PC');
  const archivo = destino === 'facebook' ? await versionFacebook(config, vertical) : vertical;
  const url = destino === 'facebook' || (destino === 'youtube' && youtubeDirecto()) ? null : enlacePublico(archivo, 72);
  // Al final de la descripción: tu horario de directos, para que quien vea el video sepa cuándo encontrarte en vivo.
  const texto = textoDe(destino, item, config);
  if (destino === 'tiktok') return { ...(await publicarBuffer('tiktok', { url, texto }, config)), pendiente: true };
  if (destino === 'youtube' && youtubeDirecto()) {
    const etiquetas = [...new Set((texto.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.slice(1)))];
    return yt.subirShort({ archivo, titulo: item.tituloShorts ?? item.titulo, descripcion: texto, etiquetas });
  }
  if (destino === 'youtube') return { ...(await publicarBuffer('youtube', { url, texto, titulo: item.tituloShorts ?? item.titulo }, config)), pendiente: true };
  if (destino === 'facebook') return reelFacebook({ archivo, texto });
  if (destino === 'instagram') return reelInstagram({ url, texto, archivo });
  if (destino === 'x' && xPorBuffer()) return { ...(await publicarBuffer('twitter', { url, texto }, config)), pendiente: true };
  if (destino === 'x') return postX({ url, texto }, config);
  throw new Error('Destino desconocido: ' + destino);
}

// Para los de Buffer: confirma unos minutos después si de verdad salió.
export async function confirmar(destino, info) {
  if (!info?.canal) return { estado: 'sent' }; // solo los de Buffer se confirman
  return estadoBuffer(info);
}

// Prueba de conexión de cada servicio (para Diagnóstico).
export async function probarServicios(config) {
  const r = [];
  if (bufferConfigurado()) {
    try {
      const { canales } = await canalesBuffer(true);
      const t = canalDe('tiktok', config);
      const y = canalDe('youtube', config);
      const x = canalDe('twitter', config);
      r.push({ nombre: 'Buffer (TikTok, YouTube y X)', ok: Boolean(t && y), detalle: `TikTok: ${t ? t.displayName || t.name : 'falta conectar'} · YouTube: ${y ? y.displayName || y.name : 'falta conectar'} · X: ${x ? x.displayName || x.name : 'sin conectar'} · ${canales.length} canal(es) en Buffer` });
    } catch (e) { r.push({ nombre: 'Buffer (TikTok y YouTube)', ok: false, detalle: e.message }); }
  }
  if (metaConfigurado()) {
    r.push(metaListo()
      ? { nombre: 'Meta (Facebook e Instagram)', ok: Boolean(meta.igId), detalle: `Página: ${meta.paginaNombre} · Instagram: ${meta.igUsuario ? '@' + meta.igUsuario : 'falta vincular a la Página'}` }
      : { nombre: 'Meta (Facebook e Instagram)', ok: false, detalle: 'Falta conectar tu Página en http://localhost:3000/meta (en la PC)' });
  }
  if (uploadPostConfigurado()) r.push({ nombre: 'Upload-Post (X)', ok: true, detalle: `Clave lista · perfil "${config.autoPublicar?.uploadPost?.usuario ?? 'juandegamers'}"` });
  return r;
}
