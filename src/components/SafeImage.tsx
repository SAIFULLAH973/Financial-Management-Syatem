import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  iconClassName?: string;
  fallbackIcon?: React.ReactNode;
}

/**
 * Renders an image (Cloudinary URL or legacy data URL) and gracefully falls back
 * to a clean placeholder icon if the URL is missing or fails to load — never a broken image sign.
 */
export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = '',
  fallbackClassName = 'bg-slate-100 text-slate-400',
  iconClassName = 'w-4 h-4 opacity-70',
  fallbackIcon,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center shrink-0 ${fallbackClassName} ${className}`}
      >
        {fallbackIcon ?? <ImageOff className={iconClassName} />}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
