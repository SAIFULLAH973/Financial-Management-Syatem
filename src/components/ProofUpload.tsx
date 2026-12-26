import React, { useState } from 'react';
import { UploadCloud, X, Eye, Loader2, ExternalLink } from 'lucide-react';
import {
  CloudinaryFolder,
  uploadImageToCloudinary,
} from '../services/cloudinaryService';
import { SafeImage } from './SafeImage';

interface ProofUploadProps {
  label: string;
  value?: string;
  folder?: CloudinaryFolder;
  required?: boolean;
  showOpenLink?: boolean;
  onChange: (imageUrl: string | undefined) => void;
}

export const ProofUpload: React.FC<ProofUploadProps> = ({
  label,
  value,
  folder = 'bills',
  required = false,
  showOpenLink = true,
  onChange,
}) => {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image (PNG/JPG/WebP).');
      e.target.value = '';
      return;
    }
    setBusy(true);
    setProgress(5);
    setError(null);
    try {
      const secureUrl = await uploadImageToCloudinary(file, folder, (pct) => {
        setProgress(pct);
      });
      onChange(secureUrl);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not upload image. Please check your connection and try again.';
      setError(message);
    } finally {
      setBusy(false);
      setProgress(0);
      e.target.value = '';
    }
  };

  return (
    <div>
      <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
        {label} {required && <span className="text-[#DC2626]">*</span>}
      </label>

      {value ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <SafeImage
              src={value}
              alt="Uploaded proof"
              className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
              iconClassName="w-4 h-4 text-slate-400"
            />
            <div className="min-w-0">
              <span className="block text-[12.5px] font-semibold text-[#16A34A] truncate">
                {value.startsWith('https://') ? 'Uploaded to Cloudinary' : 'Image attached'}
              </span>
              {showOpenLink && value.startsWith('http') && (
                <a
                  href={value}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F766E] hover:underline"
                >
                  <span>Open link</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-[#0F172A] hover:bg-slate-100 cursor-pointer"
              title="Preview image"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChange(undefined)}
              className="rounded-lg border border-red-100 bg-white p-1.5 text-[#DC2626] hover:bg-red-50 cursor-pointer"
              title="Remove image"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <label className="block rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] px-3 py-3.5 text-[12.5px] font-medium text-[#64748B] hover:border-[#14B8A6] hover:bg-teal-50/40 hover:text-[#0F766E] transition-colors cursor-pointer">
          {busy ? (
            <div className="space-y-2">
              <div className="flex items-center justify-center gap-2 text-[#0F766E]">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Uploading... {progress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-teal-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#0F766E] to-[#14B8A6] transition-all duration-150"
                  style={{ width: `${Math.max(8, progress)}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 text-center">
              <UploadCloud className="w-4 h-4 shrink-0" />
              <span>Upload Image (PNG / JPG / WebP)</span>
            </div>
          )}
          <input
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={handleFile}
            className="sr-only"
          />
        </label>
      )}

      {error && (
        <p className="mt-1.5 text-[11.5px] leading-snug text-[#DC2626]">{error}</p>
      )}

      {previewOpen && value && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0F172A]/75 backdrop-blur-[2px] p-4"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="relative max-w-lg w-full bg-white rounded-2xl p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="absolute -top-3 -right-3 rounded-full bg-[#0F172A] p-1.5 text-white shadow cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <SafeImage
              src={value}
              alt="Image preview"
              className="w-full max-h-[75vh] object-contain rounded-xl"
              fallbackClassName="w-full h-52 rounded-xl"
              iconClassName="w-10 h-10 text-slate-400"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export const ProofLightboxButton: React.FC<{ dataUrl: string; label?: string }> = ({
  dataUrl,
  label = 'View',
}) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1 text-[11.5px] font-semibold text-[#0F766E] hover:bg-teal-100 transition-colors cursor-pointer whitespace-nowrap"
      >
        <Eye className="w-3.5 h-3.5" />
        <span>{label}</span>
      </button>
      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0F172A]/75 backdrop-blur-[2px] p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="relative max-w-lg w-full bg-white rounded-2xl p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute -top-3 -right-3 rounded-full bg-[#0F172A] p-1.5 text-white shadow cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <SafeImage
              src={dataUrl}
              alt="Payment proof"
              className="w-full max-h-[75vh] object-contain rounded-xl"
              fallbackClassName="w-full h-52 rounded-xl"
              iconClassName="w-10 h-10 text-slate-400"
            />
            {dataUrl.startsWith('http') && (
              <div className="mt-2 flex justify-end">
                <a
                  href={dataUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0F766E] hover:underline"
                >
                  <span>Open Original</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

