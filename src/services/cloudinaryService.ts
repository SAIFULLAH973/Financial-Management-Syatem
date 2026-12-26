export type CloudinaryFolder = 'logos' | 'products' | 'sales' | 'bills' | 'vendors';

export interface CloudinaryConfig {
  cloudName: string;
  uploadPreset: string;
}

const DEFAULT_CLOUDINARY_CLOUD_NAME = 'iayangc9';
const DEFAULT_CLOUDINARY_UPLOAD_PRESET = 'finance_app_uploads';

export const DEFAULT_BRAND_LOGO_URL =
  'https://res.cloudinary.com/iayangc9/image/upload/v1798283874/brandkrafte/logos/brandkrafte_default_bk_logo.png';
export const DEFAULT_BRAND_LOGO_FALLBACK = '/assets/aistudio/Saif_Logo_08_d2815eff.png';

export function getCloudinaryConfig(): CloudinaryConfig {
  const cloudName =
    String(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME ?? '').trim() ||
    DEFAULT_CLOUDINARY_CLOUD_NAME;
  const uploadPreset =
    String(import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET ?? '').trim() ||
    DEFAULT_CLOUDINARY_UPLOAD_PRESET;
  return { cloudName, uploadPreset };
}

export function isCloudinaryConfigured(): boolean {
  const { cloudName, uploadPreset } = getCloudinaryConfig();
  if (!cloudName || !uploadPreset) return false;
  if (cloudName.startsWith('YOUR_') || cloudName.includes('PASTE_')) return false;
  if (uploadPreset.startsWith('YOUR_') || uploadPreset.includes('PASTE_')) return false;
  return true;
}

/**
 * Resize and compress an image File to a lightweight Blob before uploading to Cloudinary.
 * Preserves PNG transparency when uploading logos or transparent PNGs.
 */
export async function compressImageToBlob(
  file: File,
  maxDim = 1200,
  quality = 0.82
): Promise<Blob> {
  const isTransparentLogo =
    file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/svg+xml';

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = () => {
        const natW = img.naturalWidth || img.width;
        const natH = img.naturalHeight || img.height;
        if (!natW || !natH) {
          reject(new Error('Could not determine image dimensions.'));
          return;
        }
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const targetW = Math.max(1, Math.round(natW * scale));
        const targetH = Math.max(1, Math.round(natH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not prepare image processor.'));
          return;
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const mime = isTransparentLogo ? 'image/png' : 'image/jpeg';
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Could not compress image.'));
          },
          mime,
          isTransparentLogo ? undefined : quality
        );
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads an image File to Cloudinary using an unsigned upload preset and returns its HTTPS secure_url.
 * Uses XMLHttpRequest so the UI can display live 0–100% upload progress.
 * Only the URL string is returned and saved in Firestore — never base64 data.
 */
export async function uploadImageToCloudinary(
  file: File,
  folder: CloudinaryFolder,
  onProgress?: (percent: number) => void
): Promise<string> {
  if (!isCloudinaryConfigured()) {
    throw new Error(
      'Cloudinary is not configured yet. Please set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in your environment variables.'
    );
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('You are offline. Please connect to the internet to upload images to Cloudinary.');
  }

  const { cloudName, uploadPreset } = getCloudinaryConfig();
  const maxDim = folder === 'logos' ? 600 : 1200;
  const blob = await compressImageToBlob(file, maxDim, 0.82);

  const ext = blob.type === 'image/png' ? 'png' : 'jpg';
  const formData = new FormData();
  formData.append('file', blob, `${folder}-${Date.now()}.${ext}`);
  formData.append('upload_preset', uploadPreset);
  formData.append('folder', `brandkrafte/${folder}`);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`;

  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.max(1, Math.round((evt.loaded / evt.total) * 100)));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && typeof json.secure_url === 'string') {
          onProgress?.(100);
          resolve(json.secure_url);
        } else {
          const rawMsg = String(json?.error?.message || '').trim();
          const msg = rawMsg.toLowerCase().includes('upload preset not found')
            ? `Cloudinary preset "${uploadPreset}" was not found or is not Unsigned in cloud "${cloudName}". Create it in Cloudinary Settings → Upload → Upload presets.`
            : rawMsg || `Cloudinary upload failed (HTTP ${xhr.status}).`;
          reject(new Error(msg));
        }
      } catch {
        reject(new Error(`Cloudinary upload failed (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading to Cloudinary. Check your internet connection.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Image upload timed out. Please try a smaller image.'));
    };

    xhr.timeout = 45000;
    xhr.send(formData);
  });
}
