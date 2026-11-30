/** Small "Comentado" pill for list rows, next to "Anulado"; the count goes in the tooltip. */
export function RemitoCommentedBadge({ count }: { count: number | undefined }) {
  if (!count) return null;
  return (
    <span
      title={`${count} ${count === 1 ? 'comentario' : 'comentarios'}`}
      className="inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 font-sans text-[10px] font-medium text-blue-700 dark:bg-blue-900/40 dark:text-blue-200"
    >
      Comentado
    </span>
  );
}
