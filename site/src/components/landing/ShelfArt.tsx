export type Illustration =
  | 'folder' | 'command' | 'launch'
  | 'library' | 'needs' | 'memory' | 'mcp'
  | 'pair' | 'monitor' | 'approve' | 'preview'

/** Small decorative illustrations. Each one has an adjacent text label. */
export function ShelfArt({ name }: { name: Illustration }) {
  return (
    <svg className="shelf-art" viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <use href={`/shelf-art.svg#${name}`} />
    </svg>
  )
}
