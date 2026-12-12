import React, { useState } from 'react';
import { CatIcon, DogIcon } from './PetIcons';

interface MascotBadgeProps {
  type: 'dog' | 'cat';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  rotate?: string;
}

export const MascotBadge: React.FC<MascotBadgeProps> = ({
  type,
  size = 'md',
  className = '',
  rotate = '',
}) => {
  const [hasError, setHasError] = useState(false);

  const dogUrl =
    'https://lh3.googleusercontent.com/aida/AP1WRLvCRSc2j26Tba3DawRwVG-XAWWvByCBrxAtXOTFvdJNlmqt6wtO9HJtPruwl6enqKQg-TQeigNuvGDaQRaL4J6_FiZwRL2oZrBcM-ix2XedhwbMn50zaLMxDoBQJaEXXfuc32y2-gqPQufNIksw24fIz6hmK_9TKlIf8s9F9Kk8BIhtj-SAqNxeayLQdv71og1Kx9wd0ROc7pLh9hTbHjuqdW-9h8-jO6Rm0aioH1q9a_O9IvyCY_o_wY4a';
  const catUrl =
    'https://lh3.googleusercontent.com/aida/AP1WRLssdBYw4AdqdAxnMYcX3vpZMzYQFhm1d8i3-BkXd0a6kwIuL6s2wJhGDF76PtNk_vKoF94FbMADcO1LZVQx0KMBn4MZMQsjrz41ED2W_fbx_hOl6YIvq9MNLVyFmNtLkqEL_EzQQLZo-X7Sty7UjPBpqkqqKmCurqnpluM8unxnftQQiDhMBHjsER2lBhm_HDmZv1Zzx2Z5W35DTRC45vgHwgD-054buzR_eU5yls89mi6JXrQ9YInY7LrJ';

  const sizeClasses = {
    sm: 'w-10 h-10',
    md: 'w-16 h-16',
    lg: 'w-24 h-24',
    xl: 'w-32 h-32',
  }[size];

  const src = type === 'dog' ? dogUrl : catUrl;

  return (
    <div
      className={`relative inline-block border-[3px] border-[#0e1c2e] bg-white neo-shadow-sm overflow-hidden flex-shrink-0 ${sizeClasses} ${rotate} ${className}`}
    >
      {!hasError ? (
        <img
          src={src}
          alt={type === 'dog' ? 'Mascota perro NUNO' : 'Mascota gato NUNO'}
          referrerPolicy="no-referrer"
          onError={() => setHasError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div
          className={`w-full h-full flex items-center justify-center ${
            type === 'dog' ? 'bg-[#f8db42] text-[#0e1c2e]' : 'bg-[#fbcfe8] text-[#765469]'
          }`}
        >
          {type === 'dog' ? (
            <DogIcon className="w-3/5 h-3/5" />
          ) : (
            <CatIcon className="w-3/5 h-3/5" />
          )}
        </div>
      )}
    </div>
  );
};
