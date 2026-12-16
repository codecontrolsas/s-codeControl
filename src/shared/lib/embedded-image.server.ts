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
