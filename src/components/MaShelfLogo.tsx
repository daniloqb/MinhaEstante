import React from 'react';

export interface MaShelfLogoProps {
  size?: number;
  className?: string;
  withContainer?: boolean;
}

/** Official app artwork, shared by the in-app brand headers and settings footer. */
export const MaShelfLogo: React.FC<MaShelfLogoProps> = ({
  size = 36,
  className = '',
  withContainer = true,
}) => (
  <img
    src={`${import.meta.env.BASE_URL}app-icon-512x512.png`}
    alt=""
    aria-hidden="true"
    width={size}
    height={size}
    draggable={false}
    className={`shrink-0 object-contain ${withContainer ? 'rounded-lg' : ''} ${className}`}
  />
);

export const BookNookLogo = MaShelfLogo;
