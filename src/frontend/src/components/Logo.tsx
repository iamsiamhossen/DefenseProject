import { useId } from "react";

export function LogoMark({ className = "size-8" }: { className?: string }) {
  const id = `logo-${useId().replace(/:/g, "")}`;

  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className={className}>
      <defs>
        <linearGradient id={`${id}-tile`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1A9442" />
          <stop offset="1" stopColor="#0E5F28" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8" fill={`url(#${id}-tile)`} />
      <path d="M16 4.6c4.3 0 7.5 3.4 7.5 7.8 0 5-3.8 8.7-7.5 8.7s-7.5-3.7-7.5-8.7c0-4.4 3.2-7.8 7.5-7.8Z" fill="#FFFFFF" />
      <path d="M14.5 21.1h3l-1.5 1.9Z" fill="#FFFFFF" />
      <path d="M16 23.2c-1.9 1.4 1.9 2.5 0 4.3" fill="none" stroke="#F28C28" strokeWidth="1.6" strokeLinecap="round" />
      <path d="m12.5 12.9 2.4 2.4 4.6-4.9" fill="none" stroke="#0E5F28" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="text-[16px] font-extrabold tracking-[0.04em]">
      CP CHAPTER<span className="text-wordmark">, KYAU</span>
    </span>
  );
}
