// YouTube: inicio de sesión con Google, crear el directo, cambiar título, terminarlo y chat.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { marcar } from './estado.js';
import { ajustes, guardarAjustes } from './ajustes.js';

const ARCHIVO_TOKENS = new URL('./google-tokens.json', import.meta.url);
export const URL_CALLBACK = 'http://localhost:3000/google/callback';
const API = 'https://www.googleapis.com/youtube/v3/';

let tokens = existsSync(ARCHIVO_TOKENS) ? JSON.parse(readFileSync(ARCHIVO_TOKENS, 'utf8')) : null;

// Cuota diaria de YouTube: 10,000 unidades. Llevamos la cuenta para no pasarnos.
const cuota = { dia: new Date().toDateString(), usada: 0 };
export const cuotaUsada = () => {
  if (cuota.dia !== new Date().toDateString()) Object.assign(cuota, { dia: new Date().toDateString(), usada: 0 });
  return cuota.usada;
};
const gastar = (u) => { cuotaUsada(); cuota.usada += u; };

export const configurado = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && !process.env.GOOGLE_CLIENT_ID.startsWith('pega_aqui'));
export const tieneSesion = () => Boolean(tokens?.refresh_token);

export function urlLogin() {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: URL_CALLBACK,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/youtube',
    access_type: 'offline',
    prompt: 'consent',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function pedirToken(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, ...params }),
    signal: AbortSignal.timeout(15_000),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (params.grant_type === 'refresh_token') marcar('youtube', 'error', 'Google cerró tu sesión: vuelve a autorizar YouTube desde la PC (http://localhost:3000/youtube)', JSON.stringify(d));
    throw new Error(`Google rechazó el inicio de sesión (${res.status}): ${JSON.stringify(d)}`);
  }
  tokens = { ...tokens, ...d, vence: Date.now() + (d.expires_in - 60) * 1000 };
  writeFileSync(ARCHIVO_TOKENS, JSON.stringify(tokens, null, 2));
}

export const canjearCodigo = (code) => pedirToken({ grant_type: 'authorization_code', code, redirect_uri: URL_CALLBACK });

async function asegurarToken() {
  if (!tokens) throw new Error('No hay sesión de YouTube');
  if (!tokens.vence || Date.now() > tokens.vence) await pedirToken({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token });
}

