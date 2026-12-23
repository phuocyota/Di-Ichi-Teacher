export const Button = ({ children, className = '', variant = 'primary', ...props }) => {
  const variants = {
    primary: 'bg-brand text-brand-navy disabled:bg-slate-200 disabled:text-slate-700 enabled:hover:bg-brand-hover',
    secondary: 'border border-slate-300 bg-white text-brand-navy enabled:hover:bg-brand-selected',
    ghost: 'text-slate-600 hover:bg-brand-soft hover:text-brand-ink',
  }

  return (
    <button
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors motion-reduce:transition-none ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
