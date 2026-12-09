import React from 'react';
import { X } from 'lucide-react';

interface ControlsHelpModalProps {
  open: boolean;
  onClose: () => void;
}

export const ControlsHelpModal: React.FC<ControlsHelpModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="safe-inset-hud fixed inset-0 z-50 flex items-center justify-center bg-[#111110]/70 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="brutal-panel flex max-h-[88dvh] w-full max-w-md flex-col text-[#111110]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b-2 border-[#111110] bg-[#111110] px-4 py-3 text-[#f4f1ea]">
          <div>
            <div className="font-mono-tech text-[10px] font-bold tracking-[0.18em] text-[#e63218]">
              MANUAL // MECHANICS
            </div>
            <h3 className="font-display text-2xl leading-none font-black">CONTROLS & PHYSICS</h3>
          </div>
          <button
            onClick={onClose}
            className="flex h-10 w-10 cursor-pointer items-center justify-center border border-[#f4f1ea]/40 text-[#f4f1ea] transition hover:border-[#e63218] hover:bg-[#e63218] sm:h-8 sm:w-8"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="touch-scroll-y divide-y-2 divide-[#111110] overflow-y-auto text-xs">
          {/* Touch & Pointer controls */}
          <div className="p-4">
            <div className="font-mono-tech text-[10px] font-bold tracking-wider text-[#e63218]">
              01 // TOUCH & POINTER SLINGSHOT
            </div>
            <div className="mt-2 space-y-1.5 font-mono-tech text-[11px] leading-snug">
              <div className="flex justify-between gap-3">
                <span className="font-bold">TOUCH NEAR PEN</span>
                <span className="text-right text-[#57534c]">Pull back & release to flick</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="font-bold">CAP / TIP HIT</span>
                <span className="text-right text-[#57534c]">Torque spin (τ = r × F)</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="font-bold">RUBBER GRIP</span>
                <span className="text-right text-[#57534c]">Up to +11% finger traction</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="font-bold">CANCEL SHOT</span>
                <span className="text-right text-[#57534c]">2nd finger tap / return to 0%</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="font-bold">PINCH / DRAG</span>
                <span className="text-right text-[#57534c]">Zoom & orbit · 2× tap resets</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="font-bold">HOP BUTTON</span>
                <span className="text-right text-[#57534c]">Scoop-jump over rulers/pens</span>
              </div>
            </div>
          </div>

          {/* Weight & Grip Physics */}
          <div className="bg-[#e6e1d5]/50 p-4 font-mono-tech text-[10px] leading-relaxed text-[#2d2925]">
            <div className="font-bold tracking-wider text-[#111110]">02 // WEIGHT & GRIP</div>
            <p className="mt-1">
              <b>MASS (7.4G–23.8G):</b> Heavy pens launch slower & hop lower, but deliver far greater knockback momentum and resist being pushed.
            </p>
            <p className="mt-1">
              <b>GRIP (μ0.20–0.72):</b> Raised rubber grips bite into wood at low speed, pivot the barrel, damp impact bounce, and cling to desk edges.
            </p>
          </div>

          {/* Desktop Dual Keyboard */}
          <div className="p-4">
            <div className="font-mono-tech text-[10px] font-bold tracking-wider text-[#111110]">
              03 // DESKTOP DUAL KEYBOARD
            </div>
            <div className="mt-2 grid grid-cols-2 border-2 border-[#111110]">
              <div className="border-r-2 border-[#111110] bg-[#e6e1d5]/60 p-2.5 font-mono-tech text-[10px]">
                <div className="font-bold text-[#1646d8]">PLAYER 01</div>
                <div className="mt-1 space-y-0.5">
                  <div><b>A / D</b> — AIM</div>
                  <div><b>W / S</b> — STRIKE PT</div>
                  <div><b>SPACE</b> — CHARGE</div>
                </div>
              </div>
              <div className="bg-[#e6e1d5]/60 p-2.5 font-mono-tech text-[10px]">
                <div className="font-bold text-[#0b7a6e]">PLAYER 02</div>
                <div className="mt-1 space-y-0.5">
                  <div><b>← / →</b> — AIM</div>
                  <div><b>↑ / ↓</b> — STRIKE PT</div>
                  <div><b>ENTER</b> — CHARGE</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
