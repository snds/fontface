/**
 * A list view's body: the list, and the preview bar (PreviewBar.tsx) floating over its bottom.
 * The bar comes after the list, so Tab reaches it after the list.
 */
export function ListFrame({
  children,
  bar,
}: {
  children: React.ReactNode;
  /** The preview bar, while there's a list for it to change. */
  bar?: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {children}
      {bar}
    </div>
  );
}
