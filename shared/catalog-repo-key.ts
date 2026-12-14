/** Repo key a catalog entry and an installed tool's source.repo share. */
export function catalogRepoKey(repo: string): string {
  return repo.trim().toLowerCase().replace(/\/+$/, '').replace(/\.git$/, '')
}