async function api(ruta, { metodo = 'GET', cuerpo, unidades = 1 } = {}) {
  await asegurarToken();
  gastar(unidades);
  const res = await fetch(API + ruta, {
    method: metodo,
    headers: { Authorization: `Bearer ${tokens.access_token}`, 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const d = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const motivo = d?.error?.errors?.[0]?.reason ?? '';
    const e = new Error(`YouTube ${ruta.split('?')[0]} → ${res.status} ${motivo}: ${d?.error?.message ?? ''}`);
    e.status = res.status;
    e.motivo = motivo;
    throw e;
  }
  return d;
}

export async function miCanal() {
  const r = await api('channels?part=snippet&mine=true');
  const c = r.items?.[0];
  if (!c) throw new Error('Esta cuenta de Google no tiene canal de YouTube');
  return { id: c.id, nombre: c.snippet.title };
}

// La "transmisión" (clave fija) que recibe la señal; se crea una vez y se reutiliza.
export async function asegurarStream() {
  const guardado = ajustes().youtube?.streamId;
  if (guardado) {
    const r = await api(`liveStreams?part=cdn,status&id=${guardado}`);
    const s = r.items?.[0];
    if (s) return { id: s.id, rtmp: `${s.cdn.ingestionInfo.ingestionAddress}/${s.cdn.ingestionInfo.streamName}` };
  }
  const s = await api('liveStreams?part=snippet,cdn,contentDetails', {
    metodo: 'POST',
    unidades: 50,
    cuerpo: {
      snippet: { title: 'Centro de Directos (PS5)' },
      cdn: { frameRate: 'variable', ingestionType: 'rtmp', resolution: 'variable' },
      contentDetails: { isReusable: true },
    },
  });
  guardarAjustes({ youtube: { ...ajustes().youtube, streamId: s.id } });
  return { id: s.id, rtmp: `${s.cdn.ingestionInfo.ingestionAddress}/${s.cdn.ingestionInfo.streamName}` };
}

// sinGrabar: pide a YouTube que no grabe el directo (solo lo permite a algunos canales; si no, responde 403)
export async function crearDirecto({ titulo, descripcion, streamId, sinGrabar = false }) {
  const inicio = new Date().toISOString();
  const b = await api('liveBroadcasts?part=snippet,status,contentDetails', {
    metodo: 'POST',
    unidades: 50,
    cuerpo: {
      snippet: { title: titulo.slice(0, 100), description: descripcion.slice(0, 4900), scheduledStartTime: inicio },
      status: { privacyStatus: 'public', selfDeclaredMadeForKids: false },
      contentDetails: { enableAutoStart: true, enableAutoStop: true, latencyPreference: 'low', enableDvr: true, monitorStream: { enableMonitorStream: false }, ...(sinGrabar ? { recordFromStart: false } : {}) },
    },
  });
  await api(`liveBroadcasts/bind?id=${b.id}&part=id,contentDetails&streamId=${streamId}`, { metodo: 'POST', unidades: 50 });
  return { id: b.id, chatId: b.snippet.liveChatId, inicio, url: `https://youtube.com/watch?v=${b.id}` };
}

export async function cambiarTitulo({ id, inicio, titulo, descripcion }) {
  await api('liveBroadcasts?part=snippet', {
    metodo: 'PUT',
    unidades: 50,
    cuerpo: { id, snippet: { title: titulo.slice(0, 100), description: descripcion.slice(0, 4900), scheduledStartTime: inicio } },
  });
}

export async function miDirecto(id) {
  const r = await api(`liveBroadcasts?part=status&id=${id}`);
  return r.items?.[0]?.status?.lifeCycleStatus ?? null; // 'live', 'testing', 'ready', 'complete'…
}

export async function terminarDirecto(id) {
  try {
    await api(`liveBroadcasts/transition?broadcastStatus=complete&id=${id}&part=status`, { metodo: 'POST', unidades: 50 });
  } catch (e) {
    if (e.status !== 403) throw e; // 403 = ya había terminado solo
  }
}

export async function leerChat(chatId, pagina) {
  const r = await api(`liveChat/messages?liveChatId=${chatId}&part=snippet,authorDetails&maxResults=200${pagina ? `&pageToken=${pagina}` : ''}`, { unidades: 5 });
  return {
    mensajes: (r.items ?? []).map((m) => ({
      id: m.id,
      usuarioId: m.authorDetails.channelId,
      nombre: m.authorDetails.displayName,
      texto: m.snippet.displayMessage ?? '',
      esMio: m.authorDetails.isChatOwner,
      hora: m.snippet.publishedAt,
    })),
    siguiente: r.nextPageToken,
    esperaMs: r.pollingIntervalMillis ?? 5000,
    terminado: Boolean(r.offlineAt),
  };
}

export async function enviarChat(chatId, texto) {
  await api('liveChat/messages?part=snippet', {
    metodo: 'POST',
    unidades: 20,
    cuerpo: { snippet: { liveChatId: chatId, type: 'textMessageEvent', textMessageDetails: { messageText: texto.slice(0, 200) } } },
  });
}

// Al terminar: título, descripción (con capítulos) y etiquetas del directo guardado en YouTube.
// ---------- Subir Shorts directo (sin Buffer) ----------
// Desde el 2 nov 2026 YouTube ya no deja en privado los videos que suben apps sin verificar (como la del Centro),
// y las subidas tienen su propia cuota: 100 al día. Buffer gratis dejó de publicar solo en YouTube (dic 2026).
const SUBIR = 'https://www.googleapis.com/upload/youtube/v3/videos';
const limpio = (t, max) => String(t ?? '').replace(/[<>]/g, '').trim().slice(0, max);
async function errorDe(res, paso) {
  const d = await res.json().catch(() => null);
  const motivo = d?.error?.errors?.[0]?.reason ?? '';
  // Límite diario de subidas del canal o de la cuota: el Centro lo trata igual que el límite de 2 al día (espera su turno).
  const limite = /uploadLimitExceeded|quotaExceeded|rateLimitExceeded/i.test(motivo) ? ' (daily posting limit)' : '';
  const e = new Error(`YouTube (${paso}) → ${res.status} ${motivo}: ${d?.error?.message ?? ''}${limite}`);
  e.status = res.status; e.motivo = motivo;
  return e;
}
export async function subirShort({ archivo, titulo, descripcion, etiquetas = [] }) {
  await asegurarToken();
  const datos = readFileSync(archivo);
  const meta = {
    snippet: { title: limpio(titulo, 100) || 'Short', description: limpio(descripcion, 4900), tags: etiquetas.map((t) => limpio(t, 30)).filter(Boolean).slice(0, 10), categoryId: '20', defaultLanguage: 'es', defaultAudioLanguage: 'es' },
    status: { privacyStatus: 'public', selfDeclaredMadeForKids: false, embeddable: true },
    // Desde el 16 nov 2026 hay que decir explícitamente que no hay producto pagado.
    paidProductPlacementDetails: { hasPaidProductPlacement: false },
  };
  const iniciar = (partes, cuerpo) => fetch(`${SUBIR}?uploadType=resumable&part=${partes}&notifySubscribers=true`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokens.access_token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(datos.length) },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(30_000),
  });
  let res = await iniciar('snippet,status,paidProductPlacementDetails', meta);
  if (res.status === 400) { const { paidProductPlacementDetails, ...sinPagado } = meta; res = await iniciar('snippet,status', sinPagado); }
  if (!res.ok) throw await errorDe(res, 'iniciar subida');
  const destino = res.headers.get('location');
  if (!destino) throw new Error('YouTube no dio la dirección para subir el video');
  const sube = await fetch(destino, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: datos, signal: AbortSignal.timeout(10 * 60_000) });
  if (!sube.ok) throw await errorDe(sube, 'subir video');
  const d = await sube.json().catch(() => null);
  if (!d?.id) throw new Error('YouTube no regresó el número del video');
  return { id: d.id, url: `https://www.youtube.com/shorts/${d.id}` };
}

