import React from 'react';

interface SnesIconProps {
  className?: string;
}

/** 16-bit Nintendo SNES Game Cartridge icon for FILE */
export const SnesCartridgeIcon: React.FC<SnesIconProps> = ({ className = 'h-4 w-4' }) => (
  <svg
    viewBox="0 0 16 16"
    aria-hidden="true"
    shapeRendering="crispEdges"
    className={className}
  >
    {/* Dark pixel outline */}
    <rect x="2" y="1" width="12" height="14" fill="#12101a" />
    <rect x="1" y="2" width="14" height="12" fill="#12101a" />
    {/* SNES cool-gray cartridge body */}
    <rect x="2" y="2" width="12" height="11" fill="#b7b4c2" />
    {/* Top beveled highlight & side molding */}
    <rect x="2" y="2" width="12" height="1" fill="#e2e0eb" />
    <rect x="2" y="3" width="1" height="10" fill="#d3d0de" />
    <rect x="13" y="3" width="1" height="10" fill="#7c788a" />
    {/* Recessed top ridge lines */}
    <rect x="4" y="3" width="8" height="1" fill="#8b8799" />
    {/* SNES Purple Cartridge Label */}
    <rect x="4" y="5" width="8" height="6" fill="#5a4a9f" />
    <rect x="4" y="5" width="8" height="1" fill="#9b8fd6" />
    {/* Mini Super Famicom 4-color stripe inside label */}
    <rect x="5" y="7" width="1" height="2" fill="#d9383a" />
    <rect x="6" y="7" width="1" height="2" fill="#e6b82e" />
    <rect x="7" y="7" width="1" height="2" fill="#2da35b" />
    <rect x="8" y="7" width="1" height="2" fill="#3468c8" />
    <rect x="10" y="7" width="1" height="2" fill="#eceaf4" />
    {/* Bottom connector edge */}
    <rect x="3" y="12" width="10" height="2" fill="#595566" />
    <rect x="4" y="13" width="2" height="1" fill="#e6b82e" />
    <rect x="7" y="13" width="2" height="1" fill="#e6b82e" />
    <rect x="10" y="13" width="2" height="1" fill="#e6b82e" />
  </svg>
);

/** 16-bit Nintendo SNES Guitar Stompbox Pedal icon for PEDALS */
export const SnesPedalIcon: React.FC<SnesIconProps> = ({ className = 'h-5 w-5' }) => (
  <svg
    viewBox="0 0 16 16"
    aria-hidden="true"
    shapeRendering="crispEdges"
    className={className}
  >
    {/* Side 1/4" pixel jacks */}
    <rect x="1" y="6" width="2" height="3" fill="#9c98aa" />
    <rect x="13" y="6" width="2" height="3" fill="#9c98aa" />
    <rect x="1" y="6" width="1" height="1" fill="#e2e0eb" />
    <rect x="14" y="6" width="1" height="1" fill="#e2e0eb" />
    {/* Outer pixel outline */}
    <rect x="3" y="1" width="10" height="14" fill="#12101a" />
    <rect x="2" y="2" width="12" height="12" fill="#12101a" />
    {/* SNES Purple Stompbox Enclosure */}
    <rect x="3" y="2" width="10" height="12" fill="#6351ad" />
    <rect x="3" y="2" width="10" height="1" fill="#a89ce0" />
    <rect x="3" y="3" width="1" height="11" fill="#897bc9" />
    <rect x="12" y="3" width="1" height="11" fill="#3c2f73" />
    <rect x="3" y="13" width="10" height="1" fill="#3c2f73" />
    {/* Top 2 pixel knobs */}
    <rect x="4" y="4" width="3" height="3" fill="#1c1926" />
    <rect x="5" y="4" width="1" height="1" fill="#f0eef8" />
    <rect x="9" y="4" width="3" height="3" fill="#1c1926" />
    <rect x="10" y="4" width="1" height="1" fill="#f0eef8" />
    {/* Glowing emerald status LED */}
    <rect x="7" y="4" width="2" height="2" fill="#2da35b" />
    <rect x="7" y="4" width="1" height="1" fill="#86efac" />
    {/* Recessed dark stomp plate */}
    <rect x="4" y="8" width="8" height="4" fill="#272434" />
    <rect x="4" y="8" width="8" height="1" fill="#16141f" />
    {/* Metallic footswitch plunger */}
    <rect x="7" y="9" width="2" height="2" fill="#d5d3e0" />
    <rect x="7" y="9" width="1" height="1" fill="#ffffff" />
  </svg>
);

