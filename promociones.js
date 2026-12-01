// Promociones programadas: videos tuyos que NO salen de los directos (por ejemplo, de tus juegos),
// con fecha y hora fija y un texto propio por red. Se escriben en C:\CentroDirectos\promociones.json:
// {
//   "promociones": [
//     { "id": "cristalenda-general", "cuando": "2026-12-01T18:00",
//       "video": "https://…/video.mp4",            ← el Centro lo baja solo (hasta 3 días antes)
//       "titulo": "Nombre corto para la app",
//       "tituloYoutube": "Título del Short",
//       "textos": { "tiktok": "…", "youtube": "…", "facebook": "…", "instagram": "…", "x": "…" },
//       "redes": ["tiktok", "youtube", "facebook", "instagram", "x"],   ← dónde sale en total (cuenta para el máximo diario)
//       "centro": ["facebook", "instagram"] }                           ← cuáles publica el Centro (las demás van por fuera)
//   ]
// }
// Cada promoción sale UNA sola vez (se recuerda por su "id"). Cuenta para el máximo de videos del día:
// el plan diario le cede su lugar. Sin la línea del horario de directos (no es un video del directo).
import { readFileSync, existsSync, mkdirSync, writeFileSync, statSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';

const ARCHIVO = new URL('./promociones.json', import.meta.url);
export const REDES = ['tiktok', 'youtube', 'facebook', 'instagram', 'x'];

export function leerPromociones() {
  if (!existsSync(ARCHIVO)) return [];
  try {
    const j = JSON.parse(readFileSync(ARCHIVO, 'utf8'));
    return (Array.isArray(j) ? j : j.promociones ?? []).filter((p) => p && p.id && p.cuando && p.video);
  } catch { return []; }
}

export const idItem = (p) => 'promo-' + String(p.id).toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 60);
// "2026-12-01T18:00" es tu hora local (la de la PC).
export function cuandoDe(p) {
  const t = new Date(String(p.cuando)).getTime();
  return Number.isFinite(t) ? t : null;
}
export const redesDe = (p) => (Array.isArray(p.redes) ? p.redes : REDES).filter((r) => REDES.includes(r));
export const centroDe = (p) => (Array.isArray(p.centro) ? p.centro : redesDe(p)).filter((r) => redesDe(p).includes(r));

// Baja el video a la carpeta de clips. Se baja a un archivo temporal y se renombra al final: nunca queda uno a medias.
export async function bajarVideo(url, destino) {
  if (existsSync(destino) && statSync(destino).size > 100_000) return destino;
  mkdirSync(dirname(destino), { recursive: true });
  const res = await fetch(url, { signal: AbortSignal.timeout(5 * 60_000) });
  if (!res.ok) throw new Error(`no pude bajar el video (${res.status})`);
  const datos = Buffer.from(await res.arrayBuffer());
  if (datos.length < 100_000) throw new Error(`el video bajado pesa muy poco (${datos.length} bytes)`);
  writeFileSync(destino + '.parcial', datos);
  renameSync(destino + '.parcial', destino);
  return destino;
}

export function itemDe(p, archivoRelativo) {
  const t = p.textos ?? {};
  return {
    id: idItem(p), tipo: 'clip', titulo: String(p.titulo ?? p.tituloYoutube ?? p.id).slice(0, 120),
    archivos: { vertical: archivoRelativo },
    textoTikTok: t.tiktok ?? t.instagram ?? '', textoYoutube: t.youtube, textoFacebook: t.facebook, textoInstagram: t.instagram,
    textoX: t.x ?? t.youtube ?? t.tiktok, tituloShorts: String(p.tituloYoutube ?? p.titulo ?? '').slice(0, 100),
    promo: true, sinHorario: true, puntos: 10, auto: true,
  };
}
