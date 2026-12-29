import 'server-only';

import { storageServer, type StorageBucket } from '@/shared/lib/storage-server';

/**
 * Imagen del storage lista para un PDF que se arma en el navegador.
 *
 * Va embebida y no como URL: @react-pdf/renderer la baja con fetch, y el storage
 * está en otro origen, así que sin CORS el PDF sale sin la imagen y sin aviso.
 */
export async function getEmbeddedImage(bucket: StorageBucket, path: string): Promise<string> {
  try {
    const blob = await storageServer.download(bucket, path);
    const mimeType = /\.png$/i.test(path) ? 'image/png' : 'image/jpeg';
    return `data:${mimeType};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
  } catch (error) {
    console.error('No se pudo leer la imagen del storage, se usa la URL pública:', error);
    return storageServer.getPublicUrl(bucket, path);
  }
}

/**
 * Igual que getEmbeddedImage, para el logo de la empresa, que se guarda como URL
 * completa. Si no es un archivo del bucket de logos se devuelve tal cual.
 */
export async function getEmbeddedLogo(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;

  const logoBaseUrl = await storageServer.getPublicUrl('logo', '');
  if (!url.startsWith(logoBaseUrl)) return url;

  const path = url.slice(logoBaseUrl.length).split('?')[0];
  try {
    return await getEmbeddedImage('logo', decodeURIComponent(path));
  } catch {
    // Un "%" suelto en la URL no se puede decodificar.
    return url;
  }
}
