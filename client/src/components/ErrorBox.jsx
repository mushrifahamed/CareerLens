export default function ErrorBox({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="errorbox">
      <div>⚠ {message}</div>
      {onRetry && <button onClick={onRetry}>Retry</button>}
    </div>
  );
}