export async function actualizarVideo({ id, titulo, descripcion, etiquetas = [] }) {
  await api('videos?part=snippet', {
    metodo: 'PUT',
    unidades: 50,
    cuerpo: { id, snippet: { title: titulo.slice(0, 100), description: descripcion.slice(0, 4900), tags: etiquetas.slice(0, 15), categoryId: '20' } },
  });
}

// Borra un video del canal (el directo guardado). 404 = ya no existe (o nunca se grabó): cuenta como hecho.
export async function borrarVideo(id) {
  try { await api(`videos?id=${id}`, { metodo: 'DELETE', unidades: 50 }); return true; } catch (e) { if (e.status === 404) return false; throw e; }
}

// Deja un video en privado (los directos guardados: casi no tienen vistas y son los que se llevan reclamos por la música de los juegos).
export async function ponerPrivado(id) {
  await api('videos?part=status', { metodo: 'PUT', unidades: 50, cuerpo: { id, status: { privacyStatus: 'private', selfDeclaredMadeForKids: false } } });
}

// Todos los directos ya terminados que siguen en tu canal (cualquier privacidad).
export async function directosTerminados() {
  const ids = [];
  let pagina = '';
  for (let i = 0; i < 5; i++) {
    const r = await api(`liveBroadcasts?part=id&broadcastStatus=completed&broadcastType=all&maxResults=50${pagina ? '&pageToken=' + pagina : ''}`);
    for (const b of r.items ?? []) ids.push(b.id);
    pagina = r.nextPageToken;
    if (!pagina) break;
  }
  return ids;
}

// Directos ya terminados que siguen públicos (para pasarlos a privado una sola vez).
export async function directosPublicos() {
  const ids = [];
  let pagina = '';
  for (let i = 0; i < 5; i++) {
    const r = await api(`liveBroadcasts?part=id,status&broadcastStatus=completed&broadcastType=all&maxResults=50${pagina ? '&pageToken=' + pagina : ''}`);
    for (const b of r.items ?? []) if (b.status?.privacyStatus === 'public') ids.push(b.id);
    pagina = r.nextPageToken;
    if (!pagina) break;
  }
  return ids;
}

// Directo de YouTube que sigue activo (para retomarlo si el Centro se reinicia a media transmisión).
export async function directoActivo() {
  const r = await api('liveBroadcasts?part=snippet,status&broadcastStatus=active&broadcastType=all&maxResults=5');
  const b = (r.items ?? []).find((x) => ['live', 'testing', 'ready'].includes(x.status?.lifeCycleStatus));
  if (!b) return null;
  return { id: b.id, chatId: b.snippet.liveChatId, inicio: b.snippet.actualStartTime ?? b.snippet.scheduledStartTime, url: `https://youtube.com/watch?v=${b.id}` };
}
