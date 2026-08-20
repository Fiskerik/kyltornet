import { LoadingSpinner } from "../components/loading-spinner";

export default function Loading() {
  return (
    <div className="route-loading" role="status" aria-live="polite">
      <LoadingSpinner />
      <span>Laddar vy…</span>
    </div>
  );
}
