import React, { useState } from 'react';
import { UploadCloud, X, Eye, Loader2 } from 'lucide-react';
import { compressImageFile } from '../utils/formatters';

interface ProofUploadProps {
  label: string;
  value?: string;
  required?: boolean;
  onChange: (dataUrl: string | undefined) => void;
}

export const ProofUpload: React.FC<ProofUploadProps> = ({
  label,
  value,
  required = false,
  onChange,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image (PNG/JPG/WebP).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const compressed = await compressImageFile(file);
      onChange(compressed);
    } catch {
      setError('Could not process image. Try another file.');
    } finally {
      setBusy(false);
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
            <img
              src={value}
              alt="Uploaded proof"
              className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
            />
            <span className="text-[12.5px] font-semibold text-[#16A34A] truncate">
              Image attached
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-[#0F172A] hover:bg-slate-100 cursor-pointer"
              title="Preview proof"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChange(undefined)}
              className="rounded-lg border border-red-100 bg-white p-1.5 text-[#DC2626] hover:bg-red-50 cursor-pointer"
              title="Remove proof"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] px-3 py-3.5 text-[12.5px] font-medium text-[#64748B] hover:border-[#14B8A6] hover:bg-teal-50/40 hover:text-[#0F766E] transition-colors cursor-pointer">
          {busy ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Compressing image...</span>
            </>
          ) : (
            <>
              <UploadCloud className="w-4 h-4" />
              <span>Upload Screenshot / Receipt Image</span>
            </>
          )}
          <input
            type="file"
            accept="image/*"
            onChange={handleFile}
            className="sr-only"
          />
        </label>
      )}

      {error && <p className="mt-1 text-[11.5px] text-[#DC2626]">{error}</p>}

      {previewOpen && value && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0F172A]/75 backdrop-blur-[2px] p-4"
          onClick={() => setPreviewOpen(false)}
        >
          <div className="relative max-w-lg w-full bg-white rounded-2xl p-3 shadow-2xl">
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="absolute -top-3 -right-3 rounded-full bg-[#0F172A] p-1.5 text-white shadow cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img src={value} alt="Proof preview" className="w-full max-h-[75vh] object-contain rounded-xl" />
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
            <img
              src={dataUrl}
              alt="Payment proof"
              className="w-full max-h-[75vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </>
  );
};
