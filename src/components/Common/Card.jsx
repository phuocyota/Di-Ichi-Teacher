export const Card = ({ children, className = '' }) => (
  <section className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--teacher-shadow)] ${className}`}>
    {children}
  </section>
)
