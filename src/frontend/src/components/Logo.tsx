import horizontal from "../assets/brand/kyau-cp-logo-horizontal.svg";
import horizontalWhite from "../assets/brand/kyau-cp-logo-horizontal-white.svg";
import mark from "../assets/brand/kyau-cp-mark.svg";
import markWhite from "../assets/brand/kyau-cp-mark-white.svg";

function ThemedImage({ light, dark, className }: { light: string; dark: string; className: string }) {
  return (
    <>
      <img src={light} alt="" aria-hidden="true" className={`${className} dark:hidden`} />
      <img src={dark} alt="" aria-hidden="true" className={`${className} hidden dark:block`} />
    </>
  );
}

export function LogoMark({ className = "size-8" }: { className?: string }) {
  return <ThemedImage light={mark} dark={markWhite} className={className} />;
}

export function LogoHorizontal({ className = "h-9 w-auto" }: { className?: string }) {
  return <ThemedImage light={horizontal} dark={horizontalWhite} className={className} />;
}

export function Wordmark({ className = "text-[18px]" }: { className?: string }) {
  return (
    <span className={`${className} font-extrabold tracking-[0.04em]`}>
      CP CHAPTER<span className="text-wordmark">, KYAU</span>
    </span>
  );
}
