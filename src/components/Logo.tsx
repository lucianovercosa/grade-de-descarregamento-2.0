import React from 'react';

export function Logo({ className = '' }: { className?: string }) {
  return (
    <div className={`flex min-w-0 items-center gap-3 ${className}`}>
      <img
        src="https://asanet.com.br/asa/wp-content/themes/asa-frmnt/res/img/assets/logo.svg"
        alt="ASA Logo"
        className="h-8 w-auto shrink-0 object-contain object-left sm:h-9"
        style={{ objectPosition: 'left' }}
      />
      <div className="min-w-0 text-[9px] font-black tracking-wider text-white uppercase leading-tight drop-shadow-md sm:text-[10px]">
        <span className="block">Grade de descarregamento</span>
        <span className="block text-white/65">Almoxarifado ASA · Recife</span>
      </div>
    </div>
  );
}
