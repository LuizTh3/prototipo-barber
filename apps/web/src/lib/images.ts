import type { SignUploadInput } from '@barber/shared';
import { api } from './api';

type Signed = {
  cloudName: string;
  apiKey: string;
  params: Record<string, string | number>;
  signature: string;
};

/** Maior lado da imagem enviada, por tipo. Menos pixels = menos créditos do Cloudinary. */
const MAX_SIDE: Record<SignUploadInput['kind'], number> = { logo: 512, professionals: 512, services: 1200 };
const MAX_BYTES = 10 * 1024 * 1024; // limite do plano gratuito do Cloudinary

/**
 * Reduz a foto no próprio navegador antes de enviar (fotos de celular têm 3–8 MB).
 * Se o navegador não conseguir ler o formato (ex.: HEIC fora do Safari), envia o original.
 */
async function shrink(file: File, maxSide: number): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
  // Safari antigo não gera WebP e devolve PNG; nesse caso usa JPEG.
  const webp = await toBlob('image/webp');
  if (webp?.type === 'image/webp') return webp;
  return (await toBlob('image/jpeg')) ?? file;
}

/**
 * Envia uma imagem para o Cloudinary e devolve a URL pública (https).
 * O Worker assina o envio e decide a pasta: <raiz>/<loja>/{logo,servicos,barbeiros}/<id>.
 */
export async function uploadImage(file: File, target: SignUploadInput): Promise<string> {
  if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) {
    throw new Error('Escolha um arquivo de imagem (JPG, PNG, WEBP ou HEIC).');
  }
  const blob = await shrink(file, MAX_SIDE[target.kind]);
  if (blob.size > MAX_BYTES) throw new Error('Imagem grande demais (máximo 10 MB).');

  const { cloudName, apiKey, params, signature } = await api<Signed>('/uploads/sign', {
    method: 'POST',
    body: JSON.stringify(target),
  });

  const form = new FormData();
  form.append('file', blob);
  form.append('api_key', apiKey);
  form.append('signature', signature);
  for (const [k, v] of Object.entries(params)) form.append(k, String(v));

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: 'POST', body: form });
  const body = (await res.json().catch(() => ({}))) as { secure_url?: string; error?: { message?: string } };
  if (!res.ok || !body.secure_url) {
    throw new Error(`O Cloudinary recusou a imagem${body.error?.message ? `: ${body.error.message}` : ''}`);
  }
  return body.secure_url;
}

/**
 * Pede ao Cloudinary a imagem já recortada e otimizada (formato e qualidade automáticos).
 * Ex.: imageUrl(url, 96) → quadrado 96×96 (192 px reais, para telas retina).
 */
export function imageUrl(url: string | undefined, size: number, ratio = 1): string | undefined {
  if (!url) return undefined;
  if (!url.includes('res.cloudinary.com/') || !url.includes('/upload/')) return url;
  const w = size * 2;
  const h = Math.round(w / ratio);
  return url.replace('/upload/', `/upload/c_fill,g_auto,w_${w},h_${h},f_auto,q_auto/`);
}
