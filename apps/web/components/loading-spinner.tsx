export function LoadingSpinner({ label }: { label?: string }) {
  return (
    <span className="loading-spinner-wrap" role={label ? "status" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg className="loading-spinner" viewBox="0 0 24 24" width="18" height="18" focusable="false" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray="36 22">
          <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.75s" repeatCount="indefinite" />
        </circle>
      </svg>
    </span>
  );
}
