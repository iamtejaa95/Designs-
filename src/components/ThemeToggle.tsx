import { motion } from 'motion/react';
import { Moon, Sun } from 'lucide-react';

interface ThemeToggleProps {
  theme: 'dark' | 'light';
  onToggle: () => void;
}

export default function ThemeToggle({ theme, onToggle }: ThemeToggleProps) {
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      data-cursor="magnetic"
      onClick={onToggle}
      aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
      title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
      className="liquid-glass relative inline-flex h-10 w-[72px] shrink-0 items-center rounded-full p-1 transition-transform active:scale-95"
    >
      {/* Floating specular liquid-glass thumb */}
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.5 }}
        className={`absolute h-8 w-8 rounded-full shadow-md ${
          isDark
            ? 'left-1 bg-white/20 ring-1 ring-white/35'
            : 'left-[35px] bg-white/95 ring-1 ring-black/10'
        }`}
      />
      <span className="relative z-10 grid h-8 w-8 place-items-center">
        <Moon
          className={`h-3.5 w-3.5 transition-colors ${
            isDark ? 'text-[#F2B705]' : 'text-[#5F5E64]/60'
          }`}
        />
      </span>
      <span className="relative z-10 grid h-8 w-8 place-items-center">
        <Sun
          className={`h-3.5 w-3.5 transition-colors ${
            !isDark ? 'text-[#D97706]' : 'text-white/45'
          }`}
        />
      </span>
    </button>
  );
}
