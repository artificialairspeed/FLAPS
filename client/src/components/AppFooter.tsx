import { Link } from '@jetstream/core';

/** Brand, copyright, Kiro credit and GitHub link (old index.html footer). */
export function AppFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="flex flex-wrap items-center justify-between gap-4 mt-16 pt-16 border-t border-solid flaps-divider">
      <div className="flex items-center gap-2">
        <img className="w-24 h-24" src="/app-icon.png" alt="FLAPS logo" />
        <span className="font-semibold">FLAPS</span>
      </div>
      <div className="flex flex-wrap items-center gap-6 text-sm">
        <span>{`© ${year}\u00a0\u00a0\u00a0GLM`}</span>
        <span className="flex items-center gap-2">
          Engineered by Kiro
          <img className="w-20 h-20 rounded" src="/kiro-logo.svg" alt="Kiro" />
        </span>
        <Link
          className="flex items-center gap-2"
          href="https://github.com/artificialairspeed/FLAPS"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub
          <img className="w-20 h-20" src="/github-logo.svg" alt="GitHub" />
        </Link>
      </div>
    </footer>
  );
}
