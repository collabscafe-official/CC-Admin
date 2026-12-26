// Collapsible section on Influencer Details. Children mount only after the
// first open, so closed drawers don't call their APIs.
import React, { useState } from 'react';

const Drawer: React.FC<{ title: string; subtitle?: string; defaultOpen?: boolean; children: React.ReactNode }> = ({ title, subtitle, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  const [mounted, setMounted] = useState(defaultOpen);
  const toggle = () => { setOpen(o => !o); setMounted(true); };
  return (
    <section className="bg-white rounded-xl border border-gray-200 dark:bg-dark-800 dark:border-dark-700">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left min-h-[56px]"
      >
        <div className="min-w-0">
          <div className="text-sm font-semibold text-gray-900 dark:text-white">{title}</div>
          {subtitle && <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{subtitle}</div>}
        </div>
        <svg className={`w-5 h-5 flex-shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {mounted && <div className={open ? 'px-5 pb-5' : 'hidden'}>{children}</div>}
    </section>
  );
};

export default Drawer;
