import React from 'react';

interface IconProps {
  className?: string;
  size?: number;
}

/**
 * Clean, adorable vector SVG for Dog (Canino) with floppy ears and friendly smile
 */
export const DogIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', size }) => (
  <svg
    className={className}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    {/* Floppy puppy ears */}
    <path
      d="M4.2 7.5C2.8 8.8 2 11.5 2.5 13.8C2.8 15.2 4.2 15.5 5.2 14.2L6.2 10"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M19.8 7.5C21.2 8.8 22 11.5 21.5 13.8C21.2 15.2 19.8 15.5 18.8 14.2L17.8 10"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Round puppy head */}
    <path
      d="M6 9.5C6 6.2 8.5 4.5 12 4.5C15.5 4.5 18 6.2 18 9.5C18 14.5 16 19.5 12 19.5C8 19.5 6 14.5 6 9.5Z"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Big friendly eyes */}
    <circle cx="9" cy="11" r="1.4" fill="currentColor" />
    <circle cx="8.5" cy="10.5" r="0.45" fill="white" />
    <circle cx="15" cy="11" r="1.4" fill="currentColor" />
    <circle cx="14.5" cy="10.5" r="0.45" fill="white" />
    {/* Cute nose */}
    <ellipse cx="12" cy="13.5" rx="1.5" ry="1.1" fill="currentColor" />
    {/* Sweet smile */}
    <path
      d="M10.2 15.4C11 16.3 11.8 16.3 12 15.5C12.2 16.3 13 16.3 13.8 15.4"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Adorable, clean vector SVG for Cat (Felino) matching the user reference:
 * - Upright rounded triangular ears with inner folds
 * - Forehead tabby marking
 * - Cute cheek stripes (whiskers)
 * - Big shiny sweet eyes
 * - Rounded inverted triangle nose
 * - Sweet cat smile (:3)
 */
export const CatIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', size }) => (
  <svg
    className={className}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    {/* Head & upright ears outline */}
    <path
      d="M5 9C3.8 11.2 3.8 15 6 17.8C8.5 21 15.5 21 18 17.8C20.2 15 20.2 11.2 19 9L19.5 4.5C19.6 3.8 18.8 3.4 18.2 3.8L15.2 5.8C14.2 5.3 13.1 5 12 5C10.9 5 9.8 5.3 8.8 5.8L5.8 3.8C5.2 3.4 4.4 3.8 4.5 4.5L5 9Z"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />

    {/* Inner ear lines */}
    <path d="M6.8 5.5L8 7.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M17.2 5.5L16 7.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />

    {/* Forehead center stripe */}
    <path
      d="M10.8 5.2C10.8 7.5 11.2 8.5 12 8.5C12.8 8.5 13.2 7.5 13.2 5.2"
      fill="currentColor"
    />

    {/* Left cheek stripes */}
    <path d="M3.2 13H6.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M3.8 15.5H7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />

    {/* Right cheek stripes */}
    <path d="M17.5 13H20.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M17 15.5H20.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />

    {/* Big cute shiny eyes */}
    <circle cx="8.5" cy="12.5" r="1.5" fill="currentColor" />
    <circle cx="8" cy="12" r="0.45" fill="white" />

    <circle cx="15.5" cy="12.5" r="1.5" fill="currentColor" />
    <circle cx="15" cy="12" r="0.45" fill="white" />

    {/* Cute nose */}
    <path
      d="M11 14.3C11 14 11.4 13.8 12 13.8C12.6 13.8 13 14 13 14.3C13 14.9 12 15.4 12 15.4C12 15.4 11 14.9 11 14.3Z"
      fill="currentColor"
    />

    {/* Smiling Cat Mouth (:3) */}
    <path
      d="M9.8 16.2C10.5 17.4 11.7 17.4 12 16.2C12.3 17.4 13.5 17.4 14.2 16.2"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Dynamic Species Icon based on pet species
 */
export const PetSpeciesIcon: React.FC<{
  especie: 'perro' | 'gato';
  className?: string;
  size?: number;
}> = ({ especie, className = 'w-4 h-4', size }) => {
  if (especie === 'gato') {
    return <CatIcon className={className} size={size} />;
  }
  return <DogIcon className={className} size={size} />;
};