/** 16-bit Nintendo SNES Tube Amplifier Head icon for AMPLIFIER HEAD */
export const SnesAmpHeadIcon: React.FC<SnesIconProps> = ({ className = 'h-5 w-5' }) => (
  <svg
    viewBox="0 0 16 16"
    aria-hidden="true"
    shapeRendering="crispEdges"
    className={className}
  >
    {/* Top carry handle */}
    <rect x="5" y="2" width="6" height="1" fill="#8f8b9e" />
    <rect x="5" y="3" width="1" height="1" fill="#5e5a6d" />
    <rect x="10" y="3" width="1" height="1" fill="#5e5a6d" />
    {/* Outer pixel outline */}
    <rect x="1" y="4" width="14" height="10" fill="#12101a" />
    {/* Tolex head body */}
    <rect x="2" y="5" width="12" height="8" fill="#322f40" />
    <rect x="2" y="5" width="12" height="1" fill="#524d66" />
    {/* Chrome corner bumpers */}
    <rect x="2" y="5" width="1" height="1" fill="#c7c4d4" />
    <rect x="13" y="5" width="1" height="1" fill="#c7c4d4" />
    <rect x="2" y="12" width="1" height="1" fill="#8d899c" />
    <rect x="13" y="12" width="1" height="1" fill="#8d899c" />
    {/* Tube mesh grille window */}
    <rect x="3" y="6" width="10" height="3" fill="#14121c" />
    {/* Warm glowing 16-bit vacuum tubes */}
    <rect x="4" y="7" width="1" height="2" fill="#f97316" />
    <rect x="4" y="7" width="1" height="1" fill="#fde047" />
    <rect x="7" y="7" width="2" height="2" fill="#ef4444" />
    <rect x="7" y="7" width="1" height="1" fill="#fdba74" />
    <rect x="11" y="7" width="1" height="2" fill="#f97316" />
    <rect x="11" y="7" width="1" height="1" fill="#fde047" />
    {/* Lower control faceplate */}
    <rect x="3" y="10" width="10" height="2" fill="#9b8fd6" />
    <rect x="3" y="10" width="10" height="1" fill="#c5bce8" />
    {/* Green power switch + pixel knobs */}
    <rect x="3" y="10" width="2" height="2" fill="#2da35b" />
    <rect x="3" y="10" width="1" height="1" fill="#86efac" />
    <rect x="6" y="10" width="1" height="2" fill="#1b1826" />
    <rect x="8" y="10" width="1" height="2" fill="#1b1826" />
    <rect x="10" y="10" width="1" height="2" fill="#1b1826" />
    <rect x="12" y="10" width="1" height="2" fill="#d9383a" />
  </svg>
);

/** 16-bit Nintendo SNES 4x12 X-Pattern Speaker Cabinet icon for CABINET ROOM */
export const SnesCabinetIcon: React.FC<SnesIconProps> = ({ className = 'h-5 w-5' }) => (
  <svg
    viewBox="0 0 16 16"
    aria-hidden="true"
    shapeRendering="crispEdges"
    className={className}
  >
    {/* Outer cabinet outline */}
    <rect x="2" y="1" width="12" height="14" fill="#12101a" />
    {/* Cabinet casing */}
    <rect x="3" y="2" width="10" height="12" fill="#3a364a" />
    <rect x="3" y="2" width="10" height="1" fill="#635d7a" />
    {/* Speaker grille cloth */}
    <rect x="4" y="3" width="8" height="10" fill="#171520" />
    {/* X-Pattern 4x12 Speakers: TL & BR Celestion (Emerald), TR & BL Jaguar (Gold/Amber) */}
    {/* Top-Left V30 */}
    <rect x="4" y="3" width="3" height="4" fill="#2b2838" />
    <rect x="5" y="4" width="2" height="2" fill="#2da35b" />
    <rect x="5" y="4" width="1" height="1" fill="#86efac" />
    {/* Top-Right Jaguar */}
    <rect x="9" y="3" width="3" height="4" fill="#2b2838" />
    <rect x="9" y="4" width="2" height="2" fill="#e6b82e" />
    <rect x="10" y="4" width="1" height="1" fill="#fef08a" />
    {/* Bottom-Left Jaguar */}
    <rect x="4" y="8" width="3" height="4" fill="#2b2838" />
    <rect x="5" y="9" width="2" height="2" fill="#e6b82e" />
    <rect x="5" y="9" width="1" height="1" fill="#fef08a" />
    {/* Bottom-Right V30 */}
    <rect x="9" y="8" width="3" height="4" fill="#2b2838" />
    <rect x="9" y="9" width="2" height="2" fill="#2da35b" />
    <rect x="10" y="9" width="1" height="1" fill="#86efac" />
    {/* Casters */}
    <rect x="3" y="14" width="2" height="1" fill="#8f8b9e" />
    <rect x="11" y="14" width="2" height="1" fill="#8f8b9e" />
  </svg>
);

/** 16-bit Nintendo SNES Monitor / Display icon for File > Display */
export const SnesDisplayIcon: React.FC<SnesIconProps> = ({ className = 'h-4 w-4' }) => (
  <svg
    viewBox="0 0 16 16"
    aria-hidden="true"
    shapeRendering="crispEdges"
    className={className}
  >
    <rect x="1" y="2" width="14" height="10" fill="#12101a" />
    <rect x="2" y="3" width="12" height="8" fill="#b7b4c2" />
    <rect x="2" y="3" width="12" height="1" fill="#e2e0eb" />
    {/* Screen glass */}
    <rect x="3" y="4" width="10" height="6" fill="#232036" />
    <rect x="4" y="5" width="3" height="1" fill="#9b8fd6" />
    <rect x="4" y="6" width="1" height="2" fill="#3468c8" />
    <rect x="11" y="9" width="1" height="1" fill="#2da35b" />
    {/* Stand */}
    <rect x="6" y="12" width="4" height="1" fill="#7c788a" />
    <rect x="4" y="13" width="8" height="1" fill="#b7b4c2" />
  </svg>
);

/** Iconic 4-color Super Famicom / SNES pixel accent bar */
export const SnesAccentPixels: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span aria-hidden="true" className={`inline-flex items-center gap-[3px] ${className}`}>
    <span className="h-1.5 w-1.5 bg-[#d9383a]" />
    <span className="h-1.5 w-1.5 bg-[#e6b82e]" />
    <span className="h-1.5 w-1.5 bg-[#2da35b]" />
    <span className="h-1.5 w-1.5 bg-[#3468c8]" />
  </span>
);
